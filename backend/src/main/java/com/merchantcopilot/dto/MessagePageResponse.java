package com.merchantcopilot.dto;

import java.util.List;

/** 消息游标分页：items 按时间正序（旧→新），nextCursor 为下一页的 before 游标 */
public record MessagePageResponse(List<MessageResponse> items, boolean hasMore, String nextCursor) {
}
