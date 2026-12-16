package com.merchantcopilot.memory.service.contract;

import com.merchantcopilot.ai.ModelMessage;

import java.util.List;

/** 长会话记忆契约：仅压缩内存上下文，数据库原始 Message 不修改 */
public interface ContextCompressor {

    /** 超过 token 阈值时 LLM 摘要压缩历史，保留最新 keepRecent 条完整消息 */
    List<ModelMessage> compress(List<ModelMessage> history, int tokenThreshold, int keepRecent);
}