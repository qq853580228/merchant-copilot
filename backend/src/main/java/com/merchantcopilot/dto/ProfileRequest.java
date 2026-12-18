package com.merchantcopilot.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ProfileRequest(
        @NotBlank(message = "显示名不能为空") String displayName,
        @Size(max = 65535, message = "头像数据过长") String avatar) {
}
