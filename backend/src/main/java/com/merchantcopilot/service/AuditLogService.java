package com.merchantcopilot.service;

import com.merchantcopilot.model.SysAuditLog;
import com.merchantcopilot.persistence.SysAuditLogMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/** 审计日志写入（T3.2）。独立事务：外层回滚（如登录失败）时仍留痕 */
@Service
public class AuditLogService {

    private static final int MAX_USERNAME = 64;
    private static final int MAX_DETAIL = 512;

    private final SysAuditLogMapper auditLogMapper;

    public AuditLogService(SysAuditLogMapper auditLogMapper) {
        this.auditLogMapper = auditLogMapper;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(Long merchantId, Long userId, String username, String action, String detail) {
        SysAuditLog entry = new SysAuditLog();
        entry.setMerchantId(merchantId);
        entry.setUserId(userId);
        entry.setUsername(truncate(username, MAX_USERNAME));
        entry.setAction(action);
        entry.setDetail(truncate(detail, MAX_DETAIL));
        entry.setCreatedAt(Instant.now());
        auditLogMapper.insert(entry);
    }

    private static String truncate(String value, int max) {
        if (value == null || value.length() <= max) {
            return value;
        }
        return value.substring(0, max);
    }
}
