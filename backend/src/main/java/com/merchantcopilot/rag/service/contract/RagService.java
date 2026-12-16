package com.merchantcopilot.rag.service.contract;

import com.merchantcopilot.rag.dto.RagSearchResult;

import java.util.List;

/** RAG 知识库闭环契约：切片入库 → 向量检索 → 带溯源的上下文 */
public interface RagService {

    /** 文档文本切片、embedding、Qdrant 入库，元数据落 MySQL */
    Long indexDocument(String sourcePath, String content);

    /** 向量相似度检索，返回来源文档与原文片段 */
    List<RagSearchResult> search(String query);

    /** 拼接带引用标记的上下文，供模型生成时溯源 */
    String buildContextWithCitations(String query);
}