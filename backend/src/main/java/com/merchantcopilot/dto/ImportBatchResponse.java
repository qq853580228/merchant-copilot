package com.merchantcopilot.dto;

import java.time.Instant;

/** 导入历史条目 */
public record ImportBatchResponse(Long id, String filename, int inserted, int errorCount, Instant createdAt) {
}
