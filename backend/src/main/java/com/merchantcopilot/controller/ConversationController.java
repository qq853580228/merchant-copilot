package com.merchantcopilot.controller;

import com.merchantcopilot.dto.ConversationResponse;
import com.merchantcopilot.dto.CreateConversationRequest;
import com.merchantcopilot.dto.MessageResponse;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.service.ChatService;
import com.merchantcopilot.service.ConversationService;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.http.HttpStatus;
import reactor.core.publisher.Flux;

import java.util.List;

@RestController
@RequestMapping("/api/conversations")
public class ConversationController {

    private final ConversationService conversationService;
    private final ChatService chatService;

    public ConversationController(ConversationService conversationService, ChatService chatService) {
        this.conversationService = conversationService;
        this.chatService = chatService;
    }

    @GetMapping
    public List<ConversationResponse> listConversations() {
        return conversationService.listConversations().stream().map(ConversationResponse::from).toList();
    }

    @PostMapping
    public ConversationResponse createConversation(@Valid @RequestBody CreateConversationRequest request) {
        return ConversationResponse.from(conversationService.createConversation(request));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteConversation(@PathVariable String id) {
        conversationService.deleteConversation(id);
    }

    @GetMapping("/{id}/messages")
    public List<MessageResponse> listMessages(@PathVariable String id) {
        return conversationService.listMessages(id).stream().map(MessageResponse::from).toList();
    }

    @PostMapping(path = "/{id}/messages/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<ServerSentEvent<Object>> streamMessage(@PathVariable String id,
            @Valid @RequestBody StreamMessageRequest request) {
        return chatService.stream(id, request);
    }
}
