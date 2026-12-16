package com.merchantcopilot.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotBlank(message = "用户名不能为空")
        @Size(min = 3, max = 20, message = "用户名长度需在 3-20 之间") String username,
        @NotBlank(message = "密码不能为空")
        @Size(min = 6, max = 20, message = "密码长度需在 6-20 之间") String password,
        @Size(max = 20, message = "昵称最多 20 个字符") String nickname,
        @NotBlank(message = "验证码 ID 不能为空") String captchaId,
        @NotBlank(message = "验证码不能为空")
        @Pattern(regexp = "[A-Za-z0-9]{4}", message = "验证码为 4 位字母或数字") String captchaCode,
        /** 商户名；选填，未填时后端兜底昵称或用户名（PRODUCT_PLAN 1.1） */
        @Size(max = 50, message = "商户名最多 50 个字符") String merchantName
) {
}
