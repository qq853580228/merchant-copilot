package com.merchantcopilot.ai;

import org.springframework.ai.tool.ToolCallback;
import reactor.core.publisher.Flux;

import java.util.List;

public interface ChatModelClient {

    String modelName();

    /** 演示模式固定单模型，真实客户端支持按请求切换 */
    default boolean supportsModelSelection() {
        return true;
    }

    Flux<ModelChunk> stream(List<ModelMessage> messages, String model);

    /** 深度思考开关：默认忽略，支持推理的客户端可覆写 */
    default Flux<ModelChunk> stream(List<ModelMessage> messages, String model, boolean thinking) {
        return stream(messages, model);
    }

    /**
     * 携带工具定义的流式请求（PRODUCT_PLAN 1.4）。
     * 默认实现忽略 tools——演示模型直接返回固定答案，不发起 tool_calls，保证零配置演示不破。
     */
    default Flux<ModelChunk> stream(List<ModelMessage> messages, String model, boolean thinking,
            List<ToolCallback> tools) {
        return stream(messages, model, thinking);
    }
}
