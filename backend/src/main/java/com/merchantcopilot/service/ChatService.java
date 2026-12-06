package com.merchantcopilot.service;

import com.merchantcopilot.ai.ChatModelClient;
import com.merchantcopilot.ai.ModelChunk;
import com.merchantcopilot.dto.ChatEventPayloads;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.model.MessageStatus;
import com.merchantcopilot.security.CurrentUserService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

@Service
public class ChatService {

    private static final Logger log = LoggerFactory.getLogger(ChatService.class);

    private final ConversationService conversationService;
    private final ChatModelClient chatModelClient;
    private final ChatRateLimiter rateLimiter;
    private final CurrentUserService currentUserService;

    public ChatService(ConversationService conversationService, ChatModelClient chatModelClient,
            ChatRateLimiter rateLimiter, CurrentUserService currentUserService) {
        this.conversationService = conversationService;
        this.chatModelClient = chatModelClient;
        this.rateLimiter = rateLimiter;
        this.currentUserService = currentUserService;
    }

    public Flux<ServerSentEvent<Object>> stream(String conversationId, StreamMessageRequest request) {
        String owner = String.valueOf(currentUserService.currentUserId());
        rateLimiter.check(owner);
        String model = chatModelClient.modelName();
        PreparedChat prepared = conversationService.prepareChat(conversationId, request, model, owner);
        String messageId = prepared.assistantMessageId();

        long startedNanos = System.nanoTime();
        StringBuilder answer = new StringBuilder();
        AtomicLong ttftMs = new AtomicLong(-1);
        AtomicReference<Integer> promptTokens = new AtomicReference<>();
        AtomicReference<Integer> completionTokens = new AtomicReference<>();
        AtomicBoolean finished = new AtomicBoolean();

        Flux<ServerSentEvent<Object>> modelEvents = chatModelClient.stream(prepared.messages())
                .doOnNext(chunk -> {
                    captureUsage(chunk, promptTokens, completionTokens);
                    if (chunk.content() != null && !chunk.content().isEmpty()) {
                        ttftMs.compareAndSet(-1, elapsedMillis(startedNanos));
                        answer.append(chunk.content());
                    }
                })
                .filter(chunk -> chunk.content() != null && !chunk.content().isEmpty())
                .map(chunk -> event("delta", new ChatEventPayloads.Delta(chunk.content())))
                .concatWith(Mono.fromSupplier(() -> {
                    long durationMs = elapsedMillis(startedNanos);
                    Long measuredTtft = nullableTtft(ttftMs.get());
                    finishOnce(finished, messageId, conversationId, answer.toString(), MessageStatus.DONE, model,
                            durationMs, measuredTtft, owner);
                    return event("done", new ChatEventPayloads.Done(messageId, MessageStatus.DONE.getValue(),
                            durationMs, measuredTtft, promptTokens.get(), completionTokens.get()));
                }));

        return Flux.concat(Mono.just(event("meta", new ChatEventPayloads.Meta(messageId, model))), modelEvents)
                .onErrorResume(error -> {
                    long durationMs = elapsedMillis(startedNanos);
                    finishOnce(finished, messageId, conversationId, answer.toString(), MessageStatus.ERROR, model,
                            durationMs, nullableTtft(ttftMs.get()), owner);
                    log.warn("Chat stream failed for message {} ({})", messageId, error.getClass().getSimpleName());
                    return Mono.just(event("error", new ChatEventPayloads.Error(
                            "AI 服务暂时不可用，请稍后重试", messageId, true)));
                })
                .doOnCancel(() -> finishOnce(finished, messageId, conversationId, answer.toString(),
                        MessageStatus.STOPPED, model, elapsedMillis(startedNanos), nullableTtft(ttftMs.get()), owner));
    }

    private void finishOnce(AtomicBoolean finished, String messageId, String conversationId, String content,
            MessageStatus status, String model, Long durationMs, Long ttftMs, String owner) {
        if (finished.compareAndSet(false, true)) {
            conversationService.completeMessage(messageId, conversationId, content, status, model, durationMs, ttftMs,
                    owner);
        }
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
