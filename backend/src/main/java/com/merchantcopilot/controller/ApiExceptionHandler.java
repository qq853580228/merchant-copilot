package com.merchantcopilot.controller;

import com.merchantcopilot.dto.ApiErrorResponse;
import com.merchantcopilot.exception.AuthException;
import com.merchantcopilot.exception.ChatRequestException;
import com.merchantcopilot.exception.ConversationNotFoundException;
import com.merchantcopilot.exception.ErrorCode;
import com.merchantcopilot.exception.RateLimitExceededException;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(ConversationNotFoundException.class)
    public ResponseEntity<ApiErrorResponse> handleNotFound(ConversationNotFoundException exception,
            HttpServletRequest request) {
        return response(HttpStatus.NOT_FOUND, ErrorCode.BUSINESS_ERROR, exception.getMessage(), request);
    }

    @ExceptionHandler(ChatRequestException.class)
    public ResponseEntity<ApiErrorResponse> handleChatRequest(ChatRequestException exception,
            HttpServletRequest request) {
        return response(HttpStatus.BAD_REQUEST, ErrorCode.PARAM_INVALID, exception.getMessage(), request);
    }

    @ExceptionHandler(AuthException.class)
    public ResponseEntity<ApiErrorResponse> handleAuth(AuthException exception,
            HttpServletRequest request) {
        return response(exception.getStatus(), ErrorCode.fromAuthCode(exception.getCode()),
                exception.getMessage(), request);
    }

    @ExceptionHandler(RateLimitExceededException.class)
    public ResponseEntity<ApiErrorResponse> handleRateLimit(RateLimitExceededException exception,
            HttpServletRequest request) {
        return response(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.BUSINESS_ERROR, exception.getMessage(), request);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiErrorResponse> handleValidation(MethodArgumentNotValidException exception,
            HttpServletRequest request) {
        String message = exception.getBindingResult().getFieldErrors().stream()
                .findFirst()
                .map(error -> error.getDefaultMessage() == null ? "请求参数不合法" : error.getDefaultMessage())
                .orElse("请求参数不合法");
        return response(HttpStatus.BAD_REQUEST, ErrorCode.PARAM_INVALID, message, request);
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiErrorResponse> handleUploadTooLarge(MaxUploadSizeExceededException exception,
            HttpServletRequest request) {
        return response(HttpStatus.BAD_REQUEST, ErrorCode.PARAM_INVALID, "文件大小超出限制（图片 5MB，文档 15MB）", request);
    }

    /** multipart 解析失败（非 xlsx 内容、边界异常等）；比 MaxUploadSizeExceededException 父类更泛，具体类优先命中 */
    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<ApiErrorResponse> handleMultipart(MultipartException exception,
            HttpServletRequest request) {
        return response(HttpStatus.BAD_REQUEST, ErrorCode.PARAM_INVALID, "文件解析失败，请上传有效的 Excel 文件", request);
    }

    /** 请求缺少 @RequestParam("file") 部分，否则会落入兜底 handler 变成 500 */
    @ExceptionHandler(MissingServletRequestPartException.class)
    public ResponseEntity<ApiErrorResponse> handleMissingPart(MissingServletRequestPartException exception,
            HttpServletRequest request) {
        return response(HttpStatus.BAD_REQUEST, ErrorCode.PARAM_INVALID, "缺少文件参数 file", request);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiErrorResponse> handleUnreadable(HttpMessageNotReadableException exception,
            HttpServletRequest request) {
        return response(HttpStatus.BAD_REQUEST, ErrorCode.PARAM_INVALID, "请求体不是有效的 JSON", request);
    }

    /**
     * 透传给 Spring Security 的 ExceptionTranslationFilter：匿名访问受保护资源返回 401，
     * 已认证但无权限返回 403。若在此处捕获会绕过过滤器，导致全部变成 500。
     */
    @ExceptionHandler(AccessDeniedException.class)
    public void handleAccessDenied(AccessDeniedException exception) throws AccessDeniedException {
        throw exception;
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiErrorResponse> handleUnexpected(Exception exception, HttpServletRequest request) {
        log.error("Unhandled API error on {} ({})", request.getRequestURI(),
                exception.getClass().getSimpleName(), exception);
        return response(HttpStatus.INTERNAL_SERVER_ERROR, ErrorCode.INTERNAL_ERROR, "服务暂时不可用", request);
    }

    private static ResponseEntity<ApiErrorResponse> response(HttpStatus status, ErrorCode errorCode, String message,
            HttpServletRequest request) {
        return ResponseEntity.status(status)
                .contentType(MediaType.APPLICATION_JSON)
                .body(new ApiErrorResponse(errorCode.getCode(), null, message, status.value(),
                        request.getRequestURI()));
    }
}
