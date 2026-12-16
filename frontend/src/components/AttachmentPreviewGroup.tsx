import { Image, type ImageProps } from 'antd';
import type { ReactNode } from 'react';

interface AttachmentPreviewGroupProps {
  children: ReactNode;
  /** 透传给 antd Image.PreviewGroup 的预览配置 */
  preview?: ImageProps['preview'];
}

/**
 * 附件图片预览分组：封装 antd Image.PreviewGroup，
 * 让输入区（Composer）与消息气泡（MessageBubble）的图片共用同一套分组预览行为。
 * 文档类附件不在此组件内渲染，仍由各自的文档入口处理。
 */
export function AttachmentPreviewGroup({ children, preview }: AttachmentPreviewGroupProps) {
  return <Image.PreviewGroup preview={preview}>{children}</Image.PreviewGroup>;
}
