package com.merchantcopilot.dto;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** tool_call 载荷逐字对齐 PRODUCT_PLAN §1.4 冻结契约 */
class ChatEventPayloadsTest {

    private final ObjectMapper mapper = JsonMapper.builder().findAndAddModules().build();

    @Test
    void toolCallStartSerializesToContractJson() throws Exception {
        ChatEventPayloads.ToolCall payload = ChatEventPayloads.ToolCall.of("get_sales_summary", "start", null);
        assertThat(mapper.writeValueAsString(payload))
                .isEqualTo("{\"type\":\"tool_call\",\"name\":\"get_sales_summary\","
                        + "\"status\":\"start\",\"error\":null}");
    }

    @Test
    void toolCallDoneSerializesToContractJson() throws Exception {
        ChatEventPayloads.ToolCall payload = ChatEventPayloads.ToolCall.of("get_sales_summary", "done", null);
        assertThat(mapper.writeValueAsString(payload))
                .isEqualTo("{\"type\":\"tool_call\",\"name\":\"get_sales_summary\","
                        + "\"status\":\"done\",\"error\":null}");
    }

    @Test
    void toolCallCarriesErrorStringWhenProvided() {
        ChatEventPayloads.ToolCall payload = ChatEventPayloads.ToolCall.of("get_sales_summary", "done", "query failed");
        assertThat(payload.type()).isEqualTo("tool_call");
        assertThat(payload.status()).isEqualTo("done");
        assertThat(payload.error()).isEqualTo("query failed");
    }
}
