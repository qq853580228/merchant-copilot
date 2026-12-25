package com.merchantcopilot.controller;

import com.merchantcopilot.dto.RegisterRequest;
import com.merchantcopilot.model.SysUser;
import com.merchantcopilot.persistence.SysRoleMapper;
import com.merchantcopilot.persistence.SysUserMapper;
import com.merchantcopilot.security.UserPrincipal;
import com.merchantcopilot.service.AuthService;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * T1.3 管理接口 + 真实 @PreAuthorize（契约见 PRODUCT_PLAN §1.5）：
 * 无 sys_user / sys_role 权限 → 403，有 → 200。
 */
// 独立 H2 库名（参照 AuthPasswordTest）；Boot 4.2 无 @AutoConfigureMockMvc，手动装配安全过滤链
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:t13_admin_user_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
@ActiveProfiles("test")
class AdminUserControllerTest {

    @Autowired
    private WebApplicationContext context;

    @Autowired
    @Qualifier("springSecurityFilterChain")
    private Filter springSecurityFilterChain;

    @Autowired
    private AuthService authService;

    @Autowired
    private SysUserMapper userMapper;

    @Autowired
    private SysRoleMapper roleMapper;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(springSecurityFilterChain)
                .build();
    }

    /** 以指定权限码注入登录态（spring-security-test 不可用，自实现） */
    private static RequestPostProcessor withAuthorities(String... codes) {
        return request -> {
            List<SimpleGrantedAuthority> granted = Arrays.stream(codes)
                    .map(SimpleGrantedAuthority::new)
                    .toList();
            UserPrincipal principal = new UserPrincipal(1L, "tester", null, granted);
            UsernamePasswordAuthenticationToken authentication =
                    new UsernamePasswordAuthenticationToken(principal, null, granted);
            SecurityContext context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(authentication);
            // SecurityConfig 指定 RequestAttributeSecurityContextRepository，键必须用其 DEFAULT_REQUEST_ATTR_NAME
            request.setAttribute(RequestAttributeSecurityContextRepository.DEFAULT_REQUEST_ATTR_NAME, context);
            return request;
        };
    }

    @Test
    void usersEndpointReturns200ForSysUser() throws Exception {
        mockMvc.perform(get("/api/admin/users")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isOk());
    }

    @Test
    void usersEndpointReturns403WithoutSysUser() throws Exception {
        mockMvc.perform(get("/api/admin/users")
                        .with(withAuthorities("biz_analytics", "ai_conversation")))
                .andExpect(status().isForbidden());
    }

    @Test
    void rolesEndpointRequiresSysRole() throws Exception {
        mockMvc.perform(get("/api/admin/roles")
                        .with(withAuthorities("sys_role")))
                .andExpect(status().isOk());

        // 只有 sys_user 不够：/roles 方法级要求 sys_role
        mockMvc.perform(get("/api/admin/roles")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isForbidden());
    }

    @Test
    void updateStatusTogglesStatus() throws Exception {
        authService.register(new RegisterRequest("t13_status_user", "pass123456", null, null, null, null));
        SysUser target = userMapper.findByUsername("t13_status_user");

        mockMvc.perform(put("/api/admin/users/{id}/status", target.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"enabled\":false}")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isOk());

        assertThat(userMapper.findById(target.getId()).getStatus()).isZero();
    }

    @Test
    void updateRolesReplacesRoleCodes() throws Exception {
        authService.register(new RegisterRequest("t13_role_user", "pass123456", null, null, null, null));
        SysUser target = userMapper.findByUsername("t13_role_user");

        mockMvc.perform(put("/api/admin/users/{id}/roles", target.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roleCodes\":[\"admin\"]}")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isOk());

        assertThat(roleMapper.findRoleCodesByUserId(target.getId())).containsExactly("admin");
    }

    @Test
    void updateRolesReturns403WithoutSysUser() throws Exception {
        mockMvc.perform(put("/api/admin/users/{id}/roles", 1L)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"roleCodes\":[\"operator\"]}")
                        .with(withAuthorities("ai_conversation")))
                .andExpect(status().isForbidden());
    }

    /** T3.5：管理员重置密码成功 */
    @Test
    void resetPasswordUpdatesHash() throws Exception {
        authService.register(new RegisterRequest("t35_reset_user", "pass123456", null, null, null, null));
        SysUser target = userMapper.findByUsername("t35_reset_user");

        mockMvc.perform(put("/api/admin/users/{id}/password", target.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"newpass789\"}")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isOk());

        assertThat(passwordEncoder.matches("newpass789",
                userMapper.findById(target.getId()).getPasswordHash())).isTrue();
    }

    /** T3.5：密码长度非法 → 400 */
    @Test
    void resetPasswordRejectsInvalidLength() throws Exception {
        authService.register(new RegisterRequest("t35_bad_pwd_user", "pass123456", null, null, null, null));
        SysUser target = userMapper.findByUsername("t35_bad_pwd_user");

        mockMvc.perform(put("/api/admin/users/{id}/password", target.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"123\"}")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isBadRequest());
    }

    /** T3.4：keyword（用户名 LIKE）与 status 组合过滤 */
    @Test
    void usersEndpointFiltersByKeywordAndStatus() throws Exception {
        authService.register(new RegisterRequest("t34_kw_user", "pass123456", null, null, null, null));

        String matched = mockMvc.perform(get("/api/admin/users").param("keyword", "t34_kw_user")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(matched).contains("t34_kw_user");

        String statusZero = mockMvc.perform(get("/api/admin/users")
                        .param("keyword", "t34_kw_user").param("status", "0")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(statusZero).doesNotContain("t34_kw_user");

        String statusOne = mockMvc.perform(get("/api/admin/users")
                        .param("keyword", "t34_kw_user").param("status", "1")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(statusOne).contains("t34_kw_user");
    }

    /** T3.4：createdFrom/createdTo 闭区间过滤 */
    @Test
    void usersEndpointFiltersByCreatedRange() throws Exception {
        authService.register(new RegisterRequest("t34_time_user", "pass123456", null, null, null, null));

        String inRange = mockMvc.perform(get("/api/admin/users")
                        .param("keyword", "t34_time_user")
                        .param("createdFrom", "2000-01-01 00:00:00")
                        .param("createdTo", "2100-01-01 00:00:00")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(inRange).contains("t34_time_user");

        String outOfRange = mockMvc.perform(get("/api/admin/users")
                        .param("keyword", "t34_time_user")
                        .param("createdFrom", "2100-01-01 00:00:00")
                        .with(withAuthorities("sys_user")))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(outOfRange).doesNotContain("t34_time_user");
    }
}
