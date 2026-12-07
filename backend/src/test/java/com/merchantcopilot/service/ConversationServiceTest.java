package com.merchantcopilot.service;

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
    void regenerateReusesLatestUserAndDeletesAssistantTail() {
        givenConversation(DEFAULT_CONVERSATION());
        Message latestUser = new Message("user-1", CONVERSATION_ID, MessageRole.USER, "最近的问题",
                MessageStatus.DONE, null, Instant.parse("2026-01-01T00:00:00Z"), null, null);
        when(messageMapper.findLatestUser(CONVERSATION_ID)).thenReturn(latestUser);
        when(messageMapper.findRecent(CONVERSATION_ID, 20)).thenReturn(List.of(latestUser));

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
