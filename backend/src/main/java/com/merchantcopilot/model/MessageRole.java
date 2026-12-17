package com.merchantcopilot.model;

public enum MessageRole {
    USER("user"),
    ASSISTANT("assistant"),
    /* 工具结果消息：仅存在于模型上下文（ChatService 工具调用轮次），不落库、不下发前端 */
    TOOL("tool");

    private final String value;

    MessageRole(String value) {
        this.value = value;
    }

    public String getValue() {
        return value;
    }
}
