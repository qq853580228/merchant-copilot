package com.merchantcopilot.dto;

import java.util.List;

/** 导入历史分页（结构对齐 ConversationPageResponse） */
public record ImportBatchPageResponse(List<ImportBatchResponse> items, int page, int size, long total,
        boolean hasMore) {
}
