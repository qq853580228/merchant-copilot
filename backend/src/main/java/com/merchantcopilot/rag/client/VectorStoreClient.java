package com.merchantcopilot.rag.client;

import com.merchantcopilot.rag.dto.VectorHit;

import java.util.List;
import java.util.Map;

/** 向量库契约，默认实现走 Qdrant REST API，可替换 */
public interface VectorStoreClient {

    void ensureCollection();

    void upsert(String pointId, float[] vector, Map<String, Object> payload);

    List<VectorHit> search(float[] queryVector, int topK);
}