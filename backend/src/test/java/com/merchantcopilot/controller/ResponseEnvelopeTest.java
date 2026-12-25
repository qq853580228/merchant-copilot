package com.merchantcopilot.controller;

import com.merchantcopilot.dto.LoginResponse;
import com.merchantcopilot.dto.RegisterRequest;
import com.merchantcopilot.service.AuthService;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** T4.1 统一响应信封（PRODUCT_PLAN §1.9）：成功 200 信封 / 错密码 20001 / 校验失败 10001 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:t41_envelope_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
@ActiveProfiles("test")
class ResponseEnvelopeTest {

    @Autowired
    private WebApplicationContext context;

    @Autowired
    @Qualifier("springSecurityFilterChain")
    private Filter springSecurityFilterChain;

    @Autowired
    private AuthService authService;

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc = MockMvcBuilders.webAppContextSetup(context)
                .addFilters(springSecurityFilterChain)
                .build();
    }

    /** 每次注册新用户，避免用户名冲突（同库多测试方法） */
    private String registerUser() {
        String username = "env" + (System.nanoTime() % 1_000_000_000L);
        authService.register(new RegisterRequest(username, "pass1234", null, "id", "1234", null));
        return username;
    }

    @Test
    void successResponseWrappedInEnvelope() throws Exception {
        String username = registerUser();
        LoginResponse login = authService.login(
                new com.merchantcopilot.dto.LoginRequest(username, "pass1234", "id", "1234"));

        mockMvc.perform(get("/api/auth/profile")
                        .header("Authorization", "Bearer " + login.accessToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(200))
                .andExpect(jsonPath("$.message").value("OK"))
                .andExpect(jsonPath("$.data").exists());
    }

    @Test
    void wrongPasswordReturns20001() throws Exception {
        String username = registerUser();

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"" + username + "\",\"password\":\"wrong-pass\","
                                + "\"captchaId\":\"x\",\"captchaCode\":\"1234\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(20001))
                .andExpect(jsonPath("$.data").value(nullValue()))
                .andExpect(jsonPath("$.message").value("用户名或密码错误"));
    }

    @Test
    void validationFailureReturns10001() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(10001))
                .andExpect(jsonPath("$.data").value(nullValue()))
                .andExpect(jsonPath("$.message").isNotEmpty());
    }
}
