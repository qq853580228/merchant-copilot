package com.merchantcopilot.dto;

import java.util.List;

public record UserInfo(
        Long id,
        String username,
        String nickname,
        String avatar,
        List<String> roles,
        List<String> permissions
) {
}
