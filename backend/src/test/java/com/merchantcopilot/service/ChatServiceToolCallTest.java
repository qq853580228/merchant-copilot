package com.merchantcopilot.service;

import com.merchantcopilot.ai.ModelMessage;
import com.merchantcopilot.ai.ModelToolCall;
import com.merchantcopilot.ai.tools.AnalyticsTools;
import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.dto.ChatEventPayloads;
import com.merchantcopilot.dto.Envelope;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.security.CurrentUserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.codec.ServerSentEvent;

import java.time.Duration;
import java.util.List;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * T1.1b 流式 tool_calls 循环验收（PRODUCT_PLAN 1.4）：
 * 第 1 轮脚本返回 get_sales_summary 调用，第 2 轮返回纯文本；
 * 断言工具执行 1 次、tool 消息被追加进第 2 轮上下文、最终文本为第 2 轮内容。
 */
@ExtendWith(MockitoExtension.class)
class ChatServiceToolCallTest {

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
    @Mock
    private AnalyticsTools analyticsTools;

    @BeforeEach
    void setUp() {
        when(currentUserService.currentUserId()).thenReturn(1L);
        when(analyticsTools.callbacks()).thenReturn(List.of());
        when(analyticsTools.execute(eq("get_sales_summary"), any()))
                .thenReturn("{\"salesAmount\":420}");
    }

    @Test
    void toolCallRoundExecutesToolOnceAndContinuesWithScriptedText() {
        ScriptedChatModel scripted = new ScriptedChatModel()
                .enqueue("", new ModelToolCall("call-1", "get_sales_summary",
                        "{\"dateFrom\":\"2026-12-01\",\"dateTo\":\"2026-12-17\"}"))
                .enqueue("第2轮最终答案");
        ChatService chatService = new ChatService(conversationService, scripted, rateLimiter,
                currentUserService, new AiProperties(), fileStorageService);
        chatService.setAnalyticsTools(analyticsTools);
        givenPreparedChat();

        List<ServerSentEvent<Object>> events = chatService.stream(CONVERSATION_ID,
                        new StreamMessageRequest("销售额", false, null))
                .collectList().block(Duration.ofSeconds(15));

        assertThat(events).isNotNull();
        List<String> sequence = events.stream().map(ServerSentEvent::event).collect(Collectors.toList());
        assertThat(sequence).containsExactly("meta", "meta", "tool_call", "tool_call", "delta", "done");

        // 工具被执行 1 次
        verify(analyticsTools, times(1)).execute(eq("get_sales_summary"), anyString());

        // tool 消息被追加：第 2 轮请求上下文含 role=TOOL 及工具结果
        assertThat(scripted.invocations).hasSize(2);
        assertThat(scripted.invocations.get(1))
                .anyMatch(message -> message.role() == MessageRole.TOOL
                        && message.content().contains("420"));

        // 最终文本为第 2 轮内容
        String answer = events.stream()
                .filter(event -> "delta".equals(event.event()))
                .map(event -> ((ChatEventPayloads.Delta) ((Envelope) event.data()).data()).content())
                .collect(Collectors.joining());
        assertThat(answer).isEqualTo("第2轮最终答案");

        ChatEventPayloads.Done done = (ChatEventPayloads.Done) ((Envelope) events.get(events.size() - 1).data()).data();
        assertThat(done.status()).isEqualTo("done");
    }

    private void givenPreparedChat() {
        when(conversationService.prepareChat(eq(CONVERSATION_ID), any(StreamMessageRequest.class),
                eq("scripted-chat-model"), eq("1"), anyList()))
                .thenReturn(new PreparedChat(MESSAGE_ID, "user-message-id",
                        List.of(new ModelMessage(MessageRole.USER, "分析新品销售"))));
    }
}
