package com.merchantcopilot.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

public record StreamMessageRequest(
        @NotBlank(message = "content 不能为空")
        @Size(min = 1, max = 4000, message = "content 长度必须为 1 到 4000 个字符") String content,
        Boolean regenerate,
        String model,
        @Size(max = 4, message = "一次最多上传 4 张图片") List<String> attachmentIds,
        Boolean thinking,
        /* 重新生成时可指定目标助手消息，用于定位对应轮次；为空则重生成最后一条 */
        String messageId) {

    public StreamMessageRequest {
        if (regenerate == null) {
            regenerate = false;
        }
        attachmentIds = attachmentIds == null ? List.of() : List.copyOf(attachmentIds);
        thinking = thinking != null && thinking;
    }

    public StreamMessageRequest(String content, Boolean regenerate, String model) {
        this(content, regenerate, model, List.of(), false, null);
    }

    public StreamMessageRequest(String content, Boolean regenerate, String model, List<String> attachmentIds) {
        this(content, regenerate, model, attachmentIds, false, null);
    }
}
