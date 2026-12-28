package com.merchantcopilot.service;

import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import com.merchantcopilot.ai.ChatModelClient;
import com.merchantcopilot.ai.ModelChunk;
import com.merchantcopilot.ai.ModelMessage;
import com.merchantcopilot.ai.ModelToolCall;
import com.merchantcopilot.dto.ChatEventPayloads;
import com.merchantcopilot.dto.CreateConversationRequest;
import com.merchantcopilot.dto.Envelope;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.model.Conversation;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.test.TestSecurity;

import reactor.core.publisher.Flux;

/**
 * T1.1 Tool Calling 验收测试（PRODUCT_PLAN 1.4）：
 * 脚本化模型首轮发起 get_sales_summary 工具调用，ChatService 执行真实 H2 聚合后回灌，
 * 次轮模型基于工具结果生成含真实数字的回答；断言 SSE 事件序列与租户隔离。
 * 首轮流式注入 delayElements 强制切换线程，验证工具执行时的 SecurityContext 回填。
 */
@SpringBootTest(properties =
        "spring.datasource.url=jdbc:h2:mem:t1_1_tool_call;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1")
@ActiveProfiles("test")
class ChatToolCallingIntegrationTest {

    /** 脚本化模型：首轮发工具调用，次轮读取工具结果生成回答 */
    static class ScriptedToolModelClient implements ChatModelClient {

        final AtomicReference<List<ModelMessage>> lastMessages = new AtomicReference<>();
        final AtomicReference<List<ToolCallback>> lastTools = new AtomicReference<>();

        @Override
        public String modelName() {
            return "scripted-tool-model";
        }

        @Override
        public Flux<ModelChunk> stream(List<ModelMessage> messages, String model) {
            return stream(messages, model, false, List.of());
        }

        @Override
        public Flux<ModelChunk> stream(List<ModelMessage> messages, String model, boolean thinking,
                List<ToolCallback> tools) {
            lastMessages.set(messages);
            lastTools.set(tools);
            if (messages.stream().noneMatch(message -> message.role() == MessageRole.TOOL)) {
                // 首轮：注入延迟强制切线程，验证工具执行时的登录上下文回填
                return Flux.just(new ModelChunk("", 10, 5, null, List.of(new ModelToolCall("call-1",
                                "get_sales_summary",
                                "{\"dateFrom\":\"" + LocalDate.now().minusDays(1)
                                        + "\",\"dateTo\":\"" + LocalDate.now() + "\"}"))))
                        .delayElements(Duration.ofMillis(20));
            }
            // 次轮：解析工具结果 JSON 中的真实聚合数并生成回答
            String toolResult = messages.stream()
                    .filter(message -> message.role() == MessageRole.TOOL)
                    .reduce((first, second) -> second)
                    .map(ModelMessage::content)
                    .orElse("");
            String amount = extractSalesAmount(toolResult);
            return Flux.just(new ModelChunk("查询结果：上个月销售额合计 " + amount + " 元", 12, 8, null));
        }

        private static String extractSalesAmount(String json) {
            int key = json.indexOf("\"salesAmount\":");
            if (key < 0) {
                return "missing";
            }
            int start = key + "\"salesAmount\":".length();
            int end = start;
            while (end < json.length() && (Character.isDigit(json.charAt(end)) || json.charAt(end) == '.')) {
                end++;
            }
            return json.substring(start, end);
        }
    }

    @TestConfiguration
    static class ScriptedModelConfig {
        @Bean
        @Primary
        ChatModelClient scriptedToolModelClient() {
            return new ScriptedToolModelClient();
        }
    }

    @Autowired
    private ChatService chatService;
    @Autowired
    private ConversationService conversationService;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private ChatModelClient chatModelClient;

    @AfterEach
    void clearContextAndSeed() {
        TestSecurity.clear();
        jdbcTemplate.update("DELETE FROM biz_sales_daily WHERE merchant_id = 999");
    }

    @Test
    void toolCallExecutesRealAggregateAndEmitsToolCallEvent() {
        // merchant 999 的干扰数据：日期在查询窗口内，若租户过滤失效会混入结果
        jdbcTemplate.update("INSERT INTO biz_sales_daily "
                + "(merchant_id, store_id, product_id, sales_date, sales_quantity, sales_amount, cost_amount, order_count) "
                + "VALUES (999, 1, 1, CURRENT_DATE, 1, 99999, 1, 1)");
        TestSecurity.setCurrentUser(1L, "admin", 1L, "biz_analytics", "ai_conversation");
        Conversation conversation = conversationService.createConversation(new CreateConversationRequest(null));

        List<ServerSentEvent<Object>> events = chatService.stream(conversation.getId(),
                        new StreamMessageRequest("上个月销售额", false, null))
                .collectList()
                .block(Duration.ofSeconds(15));

        assertThat(events).isNotNull();
        List<String> sequence = events.stream().map(ServerSentEvent::event).collect(Collectors.toList());
        // 事件序列：meta → meta(模型+引用) → tool_call(start) → tool_call(done) → delta → done（首轮无正文）
        assertThat(sequence).containsExactly("meta", "meta", "tool_call", "tool_call", "delta", "done");

        ChatEventPayloads.ToolCall start = (ChatEventPayloads.ToolCall) ((Envelope) events.get(2).data()).data();
        assertThat(start.type()).isEqualTo("tool_call");
        assertThat(start.name()).isEqualTo("get_sales_summary");
        assertThat(start.status()).isEqualTo("start");
        assertThat(start.error()).isNull();
        ChatEventPayloads.ToolCall doneCall = (ChatEventPayloads.ToolCall) ((Envelope) events.get(3).data()).data();
        assertThat(doneCall.name()).isEqualTo("get_sales_summary");
        assertThat(doneCall.status()).isEqualTo("done");
        assertThat(doneCall.error()).isNull();

        String answer = events.stream()
                .filter(event -> "delta".equals(event.event()))
                .map(event -> ((ChatEventPayloads.Delta) ((Envelope) event.data()).data()).content())
                .collect(Collectors.joining());
        // 真实聚合数（H2 种子数据 200+120+100=420），且 merchant 999 的干扰行被租户过滤
        assertThat(answer).contains("420").doesNotContain("99999");

        // 工具定义已下发给模型；次轮上下文包含真实工具结果
        ScriptedToolModelClient stub = (ScriptedToolModelClient) chatModelClient;
        assertThat(stub.lastTools.get()).isNotEmpty();
        List<ModelMessage> roundTwo = stub.lastMessages.get();
        assertThat(roundTwo).anyMatch(message -> message.role() == MessageRole.TOOL
                && message.content().contains("420"));
    }
}
