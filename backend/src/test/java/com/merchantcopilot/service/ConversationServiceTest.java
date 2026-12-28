package com.merchantcopilot.service;

import com.merchantcopilot.dto.MessageAttachment;
import com.merchantcopilot.dto.MessageResponse;
import com.merchantcopilot.dto.SharedConversationResponse;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.exception.ConversationNotFoundException;
import com.merchantcopilot.model.Conversation;
import com.merchantcopilot.model.Message;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.model.MessageStatus;
import com.merchantcopilot.persistence.ConversationMapper;
import com.merchantcopilot.persistence.MessageMapper;
import com.merchantcopilot.security.CurrentUserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ConversationServiceTest {

    private static final String OWNER = "1";
    private static final String CONVERSATION_ID = "conversation-1";

    @Mock
    private ConversationMapper conversationMapper;
    @Mock
    private MessageMapper messageMapper;
    @Mock
    private CurrentUserService currentUserService;

    private ConversationService conversationService;

    @BeforeEach
    void setUp() {
        conversationService = new ConversationService(conversationMapper, messageMapper, currentUserService, 20, 12000);
    }

    @Test
    void normalRequestInsertsUserBeforeAssistantAndGeneratesTitle() {
        givenConversation(DEFAULT_CONVERSATION());
        when(messageMapper.countByConversationId(CONVERSATION_ID)).thenReturn(0);
        List<Message> insertedMessages = new ArrayList<>();
        when(messageMapper.insert(any(Message.class))).thenAnswer(invocation -> {
            insertedMessages.add(invocation.getArgument(0));
            return 1;
        });
        when(messageMapper.findRecent(eq(CONVERSATION_ID), eq(20)))
                .thenAnswer(invocation -> List.of(insertedMessages.get(0)));

        PreparedChat prepared = conversationService.prepareChat(CONVERSATION_ID,
                new StreamMessageRequest("  分析本店利润  ", false, null), "demo-merchant-copilot", OWNER);

        assertThat(insertedMessages).hasSize(2);
        Message user = insertedMessages.get(0);
        Message assistant = insertedMessages.get(1);
        assertThat(user.getRole()).isEqualTo(MessageRole.USER);
        assertThat(user.getContent()).isEqualTo("分析本店利润");
        assertThat(user.getStatus()).isEqualTo(MessageStatus.DONE);
        assertThat(assistant.getRole()).isEqualTo(MessageRole.ASSISTANT);
        assertThat(assistant.getStatus()).isEqualTo(MessageStatus.STREAMING);
        assertThat(assistant.getId()).isEqualTo(prepared.assistantMessageId());
        assertThat(prepared.messages()).singleElement().satisfies(message -> {
            assertThat(message.role()).isEqualTo(MessageRole.USER);
            assertThat(message.content()).isEqualTo("分析本店利润");
        });
        verify(conversationMapper).updateTitle(eq(CONVERSATION_ID), eq(OWNER), eq("分析本店利润"),
                any(Instant.class));
    }

    @Test
    void fileOnlyRequestAppendsEmptyUserTurnWithAttachmentContext() {
        givenConversation(DEFAULT_CONVERSATION());
        when(messageMapper.countByConversationId(CONVERSATION_ID)).thenReturn(0);
        List<Message> insertedMessages = new ArrayList<>();
        when(messageMapper.insert(any(Message.class))).thenAnswer(invocation -> {
            insertedMessages.add(invocation.getArgument(0));
            return 1;
        });
        // 空正文会被上下文过滤跳过：历史里没有可用文本
        when(messageMapper.findRecent(eq(CONVERSATION_ID), eq(20))).thenReturn(List.of());

        ResolvedAttachment document = new ResolvedAttachment(
                new MessageAttachment("a1", "/api/uploads/a1", "报表.xlsx",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 10,
                        MessageAttachment.KIND_DOCUMENT),
                new byte[0], "成交额 12480");

        PreparedChat prepared = conversationService.prepareChat(CONVERSATION_ID,
                new StreamMessageRequest("", false, null, List.of("a1")), "demo-merchant-copilot", OWNER,
                List.of(document));

        // 仅附件消息没有正文：用户消息保持空串，标题不被空内容覆盖
        verify(conversationMapper, never()).updateTitle(anyString(), anyString(), anyString(), any(Instant.class));
        Message user = insertedMessages.get(0);
        assertThat(user.getRole()).isEqualTo(MessageRole.USER);
        assertThat(user.getContent()).isEmpty();
        // 模型上下文补一个用户轮次，附件文本拼在该轮上
        assertThat(prepared.messages()).singleElement().satisfies(message -> {
            assertThat(message.role()).isEqualTo(MessageRole.USER);
            assertThat(message.content()).contains("成交额 12480");
        });
    }

    @Test
    void regenerateReusesLatestUserAndDeletesAssistantTail() {
        givenConversation(DEFAULT_CONVERSATION());
        Message latestUser = new Message("user-1", CONVERSATION_ID, MessageRole.USER, "最近的问题",
                MessageStatus.DONE, null, Instant.parse("2026-01-01T00:00:00Z"), null, null);
        when(messageMapper.findLatestUser(CONVERSATION_ID)).thenReturn(latestUser);
        when(messageMapper.findRecentUpTo(CONVERSATION_ID, latestUser.getCreatedAt(), 20))
                .thenReturn(List.of(latestUser));

        PreparedChat prepared = conversationService.prepareChat(CONVERSATION_ID,
                new StreamMessageRequest("重新生成", true, null), "demo-merchant-copilot", OWNER);

        ArgumentCaptor<Message> messageCaptor = ArgumentCaptor.forClass(Message.class);
        verify(messageMapper).insert(messageCaptor.capture());
        assertThat(messageCaptor.getValue().getRole()).isEqualTo(MessageRole.ASSISTANT);
        assertThat(messageCaptor.getValue().getStatus()).isEqualTo(MessageStatus.STREAMING);
        assertThat(prepared.messages()).singleElement().satisfies(message -> {
            assertThat(message.role()).isEqualTo(MessageRole.USER);
            assertThat(message.content()).isEqualTo("最近的问题");
        });
        verify(messageMapper).deleteAssistantTail(CONVERSATION_ID, latestUser.getCreatedAt());
        verify(messageMapper, never()).countByConversationId(anyString());
    }

    @Test
    void regenerateWithMessageIdResetsTargetInPlaceAndKeepsLaterMessages() {
        givenConversation(DEFAULT_CONVERSATION());
        Instant userTime = Instant.parse("2026-01-01T00:00:00Z");
        Instant assistantTime = userTime.plusSeconds(5);
        Message latestUser = new Message("user-1", CONVERSATION_ID, MessageRole.USER, "带文件的问题",
                MessageStatus.DONE, null, userTime, null, null);
        latestUser.setAttachments("[{\"id\":\"a1\",\"url\":\"/api/uploads/a1\",\"name\":\"报表.xlsx\","
                + "\"contentType\":\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\","
                + "\"size\":10,\"kind\":\"document\"}]");
        Message target = new Message("assistant-1", CONVERSATION_ID, MessageRole.ASSISTANT, "旧回答",
                MessageStatus.DONE, "demo-merchant-copilot", assistantTime, 10L, null);
        when(messageMapper.findById("assistant-1")).thenReturn(target);
        when(messageMapper.findLatestUserAtOrBefore(CONVERSATION_ID, assistantTime)).thenReturn(latestUser);
        when(messageMapper.findRecentUpTo(CONVERSATION_ID, userTime, 20)).thenReturn(List.of(latestUser));
        when(messageMapper.resetForRegeneration(eq("assistant-1"), eq("demo-merchant-copilot"), any(Instant.class)))
                .thenReturn(1);

        ResolvedAttachment document = new ResolvedAttachment(
                new MessageAttachment("a1", "/api/uploads/a1", "报表.xlsx",
                        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 10,
                        MessageAttachment.KIND_DOCUMENT),
                new byte[0], "成交额 12480");

        PreparedChat prepared = conversationService.prepareChat(CONVERSATION_ID,
                new StreamMessageRequest("带文件的问题", true, null, List.of("a1"), false, "assistant-1"),
                "demo-merchant-copilot", OWNER, List.of(document));

        // 目标回答原地重置：不新建消息、不动该轮之后的消息
        assertThat(prepared.assistantMessageId()).isEqualTo("assistant-1");
        assertThat(prepared.userMessageId()).isEqualTo("user-1");
        ArgumentCaptor<Instant> regeneratedAtCaptor = ArgumentCaptor.forClass(Instant.class);
        verify(messageMapper).resetForRegeneration(eq("assistant-1"), eq("demo-merchant-copilot"),
                regeneratedAtCaptor.capture());
        assertThat(regeneratedAtCaptor.getValue()).isAfter(assistantTime);
        verify(messageMapper, never()).insert(any(Message.class));
        verify(messageMapper, never()).deleteAssistantTail(anyString(), any(Instant.class));
        verify(messageMapper, never()).findRecent(anyString(), anyInt());
        // 上下文截止到该轮提问，文件文本拼回该轮，与首次发送的模型输入一致
        assertThat(prepared.messages()).singleElement().satisfies(message -> {
            assertThat(message.role()).isEqualTo(MessageRole.USER);
            assertThat(message.content()).contains("带文件的问题").contains("成交额 12480");
        });
    }

    @Test
    void findRegenerateAttachmentIdsReturnsStoredAttachmentIds() {
        givenConversation(DEFAULT_CONVERSATION());
        // 该方法内部走 owner() 读取当前登录用户，需要与 OWNER 对齐
        when(currentUserService.currentUserId()).thenReturn(1L);
        Message latestUser = new Message("user-1", CONVERSATION_ID, MessageRole.USER, "带文件的问题",
                MessageStatus.DONE, null, Instant.parse("2026-01-01T00:00:00Z"), null, null);
        latestUser.setAttachments("[{\"id\":\"a1\",\"url\":\"/api/uploads/a1\",\"name\":\"报表.xlsx\","
                + "\"contentType\":\"application/pdf\",\"size\":10,\"kind\":\"document\"},"
                + "{\"id\":\"a2\",\"url\":\"/api/uploads/a2\",\"name\":\"截图.png\","
                + "\"contentType\":\"image/png\",\"size\":5,\"kind\":\"image\"}]");
        Message target = new Message("assistant-1", CONVERSATION_ID, MessageRole.ASSISTANT, "回答",
                MessageStatus.DONE, "m", Instant.parse("2026-01-01T00:00:05Z"), null, null);
        when(messageMapper.findById("assistant-1")).thenReturn(target);
        when(messageMapper.findLatestUserAtOrBefore(CONVERSATION_ID, target.getCreatedAt())).thenReturn(latestUser);

        List<String> ids = conversationService.findRegenerateAttachmentIds(CONVERSATION_ID, "assistant-1");

        assertThat(ids).containsExactly("a1", "a2");
    }

    @Test
    void sharedConversationExcludesFailedAssistantMessages() {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        when(conversationMapper.findByShareToken("token-1"))
                .thenReturn(new Conversation(CONVERSATION_ID, OWNER, "分享会话", now, now));
        Message question = new Message("user-1", CONVERSATION_ID, MessageRole.USER, "问题",
                MessageStatus.DONE, null, now, null, null);
        Message okAnswer = new Message("assistant-1", CONVERSATION_ID, MessageRole.ASSISTANT, "正常回答",
                MessageStatus.DONE, "m", now, 10L, null);
        Message failedAnswer = new Message("assistant-2", CONVERSATION_ID, MessageRole.ASSISTANT, "失败前的部分内容",
                MessageStatus.ERROR, "m", now, 10L, null);
        when(messageMapper.findByConversationId(CONVERSATION_ID))
                .thenReturn(List.of(question, okAnswer, failedAnswer));

        SharedConversationResponse response = conversationService.getSharedConversation("token-1");

        assertThat(response.messages()).extracting(MessageResponse::id).containsExactly("user-1", "assistant-1");
    }

    @Test
    void missingConversationIsRejectedBeforeAnyMessageWrite() {
        when(conversationMapper.findByIdAndOwner(CONVERSATION_ID, OWNER)).thenReturn(null);

        assertThatThrownBy(() -> conversationService.prepareChat(CONVERSATION_ID,
                new StreamMessageRequest("问题", false, null), "demo-merchant-copilot", OWNER))
                .isInstanceOf(ConversationNotFoundException.class);

        verifyNoInteractions(messageMapper);
    }

    private void givenConversation(Conversation conversation) {
        when(conversationMapper.findByIdAndOwner(CONVERSATION_ID, OWNER)).thenReturn(conversation);
    }

    private static Conversation DEFAULT_CONVERSATION() {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        return new Conversation(CONVERSATION_ID, OWNER, "新对话", now, now);
    }
}
