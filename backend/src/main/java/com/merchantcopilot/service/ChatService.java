package com.merchantcopilot.service;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import com.merchantcopilot.ai.ChatModelClient;
import com.merchantcopilot.ai.ModelChunk;
import com.merchantcopilot.ai.ModelMessage;
import com.merchantcopilot.ai.ModelToolCall;
import com.merchantcopilot.ai.tools.AnalyticsTools;
import com.merchantcopilot.aitone.service.contract.ToneFilter;
import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.dto.ChatEventPayloads;
import com.merchantcopilot.dto.Envelope;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.exception.ChatRequestException;
import com.merchantcopilot.exception.ConversationNotFoundException;
import com.merchantcopilot.exception.ErrorCode;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.model.MessageStatus;
import com.merchantcopilot.observability.ChatMetrics;
import com.merchantcopilot.rag.dto.RagSearchResult;
import com.merchantcopilot.rag.service.contract.RagService;
import com.merchantcopilot.security.CurrentUserService;
import com.merchantcopilot.sse.service.contract.StreamTaskService;

import io.micrometer.core.instrument.Timer;
import reactor.core.Disposable;
import reactor.core.publisher.ConnectableFlux;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Service
public class ChatService {

    private static final Logger log = LoggerFactory.getLogger(ChatService.class);

    /** 单次请求内工具调用的最大轮次，防止模型陷入死循环（PRODUCT_PLAN 1.4） */
    private static final int MAX_TOOL_ROUNDS = 3;

    /** 停止意图有效期：请求最终没能开始生成（如被限流拒绝）时，意图超期失效，避免误杀后续生成 */
    private static final Duration STOP_INTENT_TTL = Duration.ofSeconds(30);

    /** 用户主动点击「停止」的消息 id → 记录时间；页面刷新/关闭只中断连接，不会写入该集合 */
    private final Map<String, Long> stopRequested = new ConcurrentHashMap<>();
    /** 正在后台生成的消息：消息 id -> 生成订阅，供「停止」时主动取消 */
    private final Map<String, Disposable> runningGenerations = new ConcurrentHashMap<>();

    private final ConversationService conversationService;
    private final ChatModelClient chatModelClient;
    private final ChatRateLimiter rateLimiter;
    private final CurrentUserService currentUserService;
    private final AiProperties aiProperties;
    private final FileStorageService fileStorageService;
    /** 可选 RAG 模块：app.ai.rag.enabled=true 时注入，用于生成前检索知识库 */
    private ObjectProvider<RagService> ragServices;
    /** 可选 SSE 续传模块：app.ai.sse.enabled=false 时不存在，聊天主链路不受影响 */
    private ObjectProvider<StreamTaskService> streamTasks;
    /** 可选 AI 降噪：app.ai.aitone.enabled=true 时过滤 chunk 级客套话 */
    private ObjectProvider<ToneFilter> toneFilters;
    /** 经营分析工具集（PRODUCT_PLAN 1.4）：为模型提供 @Tool 定义并执行调用 */
    private AnalyticsTools analyticsTools;

    @Autowired(required = false)
    public void setRagServices(ObjectProvider<RagService> ragServices) {
        this.ragServices = ragServices;
    }

    @Autowired(required = false)
    public void setStreamTasks(ObjectProvider<StreamTaskService> streamTasks) {
        this.streamTasks = streamTasks;
    }

    @Autowired(required = false)
    public void setToneFilters(ObjectProvider<ToneFilter> toneFilters) {
        this.toneFilters = toneFilters;
    }

    @Autowired(required = false)
    public void setAnalyticsTools(AnalyticsTools analyticsTools) {
        this.analyticsTools = analyticsTools;
    }

    /** 可选埋点：测试手动构造未注入时主链路不受影响 */
    private ChatMetrics chatMetrics;

    @Autowired(required = false)
    public void setChatMetrics(ChatMetrics chatMetrics) {
        this.chatMetrics = chatMetrics;
    }

    public ChatService(ConversationService conversationService, ChatModelClient chatModelClient,
            ChatRateLimiter rateLimiter, CurrentUserService currentUserService, AiProperties aiProperties,
            FileStorageService fileStorageService) {
        this.conversationService = conversationService;
        this.chatModelClient = chatModelClient;
        this.rateLimiter = rateLimiter;
        this.currentUserService = currentUserService;
        this.aiProperties = aiProperties;
        this.fileStorageService = fileStorageService;
    }

    public Flux<ServerSentEvent<Object>> stream(String conversationId, StreamMessageRequest request) {
        String owner = String.valueOf(currentUserService.currentUserId());
        rateLimiter.check(owner);
        String model = resolveModel(request.model());
        // 重新生成：附件不随请求上行，按目标轮次用户消息落库的附件重新加载文件内容（文件+文本组合提问）
        List<ResolvedAttachment> attachments = request.regenerate()
                ? resolveAttachments(conversationService.findRegenerateAttachmentIds(conversationId, request.messageId()))
                : resolveAttachments(request.attachmentIds());
        if (request.content().isBlank() && attachments.isEmpty()) {
            throw new ChatRequestException("消息内容不能为空");
        }

        PreparedChat prepared;
        try {
            prepared = conversationService.prepareChat(conversationId, request, model, owner, attachments);
        } catch (ConversationNotFoundException exception) {
            // 会话不存在/已删除：交给全局异常处理器返回 404，不能包装成 200 的 SSE 错误事件
            throw exception;
        } catch (Exception e) {
            log.error("准备聊天失败: conversationId={}, error={}", conversationId, e.getMessage(), e);
            String errorMessage;
            int errorCode;
            if (e instanceof IllegalArgumentException) {
                errorMessage = e.getMessage();
                errorCode = ErrorCode.PARAM_INVALID.getCode(); // 业务错误不可重试
            } else {
                errorMessage = "服务暂时不可用，请稍后重试";
                errorCode = ErrorCode.INTERNAL_ERROR.getCode();
            }
            return Flux.just(errorEvent(errorCode, errorMessage));
        }

        String messageId = prepared.assistantMessageId();

        // 首条 meta 在消息落库后立即下发：前端「停止」依赖它调用停止接口，
        // 不能等 RAG 检索与模型首字（慢模型下可能数秒）；命中知识库时后续再补发一条带引用的 meta
        ServerSentEvent<Object> metaEvent = event("meta",
                ChatEventPayloads.metaFrom(messageId, prepared.userMessageId(), model));
        // meta 先进续传缓冲：刷新后 resume 的客户端靠它拿到 messageId/模型
        publishToStreamTask(conversationId, List.of(metaEvent));

        // 跨轮次共享状态：正文/推理/token 累计、工具轮次计数、入口线程登录上下文（工具执行时回填）
        ChatStreamState state = new ChatStreamState(conversationId, messageId, model, owner,
                request.thinking(), analyticsTools == null ? List.of() : analyticsTools.callbacks(),
                System.nanoTime(), SecurityContextHolder.getContext());
        // RAG 知识库检索改到首条 meta 之后异步执行，命中后补发一条带引用的 meta 再开始生成
        Mono<ChatRagSupport.Outcome> ragRetrieval = ChatRagSupport.retrieve(ragServices,
                ragServices != null && aiProperties.getRag().isEnabled(), request.content());

        Timer.Sample[] llmSample = new Timer.Sample[1];
        Flux<ServerSentEvent<Object>> generation = Flux.concat(
                        Mono.just(metaEvent),
                        ragRetrieval.flatMapMany(rag -> {
                            // 仅在命中知识库时补发带引用的 meta，避免无命中时多一条冗余事件
                            List<ServerSentEvent<Object>> ragEvents = new ArrayList<>(1);
                            if (!rag.references().isEmpty()) {
                                ServerSentEvent<Object> referencesEvent = event("meta",
                                        ChatEventPayloads.metaFrom(rag.references(), messageId,
                                                prepared.userMessageId(), model));
                                publishToStreamTask(conversationId, List.of(referencesEvent));
                                ragEvents.add(referencesEvent);
                            }
                            // RAG 引用随助手消息落库：刷新后重新拉消息列表仍能回看来源
                            saveRagReferences(messageId, rag.references());
                            if (chatMetrics != null) {
                                llmSample[0] = chatMetrics.startLlmTimer();
                            }
                            // 检索结果只拼进模型输入，不改写 request——用户消息落库、标题生成都必须保持原始提问
                            return Flux.concat(Flux.fromIterable(ragEvents), Flux.defer(() -> streamRound(
                                    withRagContext(prepared.messages(), rag.context()), state, 0)));
                        }))
                .onErrorResume(error -> streamError(error, state))
                .doOnCancel(() -> {
                    finishOnce(state, hasStopIntent(state.messageId)
                            ? MessageStatus.STOPPED : MessageStatus.DONE);
                    completeStreamTask(conversationId);
                })
                .doFinally(signal -> {
                    if (llmSample[0] != null && chatMetrics != null) {
                        chatMetrics.stopLlmTimer(llmSample[0]);
                    }
                    runningGenerations.remove(state.messageId);
                    stopRequested.remove(state.messageId);
                });

        // 生成任务与 HTTP 连接解耦：SSE 断开（刷新/关闭页面）只会取消当前订阅，
        // 后台仍继续生成并落库完整回答；只有用户主动「停止」才会取消生成订阅。
        ConnectableFlux<ServerSentEvent<Object>> connectable = generation.replay();
        Disposable connection = connectable.connect();
        runningGenerations.put(messageId, connection);
        if (connection.isDisposed() || hasStopIntent(messageId)) {
            connection.dispose();
            runningGenerations.remove(messageId, connection);
        }
        return connectable;
    }

    /** RAG 引用落库失败不影响主流程（已生成的答案照常返回） */
    private void saveRagReferences(String messageId, List<RagSearchResult> references) {
        try {
            conversationService.saveRagReferences(messageId, references);
        } catch (Exception e) {
            log.warn("RAG 引用落库失败（不影响生成）: {}", e.getMessage());
        }
    }

    /**
     * 记录用户主动停止的意图并取消后台生成。
     * 刷新、关闭页面、切换网络等被动断开只取消 SSE 订阅，不会调用该方法，因此后台会继续生成完整回答。
     * 停止请求可能早于生成订阅登记（prepareChat 已改写消息、meta 尚未下发），此时也先记下意图，
     * stream() 在登记订阅后会据此立即取消，避免用户点了停止、后台却继续生成。
     */
    public void requestStop(String messageId) {
        if (!StringUtils.hasText(messageId)) {
            return;
        }
        recordStopIntent(messageId);
        Disposable connection = runningGenerations.remove(messageId);
        if (connection != null) {
            connection.dispose();
        }
    }

    /** 记录停止意图并清理过期条目（请求最终没能开始生成时，意图不会永久残留） */
    private void recordStopIntent(String messageId) {
        long now = System.nanoTime();
        long ttlNanos = STOP_INTENT_TTL.toNanos();
        stopRequested.entrySet().removeIf(entry -> now - entry.getValue() > ttlNanos);
        stopRequested.put(messageId, now);
    }

    /** 停止意图是否仍有效（未过期）；消费由 finishOnce / doFinally 统一摘除 */
    private boolean hasStopIntent(String messageId) {
        Long requestedAt = stopRequested.get(messageId);
        return requestedAt != null && System.nanoTime() - requestedAt <= STOP_INTENT_TTL.toNanos();
    }

    /** 仅接受清单内的模型，其余回退到当前客户端默认模型 */
    private String resolveModel(String requested) {
        if (chatModelClient.supportsModelSelection() && StringUtils.hasText(requested)
                && aiProperties.contains(requested)) {
            return requested;
        }
        return chatModelClient.modelName();
    }

    /** 只接受确实存在且已落盘的附件，最多 4 个；图片读字节，文档读提取文本 */
    private List<ResolvedAttachment> resolveAttachments(List<String> attachmentIds) {
        if (attachmentIds == null || attachmentIds.isEmpty()) {
            return List.of();
        }
        List<ResolvedAttachment> resolved = new ArrayList<>();
        for (String id : attachmentIds.stream().distinct().limit(4).toList()) {
            fileStorageService.describe(id).ifPresent(meta -> {
                if (meta.isImage()) {
                    fileStorageService.load(id).ifPresent(file ->
                            resolved.add(new ResolvedAttachment(meta, file.data(), null)));
                } else {
                    fileStorageService.loadText(id).ifPresent(text ->
                            resolved.add(new ResolvedAttachment(meta, null, text)));
                }
            });
        }
        return resolved;
    }

    /** 幂等落库：done/error/stop 三条路径竞争时只有首个生效 */
    private void finishOnce(ChatStreamState state, MessageStatus status) {
        finishOnce(state, status, null);
    }

    /** errorMessage 仅失败终态写入，刷新后仍展示与流式时一致的报错文案 */
    private void finishOnce(ChatStreamState state, MessageStatus status, String errorMessage) {
        if (state.finished.compareAndSet(false, true)) {
            stopRequested.remove(state.messageId);
            conversationService.completeMessage(state.messageId, state.conversationId, state.answer.toString(),
                    status, state.model, state.durationMs(), state.ttftOrNull(), state.measuredReasoningOrNull(),
                    state.persistedReasoning(), state.owner, errorMessage);
            conversationService.saveToolCalls(state.messageId, state.persistedToolCallsJson());
        }
    }

    /**
     * 单轮模型流：采集 chunk → 转 SSE 事件 → 轮末决定下一步（PRODUCT_PLAN 1.4）。
     * 有待执行工具且未超轮次上限 → 执行工具并追加消息后递归下一轮；否则收尾发 done。
     */
    private Flux<ServerSentEvent<Object>> streamRound(List<ModelMessage> context, ChatStreamState state, int round) {
        state.beginRound();
        // 思考起止标记（每轮独立）：首个 reasoning 增量前发 start，正文首字或轮末发 end
        final boolean[] reasoningStarted = {false};
        final boolean[] reasoningEnded = {false};
        return Flux.defer(() -> chatModelClient.stream(context, state.model, state.thinking, state.toolCallbacks))
                .onErrorResume(ex -> {
                    if (state.toolCallbacks.isEmpty()) {
                        return Flux.error(ex);
                    }
                    for (Throwable t = ex; t != null; t = t.getCause()) {
                        if (t.getMessage() != null && t.getMessage().contains("does not support tools")) {
                            return chatModelClient.stream(context, state.model, state.thinking, List.of());
                        }
                    }
                    return Flux.error(ex);
                })
                .map(this::filterTone)
                .doOnNext(state::capture)
                .flatMapIterable(chunk -> {
                    List<ServerSentEvent<Object>> events = new ArrayList<>(3);
                    String reasoning = state.reasoningDelta(chunk.reasoning());
                    if (reasoning != null) {
                        if (!reasoningStarted[0]) {
                            reasoningStarted[0] = true;
                            events.add(event("reasoning_start", new ChatEventPayloads.ReasoningStart()));
                        }
                        events.add(event("reasoning", new ChatEventPayloads.Reasoning(reasoning)));
                    }
                    if (chunk.content() != null && !chunk.content().isEmpty()) {
                        if (reasoningStarted[0] && !reasoningEnded[0]) {
                            reasoningEnded[0] = true;
                            events.add(event("reasoning_end", new ChatEventPayloads.ReasoningEnd()));
                        }
                        events.add(event("delta", new ChatEventPayloads.Delta(chunk.content())));
                    }
                    return events;
                })
                .doOnNext(e -> publishToStreamTask(state.conversationId, List.of(e)))
                .concatWith(Flux.defer(() -> {
                    // 轮末兜底：思考未随正文收尾（如推理后直接进工具轮）补发 end 再进下一轮
                    if (reasoningStarted[0] && !reasoningEnded[0]) {
                        reasoningEnded[0] = true;
                        ServerSentEvent<Object> end = event("reasoning_end", new ChatEventPayloads.ReasoningEnd());
                        publishToStreamTask(state.conversationId, List.of(end));
                        return Flux.just(end).concatWith(nextStep(context, state, round));
                    }
                    return nextStep(context, state, round);
                }));
    }

    /** 轮次结束分支：执行工具进入下一轮，或收尾（done 事件 + 终态落库） */
    private Flux<ServerSentEvent<Object>> nextStep(List<ModelMessage> context, ChatStreamState state, int round) {
        state.foldRoundUsage();
        if (!state.pendingToolCalls.isEmpty()) {
            if (round >= MAX_TOOL_ROUNDS) {
                log.warn("工具调用轮次达到上限 {}，中止工具循环: messageId={}", MAX_TOOL_ROUNDS, state.messageId);
                state.pendingToolCalls.clear();
            } else {
                return executeToolRound(context, state, round);
            }
        }
        finishOnce(state, MessageStatus.DONE);
        ServerSentEvent<Object> doneEvent = state.doneEvent();
        // done 事件先进缓冲再关任务：resume 客户端需要终态事件判定生成结束
        publishToStreamTask(state.conversationId, List.of(doneEvent));
        completeStreamTask(state.conversationId);
        return Flux.just(doneEvent);
    }

    /**
     * 执行本轮工具调用：发 tool_call SSE 事件 → 同步执行 → 追加助手(tool_calls)与工具结果消息 → 递归下一轮。
     * 工具方法读 MerchantContext（ThreadLocal），而此段跑在模型流的反应式线程上，
     * 故先回填 stream() 入口捕获的登录上下文，执行完恢复原状。
     */
    private Flux<ServerSentEvent<Object>> executeToolRound(List<ModelMessage> context, ChatStreamState state,
            int round) {
        List<ModelToolCall> calls = state.drainToolCalls();
        List<ServerSentEvent<Object>> toolEvents = new ArrayList<>(calls.size());
        List<ModelMessage> next = new ArrayList<>(context);
        next.add(ModelMessage.assistantToolCalls(state.roundContent.toString(), calls));
        state.roundContent.setLength(0);

        SecurityContext previous = SecurityContextHolder.getContext();
        SecurityContextHolder.setContext(state.securityContext);
        try {
            for (ModelToolCall call : calls) {
                toolEvents.add(state.toolCallEvent(call, "start"));
                next.add(ModelMessage.toolResult(call, analyticsTools.execute(call.name(), call.arguments())));
                toolEvents.add(state.toolCallEvent(call, "done"));
            }
        } finally {
            SecurityContextHolder.setContext(previous);
        }
        toolEvents.forEach(e -> publishToStreamTask(state.conversationId, List.of(e)));
        return Flux.concat(Flux.fromIterable(toolEvents),
                Flux.defer(() -> streamRound(next, state, round + 1)));
    }

    /** 流式异常统一收尾：落库 ERROR 终态 → 发 error 事件 → 关续传任务 */
    private Flux<ServerSentEvent<Object>> streamError(Throwable error, ChatStreamState state) {
        // 先解析面向用户的文案，再随失败终态落库：刷新后仍展示同一条报错
        String errorMessage = "AI 服务暂时不可用，请稍后重试";
        int errorCode = ErrorCode.INTERNAL_ERROR.getCode();
        if (error instanceof IllegalArgumentException) {
            errorMessage = error.getMessage();
            errorCode = ErrorCode.PARAM_INVALID.getCode();
        } else if (error.getMessage() != null && error.getMessage().contains("429")) {
            errorMessage = "请求过于频繁，请稍后再试";
            errorCode = ErrorCode.BUSINESS_ERROR.getCode();
        } else if (error.getMessage() != null && error.getMessage().contains("timeout")) {
            errorMessage = "AI 服务响应超时，请稍后重试";
        }

        finishOnce(state, MessageStatus.ERROR, errorMessage);
        log.warn("Chat stream failed for message {}: {}", state.messageId, error.getMessage(), error);

        ServerSentEvent<Object> errorEvent = state.errorEvent(errorCode, errorMessage);
        publishToStreamTask(state.conversationId, List.of(errorEvent));
        completeStreamTask(state.conversationId);
        return Flux.just(errorEvent);
    }

    /** chunk 级客套话过滤：仅移除模板话术，不动业务数字/引用/工具数据 */
    private ModelChunk filterTone(ModelChunk chunk) {
        if (toneFilters == null || chunk.content() == null || chunk.content().isEmpty()) {
            return chunk;
        }
        ToneFilter filter = toneFilters.getIfAvailable();
        if (filter == null) {
            return chunk;
        }
        String filtered = filter.filterChunk(chunk.content());
        if (filtered.equals(chunk.content())) {
            return chunk;
        }
        return new ModelChunk(filtered, chunk.promptTokens(), chunk.completionTokens(), chunk.reasoning(),
                chunk.toolCalls());
    }

    /**
     * 把 RAG 检索上下文拼到模型输入的最后一条用户消息上（与附件文档同样的拼接位置）。
     * 只作用于发给模型的上下文，不落库——用户气泡与标题始终展示原始提问。
     */
    private static List<ModelMessage> withRagContext(List<ModelMessage> context, String ragContext) {
        if (ragContext == null || ragContext.isBlank()) {
            return context;
        }
        List<ModelMessage> updated = new ArrayList<>(context);
        for (int index = updated.size() - 1; index >= 0; index--) {
            ModelMessage message = updated.get(index);
            if (message.role() == MessageRole.USER) {
                String base = message.content() == null ? "" : message.content();
                String content = base.isBlank() ? ragContext : base + "\n\n【参考文档】\n" + ragContext;
                updated.set(index, new ModelMessage(message.role(), content, message.images()));
                break;
            }
        }
        return List.copyOf(updated);
    }

    /** SSE 续传埋点：模块关闭或缓冲区写入失败时静默降级，聊天主链路不受影响 */
    private void publishToStreamTask(String conversationId, List<ServerSentEvent<Object>> events) {
        if (streamTasks == null) {
            return;
        }
        try {
            streamTasks.ifAvailable(service -> service.publish(conversationId, events));
        } catch (Exception e) {
            log.warn("SSE 缓冲写入失败（不影响生成）: {}", e.getMessage());
        }
    }

    private void completeStreamTask(String conversationId) {
        if (streamTasks == null) {
            return;
        }
        try {
            streamTasks.ifAvailable(service -> service.complete(conversationId));
        } catch (Exception e) {
            log.warn("SSE 任务收尾失败（不影响生成）: {}", e.getMessage());
        }
    }

    private static ServerSentEvent<Object> event(String name, Object data) {
        return ServerSentEvent.<Object>builder(new Envelope(ErrorCode.SUCCESS.getCode(), data, "OK"))
                .event(name).build();
    }

    private static ServerSentEvent<Object> errorEvent(int code, String message) {
        return ServerSentEvent.<Object>builder(new Envelope(code, null, message)).event("error").build();
    }
}
