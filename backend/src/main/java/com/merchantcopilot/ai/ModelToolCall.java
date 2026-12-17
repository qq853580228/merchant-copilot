package com.merchantcopilot.ai;

/**
 * 模型发起的工具调用请求（PRODUCT_PLAN 1.4）：
 * arguments 为模型生成的 JSON 字符串，执行前不解析，由工具回调按 schema 校验。
 */
public record ModelToolCall(String id, String name, String arguments) {
}
