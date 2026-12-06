package com.merchantcopilot.ai;

import reactor.core.publisher.Flux;

import java.util.List;

public interface ChatModelClient {

    String modelName();

    Flux<ModelChunk> stream(List<ModelMessage> messages);
}
