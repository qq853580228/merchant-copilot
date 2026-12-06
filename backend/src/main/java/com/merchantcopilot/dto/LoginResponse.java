package com.merchantcopilot.dto;

public record LoginResponse(
        String accessToken,
        String refreshToken,
        UserInfo user
) {
}
