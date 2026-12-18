package com.merchantcopilot.dto;

/** 错误信封（PRODUCT_PLAN §1.9）：{code, data:null, message}；status/path 供前端分支与排障 */
public record ApiErrorResponse(int code, Object data, String message, int status, String path) {
}
