package com.merchantcopilot.controller;

import com.merchantcopilot.dto.SharedConversationResponse;
import com.merchantcopilot.service.ConversationService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 公开只读的会话分享入口，无需登录 */
@RestController
@RequestMapping("/api/share")
public class ShareController {

    private final ConversationService conversationService;

    public ShareController(ConversationService conversationService) {
        this.conversationService = conversationService;
    }

    @GetMapping("/{token}")
    public SharedConversationResponse getSharedConversation(@PathVariable String token) {
        return conversationService.getSharedConversation(token);
    }
}
