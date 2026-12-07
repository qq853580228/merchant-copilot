package com.merchantcopilot.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.merchantcopilot.ai.ModelImage;
import com.merchantcopilot.ai.ModelMessage;
import com.merchantcopilot.dto.CreateConversationRequest;
import com.merchantcopilot.dto.MessageAttachment;
import com.merchantcopilot.dto.MessagePageResponse;
import com.merchantcopilot.dto.MessageResponse;
import com.merchantcopilot.dto.SharedConversationResponse;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.dto.UpdateConversationRequest;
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
    private static final int MAX_ATTACHMENT_TEXT_CHARS = 20_000;
    private static final ObjectMapper MAPPER = JsonMapper.builder().findAndAddModules().build();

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
    public ConversationPage listConversations(int page, int size) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 50);
        List<Conversation> rows = conversationMapper.findPageByOwner(owner(), safeSize + 1, safePage * safeSize);
        boolean hasMore = rows.size() > safeSize;
        List<Conversation> items = hasMore ? List.copyOf(rows.subList(0, safeSize)) : rows;
        return new ConversationPage(items, safePage, safeSize, conversationMapper.countByOwner(owner()), hasMore);
    }

    @Transactional
    public Conversation updateConversation(String id, UpdateConversationRequest request) {
        getOwnedConversation(id);
        if (request == null || (request.title() == null && request.pinned() == null)) {
            throw new ChatRequestException("没有需要更新的字段");
        }
        if (request.title() != null) {
            String title = request.title().trim();
            if (title.isEmpty()) {
                throw new ChatRequestException("会话标题不能为空");
            }
            conversationMapper.rename(id, owner(), title);
        }
        if (request.pinned() != null) {
            conversationMapper.updatePinned(id, owner(), request.pinned());
        }
        return getOwnedConversation(id);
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

    /** 批量删除会话内指定消息：先校验归属，再按 id 删除，返回实际删除条数 */
    @Transactional
    public int deleteMessages(String conversationId, List<String> ids) {
        getOwnedConversation(conversationId);
        if (ids == null || ids.isEmpty()) {
            return 0;
        }
        return messageMapper.deleteByIds(conversationId, ids);
    }

    /** 游标分页：首次取最新一页，之后用 nextCursor（最旧消息 id）向上翻页 */
    @Transactional(readOnly = true)
    public MessagePageResponse listMessagePage(String conversationId, String beforeId, int limit) {
        getOwnedConversation(conversationId);
        int safeLimit = Math.min(Math.max(limit, 1), 100);
        List<Message> rows;
        if (beforeId == null || beforeId.isBlank()) {
            rows = messageMapper.findLatestPage(conversationId, safeLimit + 1);
        } else {
            Message cursor = messageMapper.findById(beforeId);
            if (cursor == null || !conversationId.equals(cursor.getConversationId())) {
                throw new ChatRequestException("无效的消息分页游标");
            }
            rows = messageMapper.findPageBefore(conversationId, cursor.getCreatedAt(), cursor.getId(),
                    safeLimit + 1);
        }
        boolean hasMore = rows.size() > safeLimit;
        List<Message> page = hasMore ? rows.subList(0, safeLimit) : rows;
        String nextCursor = hasMore ? page.get(page.size() - 1).getId() : null;
        List<Message> ascending = new ArrayList<>(page);
        Collections.reverse(ascending);
        return new MessagePageResponse(ascending.stream().map(MessageResponse::from).toList(), hasMore, nextCursor);
    }

    /** 生成或复用会话的公开分享令牌 */
    @Transactional
    public String createShareToken(String conversationId) {
        getOwnedConversation(conversationId);
        String existing = conversationMapper.findShareToken(conversationId, owner());
        if (existing != null && !existing.isBlank()) {
            return existing;
        }
        String token = UUID.randomUUID().toString().replace("-", "");
        conversationMapper.updateShareToken(conversationId, owner(), token);
        return token;
    }

    /** 关闭会话分享：清空令牌后原链接立即失效 */
    @Transactional
    public void disableShare(String conversationId) {
        getOwnedConversation(conversationId);
        conversationMapper.clearShareToken(conversationId, owner());
    }

    /** 公开只读视图：返回标题与有内容的消息，不校验登录态 */
    @Transactional(readOnly = true)
    public SharedConversationResponse getSharedConversation(String token) {
        Conversation conversation = conversationMapper.findByShareToken(token);
        if (conversation == null) {
            throw new ConversationNotFoundException(token);
        }
        List<MessageResponse> messages = messageMapper.findByConversationId(conversation.getId()).stream()
                .filter(message -> !message.isDeleted())
                .filter(message -> message.getContent() != null && !message.getContent().isBlank())
                .map(MessageResponse::from)
                .toList();
        return new SharedConversationResponse(conversation.getTitle(), conversation.getCreatedAt(), messages);
    }

    @Transactional
    public PreparedChat prepareChat(String conversationId, StreamMessageRequest request, String modelName,
            String owner) {
        return prepareChat(conversationId, request, modelName, owner, List.of());
    }

    @Transactional
    public PreparedChat prepareChat(String conversationId, StreamMessageRequest request, String modelName,
            String owner, List<ResolvedAttachment> attachments) {
        Conversation conversation = getOwnedConversation(conversationId, owner);
        List<ModelMessage> context;
        String userMessageId;

        if (request.regenerate()) {
            Message target = findRegenerateTarget(conversationId, request.messageId());
            Message latestUser = target == null
                    ? messageMapper.findLatestUser(conversationId)
                    : messageMapper.findLatestUserAtOrBefore(conversationId, target.getCreatedAt());
            if (latestUser == null) {
                throw new ChatRequestException("当前会话没有可重新生成的用户消息");
            }
            userMessageId = latestUser.getId();
            if (target == null) {
                messageMapper.deleteAssistantTail(conversationId, latestUser.getCreatedAt());
            } else {
                // 保留对应的用户提问，删除该轮助手回复及其后的所有轮次
                messageMapper.deleteAfter(conversationId, latestUser.getCreatedAt(), latestUser.getId());
            }
            context = buildContext(conversationId);
        } else {
            int existingMessageCount = messageMapper.countByConversationId(conversationId);
            String content = request.content().trim();
            Message userMessage = new Message(UUID.randomUUID().toString(), conversationId, MessageRole.USER,
                    content, MessageStatus.DONE, null, Instant.now(), null, null);
            userMessage.setAttachments(serializeAttachments(attachments));
            messageMapper.insert(userMessage);
            userMessageId = userMessage.getId();
            if (existingMessageCount == 0 && DEFAULT_TITLE.equals(conversation.getTitle())) {
                conversationMapper.updateTitle(conversationId, owner, generateTitle(content), Instant.now());
            }
            context = withAttachments(buildContext(conversationId), attachments);
        }

        Message assistantMessage = new Message(UUID.randomUUID().toString(), conversationId, MessageRole.ASSISTANT,
                "", MessageStatus.STREAMING, modelName, Instant.now(), null, null);
        messageMapper.insert(assistantMessage);
        conversationMapper.touch(conversationId, owner, Instant.now());
        return new PreparedChat(assistantMessage.getId(), userMessageId, context);
    }

    @Transactional
    public void completeMessage(String messageId, String conversationId, String content, MessageStatus status,
            String model, Long durationMs, Long ttftMs, Long reasoningMs, String owner) {
        int updated = messageMapper.completeStreaming(messageId, content, status, model, durationMs, ttftMs,
                reasoningMs);
        if (updated > 0) {
            conversationMapper.touch(conversationId, owner, Instant.now());
        }
    }

    private Conversation getOwnedConversation(String id) {
        return getOwnedConversation(id, owner());
    }

    /** 指定 messageId 时校验消息归属；为空表示沿用旧版“重新生成最后一条” */
    private Message findRegenerateTarget(String conversationId, String messageId) {
        if (messageId == null || messageId.isBlank()) {
            return null;
        }
        Message target = messageMapper.findById(messageId);
        if (target == null || !conversationId.equals(target.getConversationId())) {
            throw new ChatRequestException("找不到要重新生成的消息");
        }
        return target;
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

    private static String serializeAttachments(List<ResolvedAttachment> attachments) {
        if (attachments.isEmpty()) {
            return null;
        }
        List<MessageAttachment> metadata = attachments.stream().map(ResolvedAttachment::metadata).toList();
        try {
            return MAPPER.writeValueAsString(metadata);
        } catch (Exception exception) {
            throw new IllegalStateException("附件元数据序列化失败", exception);
        }
    }

    /**
     * 仅把附件内容挂到当前用户消息上：图片以 Media 发送，文档文本拼接到正文；
     * 历史消息只发送文本，避免上下文体积不可控。
     */
    private static List<ModelMessage> withAttachments(List<ModelMessage> context,
            List<ResolvedAttachment> attachments) {
        if (attachments.isEmpty()) {
            return context;
        }
        List<ModelImage> images = new ArrayList<>();
        for (ResolvedAttachment attachment : attachments) {
            if (attachment.isImage()) {
                images.add(new ModelImage(attachment.data(), attachment.metadata().contentType()));
            }
        }
        String documentContext = buildDocumentContext(attachments);
        List<ModelMessage> updated = new ArrayList<>(context);
        for (int index = updated.size() - 1; index >= 0; index--) {
            ModelMessage message = updated.get(index);
            if (message.role() == MessageRole.USER) {
                String content = documentContext.isEmpty()
                        ? message.content()
                        : message.content() + "\n\n" + documentContext;
                updated.set(index, new ModelMessage(message.role(), content, images));
                break;
            }
        }
        return List.copyOf(updated);
    }

    private static String buildDocumentContext(List<ResolvedAttachment> attachments) {
        StringBuilder builder = new StringBuilder();
        int remaining = MAX_ATTACHMENT_TEXT_CHARS;
        for (ResolvedAttachment attachment : attachments) {
            if (!attachment.isDocument() || attachment.text() == null || attachment.text().isBlank()) {
                continue;
            }
            String text = attachment.text();
            String clipped;
            if (remaining <= 0) {
                clipped = "（内容过长，已省略）";
            } else {
                int codePoints = text.codePointCount(0, text.length());
                if (codePoints > remaining) {
                    int end = text.offsetByCodePoints(0, remaining);
                    clipped = text.substring(0, end) + "\n[内容过长，已截断]";
                } else {
                    clipped = text;
                }
                remaining -= Math.min(codePoints, remaining);
            }
            builder.append("【附件：").append(attachment.metadata().name()).append("】\n")
                    .append(clipped).append("\n\n");
        }
        if (builder.isEmpty()) {
            return "";
        }
        return "--- 用户上传的文件内容开始 ---\n" + builder.toString().strip()
                + "\n--- 用户上传的文件内容结束 ---";
    }

    private static String generateTitle(String content) {
        String normalized = content.replaceAll("\\s+", " ").trim();
        if (normalized.codePointCount(0, normalized.length()) <= GENERATED_TITLE_CODE_POINTS) {
            return normalized;
        }
        return normalized.substring(0, normalized.offsetByCodePoints(0, GENERATED_TITLE_CODE_POINTS)) + "…";
    }

    public record ConversationPage(List<Conversation> items, int page, int size, long total, boolean hasMore) {
    }
}
