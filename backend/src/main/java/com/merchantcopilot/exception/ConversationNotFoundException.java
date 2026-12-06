package com.merchantcopilot.exception;

public class ConversationNotFoundException extends RuntimeException {

    public ConversationNotFoundException(String id) {
        super("会话不存在: " + id);
    }
}
