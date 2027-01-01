package com.merchantcopilot.controller;

import com.merchantcopilot.dto.ConversationPageResponse;
import com.merchantcopilot.dto.ConversationResponse;
import com.merchantcopilot.dto.CreateConversationRequest;
import com.merchantcopilot.dto.DeleteMessagesRequest;
import com.merchantcopilot.dto.MessagePageResponse;
import com.merchantcopilot.dto.MessageResponse;
import com.merchantcopilot.dto.ShareLinkResponse;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.dto.UpdateConversationRequest;
import com.merchantcopilot.service.ChatService;
import com.merchantcopilot.service.ConversationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;

import java.util.List;

@RestController
@PreAuthorize("hasAuthority('ai_conversation')")
@RequestMapping("/api/conversations")
public class ConversationController {

    private final ConversationService conversationService;
    private final ChatService chatService;

    public ConversationController(ConversationService conversationService, ChatService chatService) {
        this.conversationService = conversationService;
        this.chatService = chatService;
    }

    @GetMapping
    public ConversationPageResponse listConversations(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        ConversationService.ConversationPage result = conversationService.listConversations(page, size);
        return new ConversationPageResponse(
                result.items().stream().map(ConversationResponse::from).toList(),
                result.page(), result.size(), result.total(), result.hasMore());
    }

    @PostMapping
    public ConversationResponse createConversation(@Valid @RequestBody CreateConversationRequest request) {
        return ConversationResponse.from(conversationService.createConversation(request));
    }

    @PatchMapping("/{id}")
    public ConversationResponse updateConversation(@PathVariable String id,
            @Valid @RequestBody UpdateConversationRequest request) {
        return ConversationResponse.from(conversationService.updateConversation(id, request));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteConversation(@PathVariable String id) {
        conversationService.deleteConversation(id);
    }

    /** 生成或复用公开分享链接的令牌 */
    @PostMapping("/{id}/share")
    public ShareLinkResponse shareConversation(@PathVariable String id) {
        return new ShareLinkResponse(conversationService.createShareToken(id));
    }

    /** 关闭分享，原链接立即失效 */
    @DeleteMapping("/{id}/share")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void disableShare(@PathVariable String id) {
        conversationService.disableShare(id);
    }

    @GetMapping("/{id}/messages")
    public List<MessageResponse> listMessages(@PathVariable String id) {
        return conversationService.listMessages(id).stream().map(MessageResponse::from).toList();
    }

    /** 批量删除会话内指定消息（按消息 id） */
    @DeleteMapping("/{id}/messages")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteMessages(@PathVariable String id,
            @Valid @RequestBody DeleteMessagesRequest request) {
        conversationService.deleteMessages(id, request.messageIds());
    }

    /** 游标分页：before 传上一页返回的 nextCursor，首次不传；默认每页 10 条 */
    @GetMapping("/{id}/messages/page")
    public MessagePageResponse listMessagePage(@PathVariable String id,
            @RequestParam(required = false) String before,
            @RequestParam(defaultValue = "10") int limit) {
        return conversationService.listMessagePage(id, before, limit);
    }

    @PostMapping(path = "/{id}/messages/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<ServerSentEvent<Object>> streamMessage(@PathVariable String id,
            @Valid @RequestBody StreamMessageRequest request) {
        return chatService.stream(id, request);
    }

    /** 用户主动停止生成：取消后台生成订阅，已生成内容保存为 stopped；generationId 精确定位某一轮生成 */
    @PostMapping("/{id}/messages/{messageId}/stop")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void stopMessage(@PathVariable String id, @PathVariable String messageId,
            @RequestParam(required = false) String generationId) {
        chatService.requestStop(messageId, generationId);
    }
}
