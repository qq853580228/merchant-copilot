package com.merchantcopilot.controller;

import com.merchantcopilot.dto.AlertRuleRequest;
import com.merchantcopilot.dto.AlertRuleResponse;
import com.merchantcopilot.security.MerchantContext;
import com.merchantcopilot.service.AlertService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 告警规则接口（PRODUCT_PLAN 1.5，T2.1）：类级复用 biz_analytics；
 * 租户从 MerchantContext 取，更新/删除按 id + merchant_id 定位。
 */
@RestController
@RequestMapping("/api/merchant/alerts")
@PreAuthorize("hasAuthority('biz_analytics')")
public class AlertController {

    private final AlertService alertService;

    public AlertController(AlertService alertService) {
        this.alertService = alertService;
    }

    /** 规则列表 */
    @GetMapping
    public List<AlertRuleResponse> listRules() {
        return alertService.listRules(MerchantContext.current());
    }

    /** 创建规则：201 空体 */
    @PostMapping
    public ResponseEntity<Void> createRule(@RequestBody AlertRuleRequest request) {
        alertService.createRule(MerchantContext.current(), request);
        return ResponseEntity.status(201).build();
    }

    /** 更新规则：200 空体；不存在抛 ALERT_RULE_NOT_FOUND */
    @PutMapping("/{id}")
    public ResponseEntity<Void> updateRule(@PathVariable Long id, @RequestBody AlertRuleRequest request) {
        alertService.updateRule(MerchantContext.current(), id, request);
        return ResponseEntity.ok().build();
    }

    /** 删除规则：200 空体；不存在抛 ALERT_RULE_NOT_FOUND */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteRule(@PathVariable Long id) {
        alertService.deleteRule(MerchantContext.current(), id);
        return ResponseEntity.ok().build();
    }
}
