package com.merchantcopilot.rag.service.contract;

import com.merchantcopilot.rag.dto.RagDocumentInfo;
import com.merchantcopilot.rag.dto.RagSearchResult;

import java.util.List;
import java.util.Map;

/** RAG 知识库闭环契约：切片入库 → 向量检索 → 带溯源的上下文 */
public interface RagService {

    /** 文档文本切片、embedding、Qdrant 入库，元数据落 MySQL */
    Long indexDocument(Long merchantId, String sourcePath, String content);

    /** 未删除文档列表，按 id 倒序 */
    List<RagDocumentInfo> listDocuments(Long merchantId);

    /** 文档原文预览：按 chunk_index 拼接去重；文档不存在或已删返回 null */
    Map<String, String> getDocumentContent(Long merchantId, Long documentId);

    /** 软删文档及其分块，并删除 Qdrant 向量点；跨租户为 no-op，id 不存在时静默成功 */
    void deleteDocument(Long merchantId, Long documentId);

    /** 向量相似度检索，返回来源文档与原文片段 */
    List<RagSearchResult> search(Long merchantId, String query);

    /** 拼接带引用标记的上下文，供模型生成时溯源；租户显式传入，避免异步线程丢失登录上下文 */
    String buildContextWithCitations(Long merchantId, String query);
}
