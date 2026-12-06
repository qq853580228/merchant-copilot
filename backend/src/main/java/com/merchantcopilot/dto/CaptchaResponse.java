package com.merchantcopilot.dto;

public record CaptchaResponse(
        String captchaId,
        String image
) {
}
