package com.merchantcopilot.rag.dto;

import jakarta.validation.constraints.NotBlank;

/** 文档入库请求：复用已有文本提取结果 */
public record IndexDocumentRequest(
        @NotBlank String sourcePath,
        @NotBlank String content) {
}