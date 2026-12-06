package com.merchantcopilot.service;

import com.merchantcopilot.ai.ModelMessage;
import com.merchantcopilot.dto.CreateConversationRequest;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.exception.ChatRequestException;
import com.merchantcopilot.exception.ConversationNotFoundException;
import com.merchantcopilot.model.Conversation;
import com.merchantcopilot.model.Message;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.model.MessageStatus;
import com.merchantcopilot.persistence.ConversationMapper;
import com.merchantcopilot.persistence.MessageMapper;
import com.merchantcopilot.security.CurrentUserService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

@Service
public class ConversationService {

    private static final String DEFAULT_TITLE = "新对话";
    private static final int GENERATED_TITLE_CODE_POINTS = 24;

    private final ConversationMapper conversationMapper;
    private final MessageMapper messageMapper;
    private final CurrentUserService currentUserService;
    private final int maxContextMessages;
    private final int maxContextCharacters;

    public ConversationService(ConversationMapper conversationMapper, MessageMapper messageMapper,
            CurrentUserService currentUserService,
            @Value("${app.chat.max-context-messages:20}") int maxContextMessages,
            @Value("${app.chat.max-context-characters:12000}") int maxContextCharacters) {
        this.conversationMapper = conversationMapper;
        this.messageMapper = messageMapper;
        this.currentUserService = currentUserService;
        this.maxContextMessages = maxContextMessages;
        this.maxContextCharacters = maxContextCharacters;
    }

    private String owner() {
        return String.valueOf(currentUserService.currentUserId());
    }

    @Transactional(readOnly = true)
    public List<Conversation> listConversations() {
        return conversationMapper.findAllByOwner(owner());
    }

    @Transactional
    public Conversation createConversation(CreateConversationRequest request) {
        String requestedTitle = request == null ? null : request.title();
        String title = requestedTitle == null || requestedTitle.isBlank() ? DEFAULT_TITLE : requestedTitle.trim();
        Instant now = Instant.now();
        Conversation conversation = new Conversation(UUID.randomUUID().toString(), owner(), title, now, now);
        conversationMapper.insert(conversation);
        return conversation;
    }

    @Transactional
    public void deleteConversation(String id) {
        getOwnedConversation(id);
        if (conversationMapper.deleteByIdAndOwner(id, owner()) == 0) {
            throw new ConversationNotFoundException(id);
        }
    }

    @Transactional(readOnly = true)
    public List<Message> listMessages(String conversationId) {
        getOwnedConversation(conversationId);
        return messageMapper.findByConversationId(conversationId);
    }

    @Transactional
    public PreparedChat prepareChat(String conversationId, StreamMessageRequest request, String modelName,
            String owner) {
        Conversation conversation = getOwnedConversation(conversationId, owner);
        List<ModelMessage> context;

        if (request.regenerate()) {
            Message latestUser = messageMapper.findLatestUser(conversationId);
            if (latestUser == null) {
                throw new ChatRequestException("当前会话没有可重新生成的用户消息");
            }
            messageMapper.deleteAssistantTail(conversationId, latestUser.getCreatedAt());
            context = buildContext(conversationId);
        } else {
            int existingMessageCount = messageMapper.countByConversationId(conversationId);
            String content = request.content().trim();
            Message userMessage = new Message(UUID.randomUUID().toString(), conversationId, MessageRole.USER,
                    content, MessageStatus.DONE, null, Instant.now(), null, null);
            messageMapper.insert(userMessage);
            if (existingMessageCount == 0 && DEFAULT_TITLE.equals(conversation.getTitle())) {
                conversationMapper.updateTitle(conversationId, owner, generateTitle(content), Instant.now());
            }
            context = buildContext(conversationId);
        }

        Message assistantMessage = new Message(UUID.randomUUID().toString(), conversationId, MessageRole.ASSISTANT,
                "", MessageStatus.STREAMING, modelName, Instant.now(), null, null);
        messageMapper.insert(assistantMessage);
        conversationMapper.touch(conversationId, owner, Instant.now());
        return new PreparedChat(assistantMessage.getId(), context);
    }

    @Transactional
    public void completeMessage(String messageId, String conversationId, String content, MessageStatus status,
            String model, Long durationMs, Long ttftMs, String owner) {
        int updated = messageMapper.completeStreaming(messageId, content, status, model, durationMs, ttftMs);
        if (updated > 0) {
            conversationMapper.touch(conversationId, owner, Instant.now());
        }
    }

    private Conversation getOwnedConversation(String id) {
        return getOwnedConversation(id, owner());
    }

    private Conversation getOwnedConversation(String id, String owner) {
        Conversation conversation = conversationMapper.findByIdAndOwner(id, owner);
        if (conversation == null) {
            throw new ConversationNotFoundException(id);
        }
        return conversation;
    }

    private List<ModelMessage> buildContext(String conversationId) {
        List<Message> newestFirst = messageMapper.findRecent(conversationId, maxContextMessages);
        List<ModelMessage> selected = new ArrayList<>();
        int remainingCharacters = maxContextCharacters;
        for (Message message : newestFirst) {
            if (message.getContent() == null || message.getContent().isBlank() || remainingCharacters <= 0) {
                continue;
            }
            String content = message.getContent();
            // 按 code point 截断，避免在 UTF-16 代理对（emoji 等）中间切开产生乱码
            int codePointCount = content.codePointCount(0, content.length());
            if (codePointCount > remainingCharacters) {
                int start = content.offsetByCodePoints(content.length(), -remainingCharacters);
                content = content.substring(start);
                codePointCount = remainingCharacters;
            }
            selected.add(new ModelMessage(message.getRole(), content));
            remainingCharacters -= codePointCount;
        }
        Collections.reverse(selected);
        return List.copyOf(selected);
    }

    private static String generateTitle(String content) {
        String normalized = content.replaceAll("\\s+", " ").trim();
        if (normalized.codePointCount(0, normalized.length()) <= GENERATED_TITLE_CODE_POINTS) {
            return normalized;
        }
        return normalized.substring(0, normalized.offsetByCodePoints(0, GENERATED_TITLE_CODE_POINTS)) + "…";
    }
}
