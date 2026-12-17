package com.merchantcopilot.controller;

import com.merchantcopilot.dto.NotificationResponse;
import com.merchantcopilot.security.MerchantContext;
import com.merchantcopilot.service.AlertService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 站内通知接口（PRODUCT_PLAN 1.5，T2.1）：仅需登录（viewer 也能看铃铛），不加 @PreAuthorize；
 * 列表按 id 倒序最多 100 条，read-all 把当前商户全部未读改为已读。
 */
@RestController
@RequestMapping("/api/merchant/notifications")
public class NotificationController {

    private final AlertService alertService;

    public NotificationController(AlertService alertService) {
        this.alertService = alertService;
    }

    /** 通知列表（id 倒序，最多 100 条） */
    @GetMapping
    public List<NotificationResponse> listNotifications() {
        return alertService.listNotifications(MerchantContext.current());
    }

    /** 全部标为已读：200 空体 */
    @PostMapping("/read-all")
    public ResponseEntity<Void> readAll() {
        alertService.markAllRead(MerchantContext.current());
        return ResponseEntity.ok().build();
    }
}
