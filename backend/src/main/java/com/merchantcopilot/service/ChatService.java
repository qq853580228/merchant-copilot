package com.merchantcopilot.service;

import com.merchantcopilot.ai.ChatModelClient;
import com.merchantcopilot.ai.ModelChunk;
import com.merchantcopilot.ai.ModelMessage;
import com.merchantcopilot.aitone.service.contract.ToneFilter;
import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.dto.ChatEventPayloads;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.exception.ChatRequestException;
import com.merchantcopilot.exception.ConversationNotFoundException;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.model.MessageStatus;
import com.merchantcopilot.rag.dto.RagSearchResult;
import com.merchantcopilot.rag.service.contract.RagService;
import com.merchantcopilot.security.CurrentUserService;
import com.merchantcopilot.sse.service.contract.StreamTaskService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import reactor.core.Disposable;
import reactor.core.publisher.ConnectableFlux;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

@Service
public class ChatService {

    private static final Logger log = LoggerFactory.getLogger(ChatService.class);

    /** 用户主动点击「停止」的消息 id；页面刷新/关闭只中断连接，不会进入此集合 */
    private final Set<String> stopRequested = ConcurrentHashMap.newKeySet();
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

        // RAG 知识库检索：生成前先搜相关文档，注入引用上下文（仅附件消息没有可检索的正文，跳过）。
        // 检索结果只拼进模型输入，不改写 request——用户消息落库、标题生成都必须保持原始提问。
        List<RagSearchResult> ragSearchResults = List.of();
        String ragContext = "";
        if (ragServices != null) {
            RagService ragService = ragServices.getIfAvailable();
            if (ragService != null && aiProperties.getRag().isEnabled() && !request.content().isBlank()) {
                try {
                    // 用原始用户消息内容做检索 query
                    ragContext = ragService.buildContextWithCitations(request.content());
                    if (!ragContext.isBlank()) {
                        // 同时取出引用详情发给前端展示
                        ragSearchResults = ragService.search(request.content());
                    }
                } catch (Exception e) {
                    log.warn("RAG 检索失败，不影响主流程: {}", e.getMessage());
                    ragContext = "";
                }
            }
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
            boolean retryable = true;
            if (e instanceof IllegalArgumentException) {
                errorMessage = e.getMessage();
                retryable = false; // 业务错误不可重试
            } else {
                errorMessage = "服务暂时不可用，请稍后重试";
            }
            return Flux.just(event("error", new ChatEventPayloads.Error(errorMessage, null, retryable)));
        }

        String messageId = prepared.assistantMessageId();

        long startedNanos = System.nanoTime();
        StringBuilder answer = new StringBuilder();
        AtomicLong ttftMs = new AtomicLong(-1);
        /** 推理结束时间（首个正文片段到达），-1 表示尚未结束 */
        AtomicLong reasoningMs = new AtomicLong(-1);
        AtomicBoolean reasoningSeen = new AtomicBoolean();
        AtomicReference<Integer> promptTokens = new AtomicReference<>();
        AtomicReference<Integer> completionTokens = new AtomicReference<>();
        AtomicBoolean finished = new AtomicBoolean();

        StringBuilder reasoningSent = new StringBuilder();
        // meta 先进续传缓冲：刷新后 resume 的客户端靠它拿到 messageId/模型/RAG 引用
        ServerSentEvent<Object> metaEvent = event("meta",
                ChatEventPayloads.metaFrom(ragSearchResults, messageId, prepared.userMessageId(), model));
        publishToStreamTask(conversationId, List.of(metaEvent));
        Flux<ServerSentEvent<Object>> modelEvents = chatModelClient
                .stream(withRagContext(prepared.messages(), ragContext), model, request.thinking())
                .map(this::filterTone)
                .doOnNext(chunk -> {
                    captureUsage(chunk, promptTokens, completionTokens);
                    if (chunk.reasoning() != null && !chunk.reasoning().isBlank()) {
                        reasoningSeen.set(true);
                    }
                    if (chunk.content() != null && !chunk.content().isEmpty()) {
                        if (reasoningSeen.get()) {
                            reasoningMs.compareAndSet(-1, elapsedMillis(startedNanos));
                        }
                        ttftMs.compareAndSet(-1, elapsedMillis(startedNanos));
                        answer.append(chunk.content());
                    }
                })
                .flatMapIterable(chunk -> {
                    List<ServerSentEvent<Object>> events = new ArrayList<>(2);
                    String reasoning = reasoningDelta(chunk.reasoning(), reasoningSent);
                    if (reasoning != null) {
                        events.add(event("reasoning", new ChatEventPayloads.Reasoning(reasoning)));
                    }
                    if (chunk.content() != null && !chunk.content().isEmpty()) {
                        events.add(event("delta", new ChatEventPayloads.Delta(chunk.content())));
                    }
                    return events;
                })
                .doOnNext(e -> publishToStreamTask(conversationId, List.of(e)))
                .concatWith(Mono.fromSupplier(() -> {
                    long durationMs = elapsedMillis(startedNanos);
                    Long measuredTtft = nullableTtft(ttftMs.get());
                    Long measuredReasoning = measuredReasoningMs(reasoningSeen, reasoningMs, startedNanos);
                    finishOnce(finished, messageId, conversationId, answer.toString(), MessageStatus.DONE, model,
                            durationMs, measuredTtft, measuredReasoning,
                            persistedReasoning(reasoningSeen, reasoningSent), owner);
                    // done 事件先进缓冲再关任务：resume 客户端需要终态事件判定生成结束
                    ServerSentEvent<Object> doneEvent = event("done", new ChatEventPayloads.Done(messageId,
                            MessageStatus.DONE.getValue(), durationMs, measuredTtft, measuredReasoning,
                            promptTokens.get(), completionTokens.get()));
                    publishToStreamTask(conversationId, List.of(doneEvent));
                    completeStreamTask(conversationId);
                    return doneEvent;
                }));

        Flux<ServerSentEvent<Object>> generation = Flux.concat(Mono.just(metaEvent), modelEvents)
                .onErrorResume(error -> {
                    long durationMs = elapsedMillis(startedNanos);
                    finishOnce(finished, messageId, conversationId, answer.toString(), MessageStatus.ERROR, model,
                            durationMs, nullableTtft(ttftMs.get()),
                            measuredReasoningMs(reasoningSeen, reasoningMs, startedNanos),
                            persistedReasoning(reasoningSeen, reasoningSent), owner);
                    log.warn("Chat stream failed for message {}: {}", messageId, error.getMessage(), error);

                    // 根据错误类型返回不同的错误信息
                    String errorMessage = "AI 服务暂时不可用，请稍后重试";
                    boolean retryable = true;
                    if (error instanceof IllegalArgumentException) {
                        errorMessage = error.getMessage();
                        retryable = false;
                    } else if (error.getMessage() != null && error.getMessage().contains("429")) {
                        errorMessage = "请求过于频繁，请稍后再试";
                    } else if (error.getMessage() != null && error.getMessage().contains("timeout")) {
                        errorMessage = "AI 服务响应超时，请稍后重试";
                    }
                    ServerSentEvent<Object> errorEvent =
                            event("error", new ChatEventPayloads.Error(errorMessage, messageId, retryable));
                    publishToStreamTask(conversationId, List.of(errorEvent));
                    completeStreamTask(conversationId);
                    return Mono.just(errorEvent);
                })
                .doOnCancel(() -> {
                    finishOnce(finished, messageId, conversationId, answer.toString(),
                            stopRequested.contains(messageId) ? MessageStatus.STOPPED : MessageStatus.DONE, model,
                            elapsedMillis(startedNanos), nullableTtft(ttftMs.get()),
                            measuredReasoningMs(reasoningSeen, reasoningMs, startedNanos),
                            persistedReasoning(reasoningSeen, reasoningSent), owner);
                    completeStreamTask(conversationId);
                })
                .doFinally(signal -> {
                    runningGenerations.remove(messageId);
                    stopRequested.remove(messageId);
                });

        // 生成任务与 HTTP 连接解耦：SSE 断开（刷新/关闭页面）只会取消当前订阅，
        // 后台仍继续生成并落库完整回答；只有用户主动「停止」才会取消生成订阅。
        ConnectableFlux<ServerSentEvent<Object>> connectable = generation.replay();
        Disposable connection = connectable.connect();
        runningGenerations.put(messageId, connection);
        if (connection.isDisposed() || stopRequested.contains(messageId)) {
            connection.dispose();
            runningGenerations.remove(messageId, connection);
        }
        return connectable;
    }

    /**
     * 记录用户主动停止的意图并取消后台生成。
     * 刷新、关闭页面、切换网络等被动断开只取消 SSE 订阅，不会调用该方法，因此后台会继续生成完整回答。
     */
    public void requestStop(String messageId) {
        if (!StringUtils.hasText(messageId)) {
            return;
        }
        Disposable connection = runningGenerations.remove(messageId);
        if (connection == null) {
            return;
        }
        stopRequested.add(messageId);
        connection.dispose();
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

    private void finishOnce(AtomicBoolean finished, String messageId, String conversationId, String content,
            MessageStatus status, String model, Long durationMs, Long ttftMs, Long reasoningMs, String reasoning,
            String owner) {
        if (finished.compareAndSet(false, true)) {
            stopRequested.remove(messageId);
            conversationService.completeMessage(messageId, conversationId, content, status, model, durationMs, ttftMs,
                    reasoningMs, reasoning, owner);
        }
    }

    /** 思考过程全文：reasoningSent 累计了所有已发送的推理片段，无推理内容时落 NULL */
    private static String persistedReasoning(AtomicBoolean reasoningSeen, StringBuilder reasoningSent) {
        return reasoningSeen.get() ? reasoningSent.toString() : null;
    }

    /** 没有推理内容时返回 null；推理已开始但没有正文（中断）时按当前耗时计算 */
    private static Long measuredReasoningMs(AtomicBoolean reasoningSeen, AtomicLong reasoningMs,
            long startedNanos) {
        if (!reasoningSeen.get()) {
            return null;
        }
        long value = reasoningMs.get();
        return value < 0 ? elapsedMillis(startedNanos) : value;
    }

    /**
     * 兼容两种推理流：累计式（每块都是完整思考内容）与增量式。
     * 累计式通过已发送前缀去重，避免前端重复展示。
     */
    private static String reasoningDelta(String reasoning, StringBuilder sent) {
        if (reasoning == null || reasoning.isBlank()) {
            return null;
        }
        String previous = sent.toString();
        String delta = reasoning.startsWith(previous) ? reasoning.substring(previous.length()) : reasoning;
        if (delta.isEmpty()) {
            return null;
        }
        sent.append(delta);
        return delta;
    }

    private static void captureUsage(ModelChunk chunk, AtomicReference<Integer> promptTokens,
            AtomicReference<Integer> completionTokens) {
        if (chunk.promptTokens() != null) {
            promptTokens.set(chunk.promptTokens());
        }
        if (chunk.completionTokens() != null) {
            completionTokens.set(chunk.completionTokens());
        }
    }

    private static long elapsedMillis(long startedNanos) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNanos);
    }

    private static Long nullableTtft(long value) {
        return value < 0 ? null : value;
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
        return new ModelChunk(filtered, chunk.promptTokens(), chunk.completionTokens(), chunk.reasoning());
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
        return ServerSentEvent.<Object>builder(data).event(name).build();
    }
}
