package com.merchantcopilot.service;

import com.merchantcopilot.model.SysUser;
import com.merchantcopilot.persistence.SysRoleMapper;
import com.merchantcopilot.persistence.SysUserMapper;
import com.merchantcopilot.persistence.SysUserRoleMapper;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class AdminUserService {

    private final SysUserMapper userMapper;
    private final SysRoleMapper roleMapper;
    private final SysUserRoleMapper userRoleMapper;
    private final PasswordEncoder passwordEncoder;

    public AdminUserService(SysUserMapper userMapper,
                            SysRoleMapper roleMapper,
                            SysUserRoleMapper userRoleMapper,
                            PasswordEncoder passwordEncoder) {
        this.userMapper = userMapper;
        this.roleMapper = roleMapper;
        this.userRoleMapper = userRoleMapper;
        this.passwordEncoder = passwordEncoder;
    }

    public PageResult page(int page, int size, String keyword, String role, Integer status,
                           String createdFrom, String createdTo) {
        int safePage = Math.max(page, 1);
        int safeSize = size > 0 ? size : 20;
        List<SysUser> users = userMapper.selectPage(safeSize, (safePage - 1) * safeSize,
                keyword, role, status, createdFrom, createdTo);
        List<AdminUserItem> items = users.stream()
                .map(u -> new AdminUserItem(u.getId(), u.getUsername(), u.getNickname(), u.getStatus(),
                        roleMapper.findRoleCodesByUserId(u.getId()), u.getCreatedAt(), u.getUpdatedAt()))
                .toList();
        return new PageResult(items,
                userMapper.countFiltered(keyword, role, status, createdFrom, createdTo), safePage, safeSize);
    }

    public List<Map<String, Object>> listRoles() {
        return roleMapper.findAllRoles();
    }

    public void updateRoles(Long userId, List<String> roleCodes) {
        requireUser(userId);
        if (roleCodes == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "roleCodes required");
        }
        Set<String> uniqueCodes = new LinkedHashSet<>(roleCodes);
        List<Long> roleIds = new ArrayList<>();
        for (String code : uniqueCodes) {
            Long roleId = roleMapper.findIdByCode(code);
            if (roleId == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "unknown role: " + code);
            }
            roleIds.add(roleId);
        }
        userMapper.deleteRolesByUserId(userId);
        for (Long roleId : roleIds) {
            userRoleMapper.insert(userId, roleId);
        }
        userMapper.touchUpdatedAt(userId, Instant.now());
    }

    public void updateStatus(Long userId, boolean enabled) {
        requireUser(userId);
        userMapper.updateStatus(userId, enabled ? 1 : 0, Instant.now());
    }

    /** T3.5 管理员重置密码：编码后走既有 updatePassword（含 updated_at）。 */
    public void resetPassword(Long userId, String rawPassword) {
        requireUser(userId);
        if (rawPassword == null || rawPassword.length() < 6 || rawPassword.length() > 20) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "password length must be 6-20");
        }
        userMapper.updatePassword(userId, passwordEncoder.encode(rawPassword), Instant.now());
    }

    private void requireUser(Long userId) {
        if (userMapper.findById(userId) == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "user not found");
        }
    }

    public record AdminUserItem(Long id, String username, String nickname, Integer status, List<String> roles,
                                Instant createdAt, Instant updatedAt) {
    }

    public record PageResult(List<AdminUserItem> items, long total, int page, int size) {
    }
}
