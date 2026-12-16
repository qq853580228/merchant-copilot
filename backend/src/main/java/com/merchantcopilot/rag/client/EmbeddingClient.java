package com.merchantcopilot.rag.client;

/** embedding 生成契约，默认实现走本地 Ollama，可替换 */
public interface EmbeddingClient {

    float[] embed(String text);
}