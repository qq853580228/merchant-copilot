package com.merchantcopilot.controller;

import com.merchantcopilot.dto.ApiErrorResponse;
import com.merchantcopilot.dto.Envelope;
import com.merchantcopilot.exception.ErrorCode;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpResponse;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;

/**
 * 成功 JSON 响应统一包装为 {code:200, data, message:"OK"}（PRODUCT_PLAN §1.9）。
 * 不包装：null body、错误状态（含 /error）、非 JSON（SSE text/event-stream、文件下载）、错误信封本体。
 * SSE 事件 data 的信封在 ChatService/ChatStreamState 构造时包装。
 */
@RestControllerAdvice
public class EnvelopeAdvice implements ResponseBodyAdvice<Object> {

    @Override
    public boolean supports(MethodParameter returnType, Class<? extends HttpMessageConverter<?>> converterType) {
        return true;
    }

    @Override
    public Object beforeBodyWrite(Object body, MethodParameter returnType, MediaType selectedContentType,
            Class<? extends HttpMessageConverter<?>> selectedConverterType, ServerHttpRequest request,
            ServerHttpResponse response) {
        if (body == null || body instanceof ApiErrorResponse) {
            return body;
        }
        if (response instanceof ServletServerHttpResponse servletResponse
                && servletResponse.getServletResponse().getStatus() >= 400) {
            return body;
        }
        if (selectedContentType == null || !selectedContentType.includes(MediaType.APPLICATION_JSON)) {
            return body;
        }
        return new Envelope(ErrorCode.SUCCESS.getCode(), body, "OK");
    }
}
