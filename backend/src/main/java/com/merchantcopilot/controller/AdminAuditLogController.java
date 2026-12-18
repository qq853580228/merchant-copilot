package com.merchantcopilot.controller;

import com.merchantcopilot.model.SysAuditLog;
import com.merchantcopilot.persistence.SysAuditLogMapper;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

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
    public List<SysAuditLog> list(@RequestParam(defaultValue = "0") int page,
                                  @RequestParam(defaultValue = "20") int size,
                                  @RequestParam(required = false) String keyword,
                                  @RequestParam(required = false) String createdFrom,
                                  @RequestParam(required = false) String createdTo) {
        int safeSize = Math.min(Math.max(size, 1), MAX_SIZE);
        int safePage = Math.max(page, 0);
        return auditLogMapper.selectRecent(safeSize, safePage * safeSize, keyword, createdFrom, createdTo);
    }
}
