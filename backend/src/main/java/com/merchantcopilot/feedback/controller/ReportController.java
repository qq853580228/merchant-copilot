package com.merchantcopilot.feedback.controller;

import com.merchantcopilot.feedback.dto.ReportRequest;
import com.merchantcopilot.feedback.service.contract.ReportService;
import com.merchantcopilot.security.CurrentUserService;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 举报接口。分享页是公开只读页，允许匿名举报（user_id 落空），
 * 已登录用户带上身份便于后续统计与处理。
 */
@RestController
@RequestMapping("/api/report")
public class ReportController {

    private final ReportService reportService;
    private final CurrentUserService currentUserService;

    public ReportController(ReportService reportService, CurrentUserService currentUserService) {
        this.reportService = reportService;
        this.currentUserService = currentUserService;
    }

    @PostMapping
    public Map<String, Object> submit(@Valid @RequestBody ReportRequest request) {
        Long userId = currentUserService.isAuthenticated() ? currentUserService.currentUserId() : null;
        reportService.submit(userId, request);
        return Map.of("status", "ok");
    }
}
