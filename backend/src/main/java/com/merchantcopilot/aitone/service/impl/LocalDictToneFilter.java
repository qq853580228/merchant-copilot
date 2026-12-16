package com.merchantcopilot.aitone.service.impl;

import com.merchantcopilot.aitone.service.contract.ToneFilter;
import com.merchantcopilot.config.AiProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

/** 本地词库 AI 套话过滤器：只移除客套，不篡改业务数字 / RAG 来源 / 工具数据 */
@Service
@ConditionalOnProperty(prefix = "app.ai.aitone", name = "enabled", havingValue = "true")
public class LocalDictToneFilter implements ToneFilter {

    /** 不应被移除的业务关键词（保护数字、来源、工具数据） */
    private static final String[] PROTECTED_KEYWORDS = {
        "元", "万", "%", "同比", "环比", "增长", "下降",
        "来源", "引用", "片段", "工具", "图表",
        "数据", "查询", "门店", "商品", "销售"
    };

    /** AI 套话词库：仅移除客套，保留有信息量的表述 */
    private static final String[] AI_CLICHES = {
        "作为AI助手，",
        "作为AI，",
        "很高兴为您服务，",
        "很高兴为您解答，",
        "以下是我的建议：",
        "根据您的问题，",
        "我认为，",
        "这取决于",
        "总的来说，",
        "需要注意的是，",
        "需要指出的是，",
        "需要说明的是，",
        "从技术角度来说，",
        "作为专业的",
        "让我来为您分析，",
        "首先，",
        "其次，",
        "最后，",
        "综合以上分析，",
        "希望以上信息对您有帮助",
        "如有其他问题，"
    };

    private final AiProperties.Aitone config;

    public LocalDictToneFilter(AiProperties properties) {
        this.config = properties.getAitone();
    }

    @Override
    public String filterChunk(String chunk) {
        if (chunk == null || chunk.isBlank()) {
            return chunk;
        }

        String result = chunk;
        for (String cliche : AI_CLICHES) {
            result = result.replace(cliche, "");
        }

        // 清理多余空格
        result = result.replaceAll("  +", " ").strip();

        return result.isEmpty() ? chunk : result;
    }
}