package com.merchantcopilot.ai;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE, properties = {
        "spring.datasource.url=jdbc:h2:mem:openai_context;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.ai.model.chat=openai",
        "spring.ai.openai.api-key=test-key",
        "spring.ai.openai.base-url=http://localhost:1",
        "spring.ai.openai.chat.model=test-model"
})
@ActiveProfiles("test")
class OpenAiConfigurationIntegrationTest {

    @Autowired
    private ApplicationContext applicationContext;

    @Test
    void openAiModeCreatesRealClientWithoutCallingExternalModel() {
        assertThat(applicationContext.getBean(OpenAiChatModelClient.class).modelName()).isEqualTo("test-model");
        assertThat(applicationContext.getBeansOfType(DemoChatModelClient.class)).isEmpty();
    }
}
