package com.merchantcopilot.service;

import com.merchantcopilot.dto.ChatEventPayloads;
import com.merchantcopilot.dto.CreateConversationRequest;
import com.merchantcopilot.dto.StreamMessageRequest;
import com.merchantcopilot.exception.ConversationNotFoundException;
import com.merchantcopilot.model.Conversation;
import com.merchantcopilot.model.Message;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.model.MessageStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class ConversationFlowIntegrationTest {

    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    @LocalServerPort
    private int port;
    @Autowired
    private ConversationService conversationService;
    @Autowired
    private ChatService chatService;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void demoConversationAndRegenerationWorkWithoutExternalServices() throws Exception {
        Conversation conversation = conversationService.createConversation(new CreateConversationRequest(null));
        assertThat(UUID.fromString(conversation.getId())).isNotNull();

        HttpRequest streamRequest = streamRequestBuilder(conversation.getId(),
                "{\"content\":\"分析新品销售表现\"}");
        HttpResponse<String> streamResponse = httpClient.send(streamRequest, HttpResponse.BodyHandlers.ofString());

        assertThat(streamResponse.statusCode()).isEqualTo(200);
        assertThat(streamResponse.headers().firstValue("Content-Type")).hasValueSatisfying(
                value -> assertThat(value).startsWith("text/event-stream"));
        assertThat(streamResponse.body())
                .contains("event:meta", "event:delta", "event:done")
                .contains("\"model\":\"demo-merchant-copilot\"")
                .contains("\"status\":\"done\"")
                .contains("\"promptTokens\":");

        List<Message> firstMessages = conversationService.listMessages(conversation.getId());
        assertThat(firstMessages).hasSize(2);
        Message originalUser = messageOfRole(firstMessages, MessageRole.USER);
        Message originalAssistant = messageOfRole(firstMessages, MessageRole.ASSISTANT);
        assertThat(originalUser.getStatus()).isEqualTo(MessageStatus.DONE);
        assertThat(originalAssistant.getStatus()).isEqualTo(MessageStatus.DONE);
        assertThat(originalAssistant.getContent()).contains("经营摘要（演示）");
        assertThat(originalAssistant.getModel()).isEqualTo("demo-merchant-copilot");
        assertThat(originalAssistant.getDurationMs()).isNotNull();
        assertThat(originalAssistant.getTtftMs()).isNotNull();
        String persistedStatus = jdbcTemplate.queryForObject("SELECT message_status FROM ai_message WHERE id = ?",
                String.class, originalAssistant.getId());
        assertThat(persistedStatus).isEqualTo("done");
        assertThat(conversationService.listConversations().get(0).getTitle()).isEqualTo("分析新品销售表现");

        HttpResponse<String> messagesResponse = httpClient.send(HttpRequest.newBuilder()
                        .uri(URI.create(apiUrl("/api/conversations/" + conversation.getId() + "/messages")))
                        .GET().build(), HttpResponse.BodyHandlers.ofString());
        assertThat(messagesResponse.statusCode()).isEqualTo(200);
        assertThat(messagesResponse.body()).contains("\"status\":\"done\"")
                .containsPattern("\"createdAt\":\"\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}");

        List<ServerSentEvent<Object>> regeneratedEvents = chatService.stream(conversation.getId(),
                new StreamMessageRequest("重新生成", true)).collectList().block(Duration.ofSeconds(15));
        assertThat(regeneratedEvents).isNotNull();
        ChatEventPayloads.Done regeneratedDone =
                (ChatEventPayloads.Done) regeneratedEvents.get(regeneratedEvents.size() - 1).data();
        assertThat(regeneratedDone.status()).isEqualTo("done");
        assertThat(regeneratedDone.messageId()).isNotEqualTo(originalAssistant.getId());

        List<Message> regeneratedMessages = conversationService.listMessages(conversation.getId());
        assertThat(regeneratedMessages).hasSize(2);
        assertThat(messageOfRole(regeneratedMessages, MessageRole.USER).getId()).isEqualTo(originalUser.getId());
        Message regeneratedAssistant = messageOfRole(regeneratedMessages, MessageRole.ASSISTANT);
        assertThat(regeneratedAssistant.getId()).isNotEqualTo(originalAssistant.getId());
        assertThat(regeneratedAssistant.getStatus()).isEqualTo(MessageStatus.DONE);
        assertThat(regeneratedMessages).noneMatch(message -> message.getId().equals(originalAssistant.getId()));

        HttpResponse<String> deleteResponse = httpClient.send(HttpRequest.newBuilder()
                        .uri(URI.create(apiUrl("/api/conversations/" + conversation.getId())))
                        .DELETE().build(), HttpResponse.BodyHandlers.ofString());
        assertThat(deleteResponse.statusCode()).isEqualTo(204);
        assertThat(conversationService.listConversations()).isEmpty();
        assertThatThrownBy(() -> conversationService.listMessages(conversation.getId()))
                .isInstanceOf(ConversationNotFoundException.class);

        HttpResponse<String> validationError = httpClient.send(streamRequestBuilder(conversation.getId(),
                "{\"content\":\"\"}"), HttpResponse.BodyHandlers.ofString());
        assertThat(validationError.statusCode()).isEqualTo(400);
        assertThat(validationError.headers().firstValue("Content-Type")).hasValueSatisfying(
                value -> assertThat(value).startsWith("application/json"));
        assertThat(validationError.body()).contains("\"code\":\"VALIDATION_FAILED\"");

        HttpResponse<String> notFoundError = httpClient.send(streamRequestBuilder(conversation.getId(),
                "{\"content\":\"问题\"}"), HttpResponse.BodyHandlers.ofString());
        assertThat(notFoundError.statusCode()).isEqualTo(404);
        assertThat(notFoundError.headers().firstValue("Content-Type")).hasValueSatisfying(
                value -> assertThat(value).startsWith("application/json"));
        assertThat(notFoundError.body()).contains("\"code\":\"CONVERSATION_NOT_FOUND\"");
    }

    private HttpRequest streamRequestBuilder(String conversationId, String json) {
        return HttpRequest.newBuilder()
                .uri(URI.create(apiUrl("/api/conversations/" + conversationId + "/messages/stream")))
                .header("Content-Type", "application/json")
                .header("Accept", "text/event-stream")
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();
    }

    private String apiUrl(String path) {
        return "http://localhost:" + port + path;
    }

    private static Message messageOfRole(List<Message> messages, MessageRole role) {
        return messages.stream().filter(message -> message.getRole() == role).findFirst().orElseThrow();
    }
}
