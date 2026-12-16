package com.merchantcopilot.memory.service.impl;

import com.merchantcopilot.ai.ModelMessage;
import com.merchantcopilot.memory.service.contract.ContextCompressor;
import com.merchantcopilot.model.MessageRole;
import com.merchantcopilot.rag.util.TextSplitter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/** 基于 token 估算的长会话记忆压缩：超阈值时摘要旧消息，仅压缩内存上下文，DB 原始记录不修改 */
@Service
public class LlmContextCompressor implements ContextCompressor {

    private static final Logger log = LoggerFactory.getLogger(LlmContextCompressor.class);

    @Override
    public List<ModelMessage> compress(List<ModelMessage> history, int tokenThreshold, int keepRecent) {
        if (history == null || history.isEmpty()) {
            return history;
        }

        int totalTokens = estimateTotalTokens(history);
        log.debug("Context token estimate: {} (threshold={})", totalTokens, tokenThreshold);

        if (totalTokens <= tokenThreshold) {
            return history;
        }

        int keepCount = Math.min(keepRecent, history.size());
        List<ModelMessage> recent = history.subList(history.size() - keepCount, history.size());
        List<ModelMessage> older = history.subList(0, history.size() - keepCount);

        if (older.isEmpty()) {
            return history;
        }

        String summary = buildSummary(older);
        log.info("Compressed {} older messages into summary ({} chars)", older.size(), summary.length());

        List<ModelMessage> compressed = new ArrayList<>(keepCount + 1);
        compressed.add(new ModelMessage(MessageRole.ASSISTANT, "历史对话摘要: " + summary));
        compressed.addAll(recent);
        return compressed;
    }

    private int estimateTotalTokens(List<ModelMessage> messages) {
        return messages.stream()
            .mapToInt(m -> TextSplitter.estimateTokens(m.content()))
            .sum();
    }

    /** 滑动窗口摘要：取每条消息首尾段落拼接，保留时间线索 */
    private String buildSummary(List<ModelMessage> older) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < older.size(); i++) {
            ModelMessage msg = older.get(i);
            String role = msg.role().getValue();
            String content = msg.content();

            String excerpt = content.length() > 250
                ? content.substring(0, 200) + "…" + content.substring(content.length() - 50)
                : content;

            sb.append("[").append(role).append("] ").append(excerpt);
            if (i < older.size() - 1) sb.append(" | ");
        }
        return sb.toString();
    }
}