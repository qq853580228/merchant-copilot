package com.merchantcopilot.rag;

import com.merchantcopilot.rag.client.impl.QdrantRestVectorStoreClient;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** 启动时检查 Qdrant collection：缺失则按配置创建，已存在只校验不重建；失败仅记日志 */
@Component
@ConditionalOnProperty(prefix = "app.ai.rag", name = "enabled", havingValue = "true")
public class QdrantCollectionInitializer implements ApplicationRunner {

    private final QdrantRestVectorStoreClient vectorStoreClient;

    public QdrantCollectionInitializer(QdrantRestVectorStoreClient vectorStoreClient) {
        this.vectorStoreClient = vectorStoreClient;
    }

    @Override
    public void run(ApplicationArguments args) {
        vectorStoreClient.initializeCollection();
    }
}
