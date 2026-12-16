package com.merchantcopilot.service;

import com.merchantcopilot.exception.ChatRequestException;
import com.merchantcopilot.feedback.dto.FeedbackRequest;
import com.merchantcopilot.feedback.service.impl.FeedbackServiceImpl;
import com.merchantcopilot.model.Message;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.persistence.FeedbackMapper;
import com.merchantcopilot.persistence.MessageMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class FeedbackServiceTest {

    private static final Long USER_ID = 7L;

    @Mock
    private FeedbackMapper feedbackMapper;

    @Mock
    private MessageMapper messageMapper;

    private FeedbackServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new FeedbackServiceImpl(feedbackMapper, messageMapper);
    }

    private Message assistantMessage() {
        Message message = new Message();
        message.setId("m1");
        message.setRole(MessageRole.ASSISTANT);
        message.setContent("回答内容");
        return message;
    }

    @Test
    void 消息不存在时拒绝反馈() {
        when(messageMapper.findById("missing")).thenReturn(null);

        assertThatThrownBy(() -> service.submit(USER_ID, new FeedbackRequest("missing", true, null)))
                .isInstanceOf(ChatRequestException.class)
                .hasMessageContaining("不存在");
        verifyNoFeedbackWrite();
    }

    @Test
    void 只允许对AI回答提交反馈() {
        Message userMessage = new Message();
        userMessage.setId("m1");
        userMessage.setRole(MessageRole.USER);
        userMessage.setContent("用户问题");
        when(messageMapper.findById("m1")).thenReturn(userMessage);

        assertThatThrownBy(() -> service.submit(USER_ID, new FeedbackRequest("m1", true, null)))
                .isInstanceOf(ChatRequestException.class)
                .hasMessageContaining("AI 回答");
        verifyNoFeedbackWrite();
    }

    @Test
    void liked为空表示撤销并删除记录() {
        when(messageMapper.findById("m1")).thenReturn(assistantMessage());

        service.submit(USER_ID, new FeedbackRequest("m1", null, null));

        verify(feedbackMapper).delete("m1", USER_ID);
        verify(feedbackMapper, never()).insert(anyString(), eq(USER_ID), anyInt(), anyString());
        verify(feedbackMapper, never()).update(anyString(), eq(USER_ID), anyInt(), anyString());
    }

    @Test
    void 首次点赞落库为评分1() {
        when(messageMapper.findById("m1")).thenReturn(assistantMessage());
        when(feedbackMapper.update(eq("m1"), eq(USER_ID), eq(1), eq("很有帮助"))).thenReturn(0);

        service.submit(USER_ID, new FeedbackRequest("m1", true, "很有帮助"));

        verify(feedbackMapper).insert("m1", USER_ID, 1, "很有帮助");
    }

    @Test
    void 重复点踩走更新为评分负1() {
        when(messageMapper.findById("m1")).thenReturn(assistantMessage());
        when(feedbackMapper.update(eq("m1"), eq(USER_ID), eq(-1), isNull())).thenReturn(1);

        service.submit(USER_ID, new FeedbackRequest("m1", false, null));

        verify(feedbackMapper, never()).insert(anyString(), eq(USER_ID), anyInt(), anyString());
    }

    private void verifyNoFeedbackWrite() {
        verify(feedbackMapper, never()).insert(anyString(), eq(USER_ID), anyInt(), anyString());
        verify(feedbackMapper, never()).update(anyString(), eq(USER_ID), anyInt(), anyString());
        verify(feedbackMapper, never()).delete(anyString(), eq(USER_ID));
    }
}
