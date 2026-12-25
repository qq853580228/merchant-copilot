package com.merchantcopilot.controller;

import com.merchantcopilot.model.SysAuditLog;
import com.merchantcopilot.persistence.SysAuditLogMapper;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDateTime;
import java.util.List;

/** 审计日志查询（T3.2，admin）。与 AdminUserController 同权限域 sys_user */
@RestController
@RequestMapping("/api/admin/audit-logs")
@PreAuthorize("hasAuthority('sys_user')")
public class AdminAuditLogController {

    private static final int MAX_SIZE = 100;

    private final SysAuditLogMapper auditLogMapper;

    public AdminAuditLogController(SysAuditLogMapper auditLogMapper) {
        this.auditLogMapper = auditLogMapper;
    }

    @GetMapping
    public PageResult list(
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String keyword,

            @RequestParam(required = false)
            @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss")
            LocalDateTime createdFrom,

            @RequestParam(required = false)
            @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss")
            LocalDateTime createdTo) {

        int safeSize = Math.min(Math.max(size, 1), MAX_SIZE);
        int safePage = Math.max(page, 1);

        List<SysAuditLog> items = auditLogMapper.selectRecent(
                safeSize,
                (safePage - 1) * safeSize,
                keyword,
                createdFrom,
                createdTo
        );

        long total = auditLogMapper.countRecent(
                keyword,
                createdFrom,
                createdTo
        );

        return new PageResult(items, total, safePage, safeSize);
    }

    /** 与 AdminUserService.PageResult 同形：items + total + 当前页 */
    public record PageResult(
            List<SysAuditLog> items,
            long total,
            int page,
            int size
    ) {
    }
}
