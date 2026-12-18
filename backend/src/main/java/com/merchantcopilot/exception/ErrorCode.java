package com.merchantcopilot.exception;

import java.util.Arrays;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/** 数字错误码（PRODUCT_PLAN §1.9 冻结）：200 成功 / 10xxx 参数 / 20xxx 认证 / 40xxx 业务 / 50001 系统 */
public enum ErrorCode {
    SUCCESS(200, "SUCCESS"),
    PARAM_INVALID(10001, "PARAM_INVALID"),
    INVALID_CREDENTIALS(20001, "INVALID_CREDENTIALS"),
    ACCOUNT_LOCKED(20002, "ACCOUNT_LOCKED"),
    USER_DISABLED(20003, "USER_DISABLED"),
    CAPTCHA_EXPIRED(20004, "CAPTCHA_EXPIRED"),
    REFRESH_TOKEN_EXPIRED(20005, "REFRESH_TOKEN_EXPIRED"),
    INVALID_REFRESH_TOKEN(20006, "INVALID_REFRESH_TOKEN"),
    USER_NOT_FOUND(20007, "USER_NOT_FOUND"),
    INVALID_OLD_PASSWORD(20008, "INVALID_OLD_PASSWORD"),
    CAPTCHA_INVALID(20009, "CAPTCHA_INVALID"),
    USERNAME_TAKEN(20010, "USERNAME_TAKEN"),
    INVALID_EXCEL_FILE(20011, "INVALID_EXCEL_FILE"),
    IMPORT_NO_MERCHANT(20012, "IMPORT_NO_MERCHANT"),
    ALERT_RULE_NOT_FOUND(20013, "ALERT_RULE_NOT_FOUND"),
    AUTH_UNKNOWN(20999, "AUTH_UNKNOWN"),
    BUSINESS_ERROR(40001, "BUSINESS_ERROR"),
    INTERNAL_ERROR(50001, "INTERNAL_ERROR");

    private final int code;
    private final String name;

    ErrorCode(int code, String name) {
        this.code = code;
        this.name = name;
    }

    public int getCode() {
        return code;
    }

    public String getName() {
        return name;
    }

    /** AuthException 字符串码 → 数字码；未登记的兜底 AUTH_UNKNOWN（20999，仍在 20xxx 段） */
    public static ErrorCode fromAuthCode(String authCode) {
        return BY_AUTH_CODE.getOrDefault(authCode, AUTH_UNKNOWN);
    }

    private static final Map<String, ErrorCode> BY_AUTH_CODE = Arrays.stream(values())
            .collect(Collectors.toMap(ErrorCode::getName, Function.identity(), (a, b) -> a));
}
