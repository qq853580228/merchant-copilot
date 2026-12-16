package com.merchantcopilot.rag.dto;

import java.util.Map;

/** Qdrant 检索原始命中 */
public record VectorHit(String pointId, double score, Map<String, Object> payload) {
}