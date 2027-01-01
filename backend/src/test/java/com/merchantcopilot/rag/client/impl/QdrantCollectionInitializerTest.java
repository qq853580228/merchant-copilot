package com.merchantcopilot.rag.client.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import org.springframework.web.client.RestClient;

import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.rag.QdrantCollectionInitializer;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;

/** Qdrant collection 启动初始化：缺失创建 / 已存在跳过 / 维度不一致告警 / 异常不阻断 / RAG 关闭不生效 */
class QdrantCollectionInitializerTest {

    private static final String COLLECTION_URL = "http://qdrant.test:6333/collections/merchant_rag";

    private AiProperties properties;
    private RestClient.Builder builder;
    private MockRestServiceServer server;

    @BeforeEach
    void setUp() {
        properties = new AiProperties();
        properties.getRag().setQdrantUrl("http://qdrant.test:6333");
        properties.getRag().setCollectionName("merchant_rag");
        properties.getRag().setEmbeddingDimension(768);
        builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
    }

    private QdrantRestVectorStoreClient client() {
        return new QdrantRestVectorStoreClient(properties, builder);
    }

    /** 未预期请求（例如本不该出现的 PUT）会让 MockRestServiceServer 直接报错 */
    @Test
    void createsCollectionWhenMissing() {
        server.expect(requestTo(COLLECTION_URL))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));
        server.expect(requestTo(COLLECTION_URL))
                .andExpect(method(HttpMethod.PUT))
                .andExpect(content().json("{\"vectors\":{\"size\":768,\"distance\":\"Cosine\"}}"))
                .andRespond(withSuccess("{\"result\":true}", MediaType.APPLICATION_JSON));

        assertThatCode(() -> client().initializeCollection()).doesNotThrowAnyException();

        server.verify();
    }

    @Test
    void skipsExistingCollection() {
        server.expect(requestTo(COLLECTION_URL))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(collectionInfo(768), MediaType.APPLICATION_JSON));

        assertThatCode(() -> client().initializeCollection()).doesNotThrowAnyException();

        server.verify();
    }

    @Test
    void warnsWhenDimensionDiffers() {
        server.expect(requestTo(COLLECTION_URL))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(collectionInfo(1024), MediaType.APPLICATION_JSON));
        ListAppender<ILoggingEvent> appender = attachAppender();
        try {
            assertThatCode(() -> client().initializeCollection()).doesNotThrowAnyException();
            assertThat(appender.list)
                    .anySatisfy(event -> assertThat(event.getFormattedMessage()).contains("向量维度不一致"));
        } finally {
            detachAppender(appender);
        }
        server.verify();
    }

    @Test
    void logsAndSwallowsWhenQdrantFails() {
        server.expect(requestTo(COLLECTION_URL))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withStatus(HttpStatus.SERVICE_UNAVAILABLE));
        ListAppender<ILoggingEvent> appender = attachAppender();
        try {
            assertThatCode(() -> client().initializeCollection()).doesNotThrowAnyException();
            assertThat(appender.list)
                    .anySatisfy(event -> assertThat(event.getFormattedMessage()).contains("初始化失败"));
        } finally {
            detachAppender(appender);
        }
        server.verify();
    }

    @Test
    void notRegisteredWhenRagDisabled() {
        new ApplicationContextRunner()
                .withBean(AiProperties.class)
                .withUserConfiguration(QdrantCollectionInitializer.class, QdrantRestVectorStoreClient.class)
                .withPropertyValues("app.ai.rag.enabled=false")
                .run(context -> {
                    assertThat(context).doesNotHaveBean(QdrantCollectionInitializer.class);
                    assertThat(context).doesNotHaveBean(QdrantRestVectorStoreClient.class);
                });
    }

    @Test
    void registeredWhenRagEnabled() {
        new ApplicationContextRunner()
                .withBean(AiProperties.class)
                .withUserConfiguration(QdrantCollectionInitializer.class, QdrantRestVectorStoreClient.class)
                .withPropertyValues("app.ai.rag.enabled=true")
                .run(context -> assertThat(context).hasSingleBean(QdrantCollectionInitializer.class));
    }

    private static ListAppender<ILoggingEvent> attachAppender() {
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger().addAppender(appender);
        return appender;
    }

    private static void detachAppender(ListAppender<ILoggingEvent> appender) {
        logger().detachAppender(appender);
    }

    private static Logger logger() {
        return (Logger) LoggerFactory.getLogger(QdrantRestVectorStoreClient.class);
    }

    private static String collectionInfo(int dimension) {
        return "{\"result\":{\"status\":\"green\",\"config\":{\"params\":{\"vectors\":{\"size\":" + dimension
                + ",\"distance\":\"Cosine\"}}}}}";
    }
}
