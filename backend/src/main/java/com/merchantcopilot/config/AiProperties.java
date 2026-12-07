package com.merchantcopilot.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.ArrayList;
import java.util.List;

/** 可选模型清单：app.ai.models */
@ConfigurationProperties(prefix = "app.ai")
public class AiProperties {

    private List<ModelOption> models = new ArrayList<>();

    public List<ModelOption> getModels() {
        return models;
    }

    public void setModels(List<ModelOption> models) {
        this.models = models;
    }

    public boolean contains(String modelId) {
        return modelId != null && models.stream().anyMatch(option -> modelId.equals(option.getId()));
    }

    public static class ModelOption {
        private String id;
        private String label;
        private String description;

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
    }
}
