import { useCallback, useEffect, useRef, useState } from 'react';
import type { MessageAttachment } from '@/types';
import { isDocx, isPdf } from './useAttachmentContent';

/** 预览缩放范围与步长（50% ~ 300%，每次 25%） */
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;

/**
 * 预览视图状态：内容缩放与全屏切换（含 fullscreenchange 同步）。
 * 附件切换时缩放归 1，触发条件与内容加载 effect 保持一致。
 */
export function useAttachmentView(attachment: MessageAttachment) {
  const pdf = isPdf(attachment);
  const docx = isDocx(attachment);
  /** 根节点：全屏请求的宿主 */
  const rootRef = useRef<HTMLElement>(null);
  /** 内容缩放比例（PDF 按页宽缩放，Word/文本按 CSS zoom） */
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);

  // 附件切换时重置缩放（与内容加载 effect 同一触发条件）
  useEffect(() => {
    setZoom(1);
  }, [attachment.id, attachment.url, pdf, docx]);

  // 同步全屏状态（Esc 退出由浏览器处理，按钮图标随之切换）
  useEffect(() => {
    const handleChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleChange);
    return () => document.removeEventListener('fullscreenchange', handleChange);
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((current) => Math.max(ZOOM_MIN, +(current - ZOOM_STEP).toFixed(2)));
  }, []);

  const zoomIn = useCallback(() => {
    setZoom((current) => Math.min(ZOOM_MAX, +(current + ZOOM_STEP).toFixed(2)));
  }, []);

  const toggleFullscreen = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void root.requestFullscreen().catch(() => undefined);
    }
  }, []);

  return {
    rootRef,
    zoom,
    fullscreen,
    canZoomOut: zoom > ZOOM_MIN,
    canZoomIn: zoom < ZOOM_MAX,
    zoomIn,
    zoomOut,
    toggleFullscreen,
  };
}
