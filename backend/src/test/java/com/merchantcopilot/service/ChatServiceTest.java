package com.merchantcopilot.service;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNotNull;
import static org.mockito.ArgumentMatchers.isNull;
import org.mockito.Mock;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.codec.ServerSentEvent;

import com.merchantcopilot.ai.ChatModelClient;
import com.merchantcopilot.ai.DemoChatModelClient;
import com.merchantcopilot.ai.ModelChunk;
import com.merchantcopilot.ai.ModelMessage;
import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.dto.ChatEventPayloads;
import com.merchantcopilot.dto.Envelope;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.model.MessageStatus;
import com.merchantcopilot.rag.dto.RagSearchResult;
import com.merchantcopilot.rag.service.contract.RagService;
import com.merchantcopilot.security.CurrentUserService;
import com.merchantcopilot.test.TestSecurity;

import reactor.core.publisher.Flux;
import reactor.test.StepVerifier;

@ExtendWith(MockitoExtension.class)
class ChatServiceTest {

    private static final String CONVERSATION_ID = "conversation-1";
    private static final String MESSAGE_ID = "assistant-1";

    @Mock
    private ConversationService conversationService;
    @Mock
    private ChatRateLimiter rateLimiter;
    @Mock
    private CurrentUserService currentUserService;
    @Mock
    private FileStorageService fileStorageService;

    @BeforeEach
    void setUp() {
        when(currentUserService.currentUserId()).thenReturn(1L);
    }

    @Test
    void demoStreamEmitsNamedEventsAndPersistsDoneAnswer() {
        ChatService chatService = new ChatService(conversationService, new DemoChatModelClient(), rateLimiter,
                currentUserService, new AiProperties(), fileStorageService);
        givenPreparedChat("demo-merchant-copilot");

        List<ServerSentEvent<Object>> events = chatService.stream(CONVERSATION_ID,
                new StreamMessageRequest("分析新品销售", false, null)).collectList().block(Duration.ofSeconds(15));

        assertThat(events).isNotNull();
        assertThat(events).hasSizeGreaterThan(3);
        assertThat(events.get(0).event()).isEqualTo("meta");
        Envelope metaEnv = (Envelope) events.get(0).data();
        assertThat(metaEnv.code()).isEqualTo(200);
        ChatEventPayloads.Meta meta = (ChatEventPayloads.Meta) metaEnv.data();
        assertThat(meta.messageId()).isEqualTo(MESSAGE_ID);
        assertThat(meta.userMessageId()).isEqualTo("user-message-id");
        assertThat(meta.model()).isEqualTo("demo-merchant-copilot");
        assertThat(meta.references()).isEmpty();
        // 代次随 meta 下发：前端「停止」据此精确取消本轮，不会误伤重新生成的新一轮
        assertThat(meta.generationId()).isNotBlank();
        assertThat(events.subList(1, events.size() - 1))
                .allSatisfy(event -> assertThat(event.event()).isIn("delta", "reasoning", "reasoning_start", "reasoning_end"));
        assertThat(events).anySatisfy(event -> assertThat(event.event()).isEqualTo("reasoning"));
        String answer = events.stream()
                .filter(event -> "delta".equals(event.event()))
                .map(event -> ((ChatEventPayloads.Delta) ((Envelope) event.data()).data()).content())
                .collect(Collectors.joining());
        assertThat(answer).contains("经营摘要（演示）").contains("| 方向 |");
        ChatEventPayloads.Done done = (ChatEventPayloads.Done) ((Envelope) events.get(events.size() - 1).data()).data();
        assertThat(events.get(events.size() - 1).event()).isEqualTo("done");
        assertThat(done.messageId()).isEqualTo(MESSAGE_ID);
        assertThat(done.status()).isEqualTo("done");
        assertThat(done.ttftMs()).isNotNull();
        assertThat(done.reasoningMs()).isNotNull();
        assertThat(done.promptTokens()).isPositive();
        assertThat(done.completionTokens()).isPositive();

        verify(conversationService).completeMessage(eq(MESSAGE_ID), eq(CONVERSATION_ID),
                argThat(content -> content.contains("经营摘要（演示）")), eq(MessageStatus.DONE),
                eq("demo-merchant-copilot"), anyLong(), isNotNull(), isNotNull(),
                argThat(reasoning -> reasoning != null && !reasoning.isBlank()), eq("1"), isNull());
        verify(rateLimiter).check("1");
    }

    @Test
    void modelErrorPersistsPartialAnswerAsErrorAndEmitsErrorEvent() {
        ChatModelClient failingClient = new ChatModelClient() {
            @Override
            public String modelName() {
                return "failing-model";
            }

            @Override
            public Flux<ModelChunk> stream(List<ModelMessage> messages, String model) {
                return Flux.concat(Flux.just(ModelChunk.content("已生成部分")),
                        Flux.error(new IllegalStateException("upstream failed")));
            }
        };
        ChatService chatService = new ChatService(conversationService, failingClient, rateLimiter, currentUserService,
                new AiProperties(), fileStorageService);
        givenPreparedChat("failing-model");

        List<ServerSentEvent<Object>> events = chatService.stream(CONVERSATION_ID,
                new StreamMessageRequest("问题", false, null)).collectList().block(Duration.ofSeconds(5));

        assertThat(events).isNotNull();
        assertThat(events).extracting(ServerSentEvent::event).containsExactly("meta", "delta", "error");
        Envelope env = (Envelope) events.get(2).data();
        assertThat(env.code()).isEqualTo(50001);
        assertThat(env.data()).isNull();
        assertThat(env.message()).isEqualTo("AI 服务暂时不可用，请稍后重试");
        verify(conversationService).completeMessage(eq(MESSAGE_ID), eq(CONVERSATION_ID), eq("已生成部分"),
                eq(MessageStatus.ERROR), eq("failing-model"), anyLong(), isNotNull(), any(), any(), eq("1"),
                eq("AI 服务暂时不可用，请稍后重试"));
    }

    @Test
    void metaCarriesGenerationIdSoStopCanTargetOneRun() {
        ChatModelClient nonCompletingClient = new ChatModelClient() {
            @Override
            public String modelName() {
                return "slow-model";
            }

            @Override
            public Flux<ModelChunk> stream(List<ModelMessage> messages, String model) {
                return Flux.create(sink -> sink.next(ModelChunk.content("部分内容")));
            }
        };
        ChatService chatService = new ChatService(conversationService, nonCompletingClient, rateLimiter,
                currentUserService, new AiProperties(), fileStorageService);
        givenPreparedChat("slow-model");

        StepVerifier.create(chatService.stream(CONVERSATION_ID, new StreamMessageRequest("问题", false, null)))
                .expectNextMatches(event -> {
                    ChatEventPayloads.Meta meta = (ChatEventPayloads.Meta) ((Envelope) event.data()).data();
                    return "meta".equals(event.event()) && meta.generationId() != null
                            && !meta.generationId().isBlank();
                })
                .thenCancel()
                .verify(Duration.ofSeconds(5));
    }

    @Test
    void clientCancellationKeepsGeneratingAndPersistsCompleteAnswer() {
        ChatModelClient streamingClient = new ChatModelClient() {
            @Override
            public String modelName() {
                return "slow-model";
            }

            @Override
            public Flux<ModelChunk> stream(List<ModelMessage> messages, String model) {
                return Flux.just(ModelChunk.content("部分"), ModelChunk.content("内容"))
                        .delayElements(Duration.ofMillis(120));
            }
        };
        ChatService chatService = new ChatService(conversationService, streamingClient, rateLimiter,
                currentUserService, new AiProperties(), fileStorageService);
        givenPreparedChat("slow-model");

        StepVerifier.create(chatService.stream(CONVERSATION_ID, new StreamMessageRequest("问题", false, null)))
                .expectNextMatches(event -> "meta".equals(event.event()))
                .expectNextMatches(event -> "delta".equals(event.event())
                        && "部分".equals(((ChatEventPayloads.Delta) ((Envelope) event.data()).data()).content()))
                .thenCancel()
                .verify(Duration.ofSeconds(5));

        // 页面刷新/关闭导致的连接中断不应终止生成，后台继续跑完并落库完整内容
        verify(conversationService, timeout(5000)).completeMessage(eq(MESSAGE_ID), eq(CONVERSATION_ID),
                eq("部分内容"), eq(MessageStatus.DONE), eq("slow-model"), anyLong(), isNotNull(), any(), any(), eq("1"),
                isNull());
    }

    @Test
    void stopRequestCancelsBackgroundGenerationAndPersistsReceivedAnswerAsStopped() {
        ChatModelClient nonCompletingClient = new ChatModelClient() {
            @Override
            public String modelName() {
                return "slow-model";
            }

            @Override
            public Flux<ModelChunk> stream(List<ModelMessage> messages, String model) {
                return Flux.create(sink -> sink.next(ModelChunk.content("部分内容")));
            }
        };
        ChatService chatService = new ChatService(conversationService, nonCompletingClient, rateLimiter,
                currentUserService, new AiProperties(), fileStorageService);
        givenPreparedChat("slow-model");

        StepVerifier.create(chatService.stream(CONVERSATION_ID, new StreamMessageRequest("问题", false, null)))
                .expectNextMatches(event -> "meta".equals(event.event()))
                .expectNextMatches(event -> "delta".equals(event.event()))
                .then(() -> chatService.requestStop(MESSAGE_ID))
                .thenCancel()
                .verify(Duration.ofSeconds(5));

        verify(conversationService, timeout(2000)).completeMessage(eq(MESSAGE_ID), eq(CONVERSATION_ID),
                eq("部分内容"), eq(MessageStatus.STOPPED), eq("slow-model"), anyLong(), isNotNull(), any(), any(), eq("1"),
                isNull());
    }

    @Test
    void stopRequestReturnsOnlyAfterTerminalStatusPersisted() {
        ChatModelClient nonCompletingClient = new ChatModelClient() {
            @Override
            public String modelName() {
                return "slow-model";
            }

            @Override
            public Flux<ModelChunk> stream(List<ModelMessage> messages, String model) {
                return Flux.create(sink -> sink.next(ModelChunk.content("部分内容")));
            }
        };
        ChatService chatService = new ChatService(conversationService, nonCompletingClient, rateLimiter,
                currentUserService, new AiProperties(), fileStorageService);
        givenPreparedChat("slow-model");

        StepVerifier.create(chatService.stream(CONVERSATION_ID, new StreamMessageRequest("问题", false, null)))
                .expectNextMatches(event -> "meta".equals(event.event()))
                .then(() -> {
                    chatService.requestStop(MESSAGE_ID);
                    // 停止接口返回时终态必须已落库：否则前端回查仍读到 streaming，会误触发 /resume 续接
                    verify(conversationService).completeMessage(eq(MESSAGE_ID), eq(CONVERSATION_ID),
                            anyString(), eq(MessageStatus.STOPPED), eq("slow-model"), anyLong(), isNotNull(),
                            any(), any(), eq("1"), isNull());
                })
                .thenCancel()
                .verify(Duration.ofSeconds(5));
    }

    @Test
    void stopRequestArrivingBeforeGenerationRegistersIsNotDropped() {
        ChatModelClient nonCompletingClient = new ChatModelClient() {
            @Override
            public String modelName() {
                return "slow-model";
            }

            @Override
            public Flux<ModelChunk> stream(List<ModelMessage> messages, String model) {
                return Flux.create(sink -> sink.next(ModelChunk.content("部分内容")));
            }
        };
        ChatService chatService = new ChatService(conversationService, nonCompletingClient, rateLimiter,
                currentUserService, new AiProperties(), fileStorageService);
        givenPreparedChat("slow-model");

        // meta 还没下发就点停止：停止请求早于生成订阅登记，意图不能丢，否则后台会继续生成
        chatService.requestStop(MESSAGE_ID);

        // connect() 在 stream() 内部即时执行：登记订阅后立即按停止意图取消生成
        chatService.stream(CONVERSATION_ID, new StreamMessageRequest("问题", false, null));

        verify(conversationService, timeout(2000)).completeMessage(eq(MESSAGE_ID), eq(CONVERSATION_ID),
                anyString(), eq(MessageStatus.STOPPED), eq("slow-model"), anyLong(), isNotNull(), any(), any(), eq("1"),
                isNull());
    }

    @Test
    void forwardsSelectedModelFromConfiguredList() {
        AiProperties aiProperties = new AiProperties();
        AiProperties.ModelOption option = new AiProperties.ModelOption();
        option.setId("qwen-plus");
        option.setLabel("通义千问 Plus");
        aiProperties.setModels(List.of(option));

        AtomicReference<String> usedModel = new AtomicReference<>();
        ChatModelClient client = new ChatModelClient() {
            @Override
            public String modelName() {
                return "default-model";
            }

            @Override
            public Flux<ModelChunk> stream(List<ModelMessage> messages, String model) {
                usedModel.set(model);
                return Flux.just(ModelChunk.content("ok"));
            }
        };
        ChatService chatService = new ChatService(conversationService, client, rateLimiter, currentUserService,
                aiProperties, fileStorageService);
        when(conversationService.prepareChat(eq(CONVERSATION_ID), any(StreamMessageRequest.class), eq("qwen-plus"),
                eq("1"), anyList()))
                .thenReturn(new PreparedChat(MESSAGE_ID, "user-message-id",
                        List.of(new ModelMessage(MessageRole.USER, "问题"))));

        chatService.stream(CONVERSATION_ID, new StreamMessageRequest("问题", false, "qwen-plus"))
                .collectList().block(Duration.ofSeconds(5));

        assertThat(usedModel.get()).isEqualTo("qwen-plus");
    }

    @Test
    void metaWithMessageIdArrivesBeforeRagRetrieval() throws Exception {
        TestSecurity.setCurrentUser();
        try {
            RagService ragService = mock(RagService.class);
            CountDownLatch ragStarted = new CountDownLatch(1);
            CountDownLatch releaseRag = new CountDownLatch(1);
            when(ragService.buildContextWithCitations(any(), eq("问题"))).thenAnswer(invocation -> {
                ragStarted.countDown();
                releaseRag.await(5, TimeUnit.SECONDS);
                return "检索上下文";
            });
            when(ragService.search(any(), eq("问题"))).thenReturn(List.of(
                    new RagSearchResult("片段", 1L, "doc.md", 0, 0.9)));
            @SuppressWarnings("unchecked")
            ObjectProvider<RagService> provider = mock(ObjectProvider.class);
            when(provider.getIfAvailable()).thenReturn(ragService);

            AiProperties aiProperties = new AiProperties();
            aiProperties.getRag().setEnabled(true);
            ChatService chatService = new ChatService(conversationService, new DemoChatModelClient(), rateLimiter,
                    currentUserService, aiProperties, fileStorageService);
            chatService.setRagServices(provider);
            givenPreparedChat("demo-merchant-copilot");

            StepVerifier.create(chatService.stream(CONVERSATION_ID, new StreamMessageRequest("问题", false, null)))
                    // 首条 meta 不等 RAG 检索完成，前端据此才能「停止」
                    .assertNext(event -> {
                        assertThat(event.event()).isEqualTo("meta");
                        ChatEventPayloads.Meta meta = (ChatEventPayloads.Meta) ((Envelope) event.data()).data();
                        assertThat(meta.messageId()).isEqualTo(MESSAGE_ID);
                        assertThat(meta.userMessageId()).isEqualTo("user-message-id");
                        assertThat(meta.model()).isEqualTo("demo-merchant-copilot");
                        assertThat(meta.references()).isEmpty();
                    })
                    .then(() -> releaseRag.countDown())
                    // RAG 命中后补发一条带引用的 meta
                    .assertNext(event -> {
                        assertThat(event.event()).isEqualTo("meta");
                        ChatEventPayloads.Meta meta = (ChatEventPayloads.Meta) ((Envelope) event.data()).data();
                        assertThat(meta.messageId()).isEqualTo(MESSAGE_ID);
                        assertThat(meta.model()).isEqualTo("demo-merchant-copilot");
                        assertThat(meta.references()).hasSize(1);
                        assertThat(meta.references().get(0).sourcePath()).isEqualTo("doc.md");
                    })
                    .thenConsumeWhile(event -> !"done".equals(event.event()))
                    .expectNextMatches(event -> "done".equals(event.event()))
                    .verifyComplete();

            assertThat(ragStarted.await(5, TimeUnit.SECONDS)).isTrue();
            verify(conversationService).saveRagReferences(eq(MESSAGE_ID), anyList());
        } finally {
            TestSecurity.clear();
        }
    }

    private void givenPreparedChat(String model) {
        when(conversationService.prepareChat(eq(CONVERSATION_ID), any(StreamMessageRequest.class), eq(model),
                eq("1"), anyList()))
                .thenReturn(new PreparedChat(MESSAGE_ID, "user-message-id",
                        List.of(new ModelMessage(MessageRole.USER, "分析新品销售"))));
    }
}
