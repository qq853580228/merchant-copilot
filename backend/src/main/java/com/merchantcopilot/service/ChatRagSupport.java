package com.merchantcopilot.service;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;

import com.merchantcopilot.rag.dto.RagSearchResult;
import com.merchantcopilot.rag.service.contract.RagService;
import com.merchantcopilot.security.MerchantContext;

import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * 聊天知识库检索：首条 meta（含 messageId）下发后再异步补齐引用，
 * 命中时由调用方补发一条带引用的 meta 并落库。
 */
final class ChatRagSupport {

    private static final Logger log = LoggerFactory.getLogger(ChatRagSupport.class);

    private ChatRagSupport() {
    }

    /**
     * 在请求线程固化租户与查询（{@link MerchantContext} 依赖 SecurityContext 线程本地变量），
     * 检索本身放到 boundedElastic，避免阻塞 SSE 事件循环；未开启或失败时按无命中降级。
     */
    static Mono<Outcome> retrieve(ObjectProvider<RagService> ragServices, boolean enabled, String content) {
        RagService service = ragServices == null ? null : ragServices.getIfAvailable();
        if (service == null || !enabled || content == null || content.isBlank()) {
            return Mono.just(Outcome.empty());
        }
        Long merchantId;
        try {
            // 用原始用户消息内容做检索 query
            merchantId = MerchantContext.current();
        } catch (Exception e) {
            log.warn("RAG 检索跳过，无法获取当前商户: {}", e.getMessage());
            return Mono.just(Outcome.empty());
        }
        return Mono.fromCallable(() -> {
            try {
                String context = service.buildContextWithCitations(merchantId, content);
                if (context.isBlank()) {
                    return Outcome.empty();
                }
                // 同时取出引用详情发给前端展示
                return new Outcome(service.search(merchantId, content), context);
            } catch (Exception e) {
                log.warn("RAG 检索失败，不影响主流程: {}", e.getMessage());
                return Outcome.empty();
            }
        }).subscribeOn(Schedulers.boundedElastic());
    }

    /** references 非空时由调用方补发带引用的 meta；context 用于拼进模型输入 */
    record Outcome(List<RagSearchResult> references, String context) {

        static Outcome empty() {
            return new Outcome(List.of(), "");
        }
    }
}
