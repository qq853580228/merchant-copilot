package com.merchantcopilot.dto;

/** 统一响应信封（PRODUCT_PLAN §1.9）：HTTP JSON 响应与 SSE 事件 data 共用 */
public record Envelope(int code, Object data, String message) {
}
