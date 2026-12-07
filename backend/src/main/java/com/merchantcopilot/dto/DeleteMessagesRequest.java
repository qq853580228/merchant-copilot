package com.merchantcopilot.dto;

import jakarta.validation.constraints.NotEmpty;

import java.util.List;

/** 批量删除会话内指定消息的请求体 */
public record DeleteMessagesRequest(@NotEmpty(message = "messageIds 不能为空") List<String> messageIds) {

    public DeleteMessagesRequest {
        messageIds = messageIds == null ? List.of() : List.copyOf(messageIds);
    }
}
