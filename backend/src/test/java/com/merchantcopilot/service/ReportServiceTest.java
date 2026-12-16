package com.merchantcopilot.service;

import com.merchantcopilot.exception.ChatRequestException;
import com.merchantcopilot.exception.ConversationNotFoundException;
import com.merchantcopilot.feedback.dto.ReportRequest;
import com.merchantcopilot.feedback.service.impl.ReportServiceImpl;
import com.merchantcopilot.model.Message;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.persistence.ConversationMapper;
import com.merchantcopilot.persistence.MessageMapper;
import com.merchantcopilot.persistence.ReportMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class ReportServiceTest {

    @Mock
    private ReportMapper reportMapper;

    @Mock
    private MessageMapper messageMapper;

    @Mock
    private ConversationMapper conversationMapper;

    private ReportServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new ReportServiceImpl(reportMapper, messageMapper, conversationMapper);
    }

    @Test
    void 消息不存在时拒绝举报() {
        when(messageMapper.findById("missing")).thenReturn(null);

        assertThatThrownBy(() -> service.submit(1L,
                new ReportRequest("MESSAGE", "missing", "其他", null)))
                .isInstanceOf(ChatRequestException.class);
    }

    @Test
    void 会话不存在时返回404语义() {
        when(conversationMapper.findById("c-missing")).thenReturn(null);

        assertThatThrownBy(() -> service.submit(1L,
                new ReportRequest("CONVERSATION", "c-missing", "信息虚假", null)))
                .isInstanceOf(ConversationNotFoundException.class);
    }

    @Test
    void 合法消息举报落库并保留匿名用户() {
        Message message = new Message();
        message.setId("m1");
        message.setRole(MessageRole.ASSISTANT);
        when(messageMapper.findById("m1")).thenReturn(message);

        service.submit(null, new ReportRequest("MESSAGE", "m1", " 有害/不安全 ", "  描述内容  "));

        verify(reportMapper).insert(eq("MESSAGE"), eq("m1"), eq("有害/不安全"), eq("描述内容"), isNull());
    }

    @Test
    void 无效目标类型被拒绝() {
        assertThatThrownBy(() -> service.submit(1L,
                new ReportRequest("WEBSITE", "x", "其他", null)))
                .isInstanceOf(ChatRequestException.class);
    }
}
