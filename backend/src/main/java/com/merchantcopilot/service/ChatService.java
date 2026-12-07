package com.merchantcopilot.service;

import com.merchantcopilot.ai.ChatModelClient;
import com.merchantcopilot.ai.ModelChunk;
import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.dto.ChatEventPayloads;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.model.MessageStatus;
import com.merchantcopilot.security.CurrentUserService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
        List<ResolvedAttachment> attachments = resolveAttachments(request.attachmentIds());
        PreparedChat prepared = conversationService.prepareChat(conversationId, request, model, owner, attachments);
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
        Flux<ServerSentEvent<Object>> modelEvents = chatModelClient
                .stream(prepared.messages(), model, request.thinking())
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
                .concatWith(Mono.fromSupplier(() -> {
                    long durationMs = elapsedMillis(startedNanos);
                    Long measuredTtft = nullableTtft(ttftMs.get());
                    Long measuredReasoning = measuredReasoningMs(reasoningSeen, reasoningMs, startedNanos);
                    finishOnce(finished, messageId, conversationId, answer.toString(), MessageStatus.DONE, model,
                            durationMs, measuredTtft, measuredReasoning, owner);
                    return event("done", new ChatEventPayloads.Done(messageId, MessageStatus.DONE.getValue(),
                            durationMs, measuredTtft, measuredReasoning, promptTokens.get(),
                            completionTokens.get()));
                }));

        Flux<ServerSentEvent<Object>> generation = Flux.concat(Mono.just(event("meta",
                new ChatEventPayloads.Meta(messageId, prepared.userMessageId(), model))), modelEvents)
                .onErrorResume(error -> {
                    long durationMs = elapsedMillis(startedNanos);
                    finishOnce(finished, messageId, conversationId, answer.toString(), MessageStatus.ERROR, model,
                            durationMs, nullableTtft(ttftMs.get()),
                            measuredReasoningMs(reasoningSeen, reasoningMs, startedNanos), owner);
                    log.warn("Chat stream failed for message {} ({})", messageId, error.getClass().getSimpleName());
                    return Mono.just(event("error", new ChatEventPayloads.Error(
                            "AI 服务暂时不可用，请稍后重试", messageId, true)));
                })
                .doOnCancel(() -> finishOnce(finished, messageId, conversationId, answer.toString(),
                        stopRequested.contains(messageId) ? MessageStatus.STOPPED : MessageStatus.DONE, model,
                        elapsedMillis(startedNanos), nullableTtft(ttftMs.get()),
                        measuredReasoningMs(reasoningSeen, reasoningMs, startedNanos), owner))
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
            MessageStatus status, String model, Long durationMs, Long ttftMs, Long reasoningMs, String owner) {
        if (finished.compareAndSet(false, true)) {
            stopRequested.remove(messageId);
            conversationService.completeMessage(messageId, conversationId, content, status, model, durationMs, ttftMs,
                    reasoningMs, owner);
        }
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

    private static ServerSentEvent<Object> event(String name, Object data) {
        return ServerSentEvent.<Object>builder(data).event(name).build();
    }
}
