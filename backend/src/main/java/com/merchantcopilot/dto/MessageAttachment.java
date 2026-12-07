package com.merchantcopilot.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;

/** 消息附件元数据，持久化到 ai_message.attachments (JSON) */
public record MessageAttachment(String id, String url, String name, String contentType, long size, String kind) {

    public static final String KIND_IMAGE = "image";
    public static final String KIND_DOCUMENT = "document";

    /** 兼容旧版只有图片的 5 参数构造 */
    public MessageAttachment(String id, String url, String name, String contentType, long size) {
        this(id, url, name, contentType, size, KIND_IMAGE);
    }

    /** 旧数据没有 kind 字段时按图片处理 */
    @JsonIgnore
    public boolean isImage() {
        return !KIND_DOCUMENT.equals(kind);
    }

    @JsonIgnore
    public boolean isDocument() {
        return KIND_DOCUMENT.equals(kind);
    }
}
