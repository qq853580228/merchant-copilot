package com.merchantcopilot.rag.dto;

/** 向量检索命中结果：原文片段 + 来源文档，用于答案溯源 */
public record RagSearchResult(
        String content,
        Long documentId,
        String sourcePath,
        int chunkIndex,
        double score) {
}