package com.merchantcopilot.rag.dto;

import java.time.LocalDateTime;

/** 已入库文档列表项：来源路径 + 入库时间 */
public record RagDocumentInfo(Long documentId, String sourcePath, LocalDateTime createTime) {
}
