package com.merchantcopilot.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record StreamMessageRequest(
        @NotBlank(message = "content 不能为空")
        @Size(min = 1, max = 4000, message = "content 长度必须为 1 到 4000 个字符") String content,
        Boolean regenerate) {

    public StreamMessageRequest {
        if (regenerate == null) {
            regenerate = false;
        }
    }
}
