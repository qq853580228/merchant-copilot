package com.merchantcopilot.config;

import java.util.ArrayList;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** 可选模型清单：app.ai.models；RAG/SSE/Tool/AITone 模块开关：app.ai.* */
@ConfigurationProperties(prefix = "app.ai")
public class AiProperties {

    private List<ModelOption> models = new ArrayList<>();
    private Rag rag = new Rag();
    private Sse sse = new Sse();
    private Tool tool = new Tool();
    private Aitone aitone = new Aitone();

    public List<ModelOption> getModels() {
        return models;
    }

    public void setModels(List<ModelOption> models) {
        this.models = models;
    }

    public boolean contains(String modelId) {
        return modelId != null
                && models.stream()
                .anyMatch(option -> modelId.equals(option.getId()));
    }

    public Rag getRag() {
        return rag;
    }

    public void setRag(Rag rag) {
        this.rag = rag;
    }

    public Sse getSse() {
        return sse;
    }

    public void setSse(Sse sse) {
        this.sse = sse;
    }

    public Tool getTool() {
        return tool;
    }

    public void setTool(Tool tool) {
        this.tool = tool;
    }

    public Aitone getAitone() {
        return aitone;
    }

    public void setAitone(Aitone aitone) {
        this.aitone = aitone;
    }

    public static class ModelOption {

        private String id;
        private String label;
        private String description;

        /** 模型级 AI 话术降噪开关：未配置时默认开启（保持存量模型可选） */
        private Aitone aitone;

        /** 是否支持思考模式（前端快速/专家切换）；未配置时前端按支持处理 */
        private Boolean reasoning;

        /** 是否支持上传附件；未配置时前端按支持处理 */
        private Boolean upload;

        public String getId() {
            return id;
        }

        public void setId(String id) {
            this.id = id;
        }

        public String getLabel() {
            return label;
        }

        public void setLabel(String label) {
            this.label = label;
        }

        public String getDescription() {
            return description;
        }

        public void setDescription(String description) {
            this.description = description;
        }

        public Aitone getAitone() {
            return aitone;
        }

        public void setAitone(Aitone aitone) {
            this.aitone = aitone;
        }

        public boolean isAitoneEnabled() {
            return aitone == null || aitone.isEnabled();
        }

        public Boolean getReasoning() {
            return reasoning;
        }

        public void setReasoning(Boolean reasoning) {
            this.reasoning = reasoning;
        }

        public Boolean getUpload() {
            return upload;
        }

        public void setUpload(Boolean upload) {
            this.upload = upload;
        }
    }

    /** RAG 知识库：Embedding + Qdrant 向量检索 */
    public static class Rag {

        private Boolean enabled = false;

        private String qdrantUrl = "http://localhost:6333";
        private String qdrantApiKey;
        private String collectionName = "merchant_rag_bge_m3";

        /**
         * Embedding 提供方：
         * ollama / openai-compatible
         */
        private String embeddingProvider = "openai-compatible";

        /**
         * OpenAI 兼容 Embedding 地址，例如：
         * https://api.siliconflow.cn/v1
         */
        private String embeddingBaseUrl = "https://api.siliconflow.cn/v1";

        private String embeddingApiKey;

        /** 仅 embedding-provider=ollama 时使用 */
        private String ollamaUrl;

        private String embeddingModel = "BAAI/bge-m3";
        private Integer embeddingDimension = 1024;

        private Integer chunkSize = 500;
        private Integer chunkOverlap = 50;
        private Integer topK = 3;

        public boolean isEnabled() {
            return Boolean.TRUE.equals(enabled);
        }

        public void setEnabled(boolean enabled) {
            this.enabled = enabled;
        }

        public String getQdrantUrl() {
            return qdrantUrl;
        }

        public void setQdrantUrl(String qdrantUrl) {
            this.qdrantUrl = qdrantUrl;
        }

        public String getQdrantApiKey() {
            return qdrantApiKey;
        }

        public void setQdrantApiKey(String qdrantApiKey) {
            this.qdrantApiKey = qdrantApiKey;
        }

        public String getCollectionName() {
            return collectionName;
        }

        public void setCollectionName(String collectionName) {
            this.collectionName = collectionName;
        }

        public String getEmbeddingProvider() {
            return embeddingProvider;
        }

        public void setEmbeddingProvider(String embeddingProvider) {
            this.embeddingProvider = embeddingProvider;
        }

        public String getEmbeddingBaseUrl() {
            return embeddingBaseUrl;
        }

        public void setEmbeddingBaseUrl(String embeddingBaseUrl) {
            this.embeddingBaseUrl = embeddingBaseUrl;
        }

        public String getEmbeddingApiKey() {
            return embeddingApiKey;
        }

        public void setEmbeddingApiKey(String embeddingApiKey) {
            this.embeddingApiKey = embeddingApiKey;
        }

        public String getOllamaUrl() {
            return ollamaUrl;
        }

        public void setOllamaUrl(String ollamaUrl) {
            this.ollamaUrl = ollamaUrl;
        }

        public String getEmbeddingModel() {
            return embeddingModel;
        }

        public void setEmbeddingModel(String embeddingModel) {
            this.embeddingModel = embeddingModel;
        }

        public int getEmbeddingDimension() {
            return embeddingDimension == null ? 1024 : embeddingDimension;
        }

        public void setEmbeddingDimension(Integer embeddingDimension) {
            this.embeddingDimension = embeddingDimension;
        }

        public int getChunkSize() {
            return chunkSize == null ? 500 : chunkSize;
        }

        public void setChunkSize(Integer chunkSize) {
            this.chunkSize = chunkSize;
        }

        public int getChunkOverlap() {
            return chunkOverlap == null ? 50 : chunkOverlap;
        }

        public void setChunkOverlap(Integer chunkOverlap) {
            this.chunkOverlap = chunkOverlap;
        }

        public int getTopK() {
            return topK == null ? 3 : topK;
        }

        public void setTopK(Integer topK) {
            this.topK = topK;
        }
    }

    /** SSE 断流续传：DB 持久化 + Caffeine 热缓存 */
    public static class Sse {

        private boolean enabled = true;
        private int bufferSize = 100;
        private int taskTtlMinutes = 30;

        public boolean isEnabled() {
            return enabled;
        }

        public void setEnabled(boolean enabled) {
            this.enabled = enabled;
        }

        public int getBufferSize() {
            return bufferSize;
        }

        public void setBufferSize(int bufferSize) {
            this.bufferSize = bufferSize;
        }

        public int getTaskTtlMinutes() {
            return taskTtlMinutes;
        }

        public void setTaskTtlMinutes(int taskTtlMinutes) {
            this.taskTtlMinutes = taskTtlMinutes;
        }
    }

    /** Function Calling 工具注册（骨架） */
    public static class Tool {

        private boolean enabled = true;

        public boolean isEnabled() {
            return enabled;
        }

        public void setEnabled(boolean enabled) {
            this.enabled = enabled;
        }
    }

    /** AI 话术降噪（可插拔） */
    public static class Aitone {

        private boolean enabled = false;
        private double temperature = 0.3;
        private double repetitionPenalty = 1.1;
        private boolean postFilterEnabled = true;

        public boolean isEnabled() {
            return enabled;
        }

        public void setEnabled(boolean enabled) {
            this.enabled = enabled;
        }

        public double getTemperature() {
            return temperature;
        }

        public void setTemperature(double temperature) {
            this.temperature = temperature;
        }

        public double getRepetitionPenalty() {
            return repetitionPenalty;
        }

        public void setRepetitionPenalty(double repetitionPenalty) {
            this.repetitionPenalty = repetitionPenalty;
        }

        public boolean isPostFilterEnabled() {
            return postFilterEnabled;
        }

        public void setPostFilterEnabled(boolean postFilterEnabled) {
            this.postFilterEnabled = postFilterEnabled;
        }
    }
}
