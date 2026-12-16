package com.merchantcopilot.sse.service.contract;

import org.springframework.http.codec.ServerSentEvent;
import reactor.core.publisher.Flux;

import java.util.List;

/**
 * SSE 断流续传契约：chunk 缓冲区 DB + Caffeine 双存储；
 * 订阅（Flux/SseEmitter）是内存对象，不持久化，resume 时重放缓冲区。
 */
public interface StreamTaskService {

    /** 生成侧每个事件批次调用：写缓冲区并广播给在线订阅 */
    void publish(String conversationId, List<ServerSentEvent<Object>> events);

    /** 生成结束/失败/取消：落终态、关闭在线订阅 */
    void complete(String conversationId);

    /** 前端刷新后携带 conversationId 重放缓冲区并续接实时流 */
    Flux<ServerSentEvent<Object>> resume(String conversationId);
}