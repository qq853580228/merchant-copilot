package com.merchantcopilot.service;

import com.merchantcopilot.config.AuthProperties;
import com.merchantcopilot.model.SysUser;
import com.merchantcopilot.persistence.SysRoleMapper;
import com.merchantcopilot.persistence.SysUserMapper;
import com.merchantcopilot.persistence.SysUserRoleMapper;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.Instant;

/** dev 环境启动时确保存在 admin/666666 管理员账号（prod 通过 seed.enabled=false 关闭） */
@Component
public class AdminDataSeeder implements ApplicationRunner {

    private static final String ADMIN_ROLE_CODE = "admin";

    private final SysUserMapper userMapper;
    private final SysRoleMapper roleMapper;
    private final SysUserRoleMapper userRoleMapper;
    private final PasswordEncoder passwordEncoder;
    private final AuthProperties authProperties;

    public AdminDataSeeder(SysUserMapper userMapper,
                           SysRoleMapper roleMapper,
                           SysUserRoleMapper userRoleMapper,
                           PasswordEncoder passwordEncoder,
                           AuthProperties authProperties) {
        this.userMapper = userMapper;
        this.roleMapper = roleMapper;
        this.userRoleMapper = userRoleMapper;
        this.passwordEncoder = passwordEncoder;
        this.authProperties = authProperties;
    }

    @Override
    public void run(ApplicationArguments args) {
        AuthProperties.Seed seed = authProperties.getSeed();
        if (!seed.isEnabled()) {
            return;
        }
        Instant now = Instant.now();
        String hash = passwordEncoder.encode(seed.getAdminPassword());

        SysUser admin = userMapper.findByUsername(seed.getAdminUsername());
        if (admin == null) {
            admin = new SysUser();
            admin.setUsername(seed.getAdminUsername());
            admin.setPasswordHash(hash);
            admin.setNickname("系统管理员");
            admin.setStatus(1);
            admin.setDeleted(0);
            // 归属演示商户 1（PRODUCT_PLAN 1.3；存量行由 V9/回填补为 1）
            admin.setMerchantId(1L);
            admin.setCreatedAt(now);
            admin.setUpdatedAt(now);
            userMapper.insert(admin);
        } else {
            userMapper.updatePassword(admin.getId(), hash, now);
        }

        Long adminRoleId = roleMapper.findIdByCode(ADMIN_ROLE_CODE);
        if (adminRoleId != null && userRoleMapper.countByUserAndRole(admin.getId(), adminRoleId) == 0) {
            userRoleMapper.insert(admin.getId(), adminRoleId);
        }
    }
}
