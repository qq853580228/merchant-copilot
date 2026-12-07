package com.merchantcopilot.ai;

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
}
