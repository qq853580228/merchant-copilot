package com.merchantcopilot.ai;

/** 发送给多模态模型的图片内容 */
public record ModelImage(byte[] data, String contentType) {
}
