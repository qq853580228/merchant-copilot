package com.merchantcopilot.service;

import com.merchantcopilot.dto.AlertRuleRequest;
import com.merchantcopilot.dto.AlertRuleResponse;
import com.merchantcopilot.dto.NotificationResponse;
import com.merchantcopilot.exception.AuthException;
import com.merchantcopilot.persistence.AlertMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;

/**
 * 告警规则与站内通知（PRODUCT_PLAN 1.5，T2.1）：
 * 登录/导入完成后同步检查 summary 规则（近 30 天销售额 vs 阈值），命中且无同标题未读通知则插入；
 * trend 指标本卡不评估。规则 CRUD 按 id + merchant_id 限定租户。
 */
@Service
public class AlertService {

    private static final String METRIC_SUMMARY = "summary";
    private static final String DIRECTION_LT = "lt";
    private static final String DIRECTION_GT = "gt";
    private static final int SUMMARY_DAYS = 30;

    private final AlertMapper alertMapper;
    private final AnalyticsService analyticsService;

    public AlertService(AlertMapper alertMapper, AnalyticsService analyticsService) {
        this.alertMapper = alertMapper;
        this.analyticsService = analyticsService;
    }

    /** 检查该商户启用的 summary 规则并生成通知；merchantId 为 null（平台管理员）直接跳过 */
    @Transactional
    public void checkAndNotify(Long merchantId) {
        if (merchantId == null) {
            return;
        }
        List<AlertRuleResponse> rules = alertMapper.listEnabledRules(merchantId);
        if (rules.isEmpty()) {
            return;
        }
        BigDecimal salesAmount = analyticsService.getSummary(SUMMARY_DAYS, merchantId).salesAmount();
        for (AlertRuleResponse rule : rules) {
            if (!METRIC_SUMMARY.equals(rule.metric())) {
                continue;
            }
            boolean hit = DIRECTION_LT.equals(rule.direction())
                    ? salesAmount.compareTo(rule.threshold()) < 0
                    : DIRECTION_GT.equals(rule.direction()) && salesAmount.compareTo(rule.threshold()) > 0;
            if (!hit) {
                continue;
            }
            String dirText = DIRECTION_LT.equals(rule.direction()) ? "低于" : "高于";
            String title = "销售额预警：近30天销售额" + dirText + " " + rule.threshold();
            if (alertMapper.countUnreadByTitle(merchantId, title) > 0) {
                continue;
            }
            String body = "当前近30天销售额 " + salesAmount + "，" + dirText + "设定阈值 " + rule.threshold();
            alertMapper.insertNotification(merchantId, title, body);
        }
    }

    @Transactional(readOnly = true)
    public List<AlertRuleResponse> listRules(Long merchantId) {
        return alertMapper.listRules(merchantId);
    }

    @Transactional
    public void createRule(Long merchantId, AlertRuleRequest request) {
        alertMapper.insertRule(merchantId, request.metric(), request.threshold(),
                request.direction(), request.enabled());
    }

    @Transactional
    public void updateRule(Long merchantId, Long id, AlertRuleRequest request) {
        if (alertMapper.findRuleById(merchantId, id) == null) {
            throw ruleNotFound();
        }
        alertMapper.updateRule(merchantId, id, request.metric(), request.threshold(),
                request.direction(), request.enabled());
    }

    @Transactional
    public void deleteRule(Long merchantId, Long id) {
        if (alertMapper.deleteRule(merchantId, id) == 0) {
            throw ruleNotFound();
        }
    }

    @Transactional(readOnly = true)
    public List<NotificationResponse> listNotifications(Long merchantId) {
        return alertMapper.listNotifications(merchantId);
    }

    /** 该商户全部未读通知改为已读 */
    @Transactional
    public void markAllRead(Long merchantId) {
        alertMapper.markAllRead(merchantId);
    }

    private static AuthException ruleNotFound() {
        return AuthException.badRequest("ALERT_RULE_NOT_FOUND", "告警规则不存在");
    }
}
