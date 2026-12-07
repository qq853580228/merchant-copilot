package com.merchantcopilot.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record LoginRequest(
        @NotBlank(message = "用户名不能为空") String username,
        @NotBlank(message = "密码不能为空") String password,
        @NotBlank(message = "验证码 ID 不能为空") String captchaId,
        @NotBlank(message = "验证码不能为空")
        @Pattern(regexp = "[A-Za-z0-9]{4}", message = "验证码为 4 位字母或数字") String captchaCode
) {
}
