package com.merchantcopilot.aitone.service.contract;

/** AI 话术降噪契约：只移除客套套话，不篡改业务数字/RAG 来源/工具数据 */
public interface ToneFilter {

    String filterChunk(String chunk);
}