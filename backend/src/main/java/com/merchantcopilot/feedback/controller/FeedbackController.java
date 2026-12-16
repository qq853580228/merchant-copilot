package com.merchantcopilot.feedback.controller;

import com.merchantcopilot.feedback.dto.FeedbackRequest;
import com.merchantcopilot.feedback.service.contract.FeedbackService;
import com.merchantcopilot.security.CurrentUserService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/feedback")
public class FeedbackController {

    private final FeedbackService feedbackService;
    private final CurrentUserService currentUserService;

    public FeedbackController(FeedbackService feedbackService, CurrentUserService currentUserService) {
        this.feedbackService = feedbackService;
        this.currentUserService = currentUserService;
    }

    @PostMapping
    public Map<String, Object> submit(@Valid @RequestBody FeedbackRequest request) {
        feedbackService.submit(currentUserService.currentUserId(), request);
        return Map.of("status", "ok");
    }
}