package com.merchantcopilot.service;

import com.merchantcopilot.dto.MessageAttachment;

/**
 * 已校验并读取内容的附件：图片携带原始字节，文档携带提取出的文本。
 */
public record ResolvedAttachment(MessageAttachment metadata, byte[] data, String text) {

    public boolean isImage() {
        return metadata.isImage();
    }

    public boolean isDocument() {
        return metadata.isDocument();
    }
}
