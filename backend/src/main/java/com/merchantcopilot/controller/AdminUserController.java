package com.merchantcopilot.controller;

import com.merchantcopilot.service.AdminUserService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * 平台用户管理接口（契约见 PRODUCT_PLAN §1.5）。
 * 类级要求 sys_user 权限；/roles 单独要求 sys_role。
 */
@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasAuthority('sys_user')")
public class AdminUserController {

    private final AdminUserService adminUserService;

    public AdminUserController(AdminUserService adminUserService) {
        this.adminUserService = adminUserService;
    }

    @GetMapping("/users")
    public AdminUserService.PageResult users(@RequestParam(defaultValue = "1") int page,
                                             @RequestParam(defaultValue = "20") int size,
                                             @RequestParam(required = false) String keyword,
                                             @RequestParam(required = false) String role,
                                             @RequestParam(required = false) Integer status,
                                             @RequestParam(required = false) String createdFrom,
                                             @RequestParam(required = false) String createdTo) {
        return adminUserService.page(page, size, keyword, role, status, createdFrom, createdTo);
    }

    @PutMapping("/users/{id}/roles")
    public void updateRoles(@PathVariable Long id, @RequestBody RolesRequest request) {
        adminUserService.updateRoles(id, request.roleCodes());
    }

    @PutMapping("/users/{id}/status")
    public void updateStatus(@PathVariable Long id, @RequestBody StatusRequest request) {
        adminUserService.updateStatus(id, request.enabled());
    }

    /** T3.5 管理员重置密码。 */
    @PutMapping("/users/{id}/password")
    public void resetPassword(@PathVariable Long id, @Valid @RequestBody PasswordRequest request) {
        adminUserService.resetPassword(id, request.password());
    }

    @GetMapping("/roles")
    @PreAuthorize("hasAuthority('sys_role')")
    public List<Map<String, Object>> roles() {
        return adminUserService.listRoles();
    }

    public record RolesRequest(List<String> roleCodes) {
    }

    public record StatusRequest(boolean enabled) {
    }

    public record PasswordRequest(
            @Size(min = 6, max = 20, message = "密码长度需在 6-20 之间") String password) {
    }
}
