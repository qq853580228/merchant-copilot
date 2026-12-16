package com.merchantcopilot.sse.controller;

import com.merchantcopilot.sse.service.contract.StreamTaskService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;

/** 刷新/离开页面后携带 conversationId 续接流：重放缓冲区 + 续接实时推送 */
@RestController
@RequestMapping("/api/sse")
@ConditionalOnProperty(prefix = "app.ai.sse", name = "enabled", havingValue = "true", matchIfMissing = true)
public class SseController {

    private final StreamTaskService streamTaskService;

    public SseController(StreamTaskService streamTaskService) {
        this.streamTaskService = streamTaskService;
    }

    @GetMapping(value = "/resume", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public Flux<ServerSentEvent<Object>> resume(@RequestParam("conversationId") String conversationId) {
        return streamTaskService.resume(conversationId);
    }
}