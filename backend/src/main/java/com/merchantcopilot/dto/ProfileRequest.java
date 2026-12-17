package com.merchantcopilot.dto;

import jakarta.validation.constraints.NotBlank;

public record ProfileRequest(
        @NotBlank(message = "显示名不能为空") String displayName) {
}
