import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Message } from '@/types';
import { toast } from '@/utils/toast';
import { APP_NAME } from '@/constants/app';

interface UseShareImageExportParams {
  /** 离屏渲染分享内容的容器 */
  exportRef: RefObject<HTMLDivElement>;
  /** 勾选变化后失效图片缓存 */
  selectedMessageIds: Set<string>;
  /** 可分享消息变化后失效图片缓存 */
  shareableMessages: Message[];
}

/**
 * 分享图片导出：把离屏分享卡片渲染为 PNG，支持复制到剪贴板与下载。
 * 预览是普通 HTML，只有点击「复制图片 / 下载图片」才真正转换。
 */
export function useShareImageExport({
  exportRef,
  selectedMessageIds,
  shareableMessages,
}: UseShareImageExportParams) {
  const [generating, setGenerating] = useState(false);

  /**
   * 已生成的分享图片缓存：预览是普通 HTML，只有点击复制/下载才转换成图片；
   * 同一批内容重复操作时复用缓存，勾选或消息变化后失效。
   */
  const shareImageBlobRef = useRef<Blob | null>(null);
  useEffect(() => {
    shareImageBlobRef.current = null;
  }, [selectedMessageIds, shareableMessages]);

  /**
   * 把离屏分享卡片渲染为 PNG Blob。
   * 预览弹窗始终展示普通 HTML，只有点击「复制图片 / 下载图片」才走到这里做转换。
   */
  async function generateShareImageBlob(): Promise<Blob> {
    const cached = shareImageBlobRef.current;
    if (cached) return cached;

    const node = exportRef.current;
    if (!node) throw new Error('export node missing');

    // 按需加载，避免图片导出依赖进入首屏包
    const { default: html2canvas } = await import('html2canvas');
    await document.fonts.ready;
    // 等待离屏节点完成布局、图片与图表渲染
    await new Promise((resolve) =>
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)),
    );
    await new Promise((resolve) => window.setTimeout(resolve, 400));

    const canvas = await html2canvas(node, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
      logging: false,
    });
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('toBlob failed');

    shareImageBlobRef.current = blob;
    return blob;
  }

  /** 复制分享图片：转换成功后写入剪贴板，不支持图片剪贴板时降级为下载 */
  async function handleCopyShareImage() {
    if (generating) return;
    setGenerating(true);
    try {
      const blob = await generateShareImageBlob();
      try {
        if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
          throw new Error('clipboard unsupported');
        }
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast.success('图片已复制');
      } catch {
        downloadShareImage(blob);
        toast.success('图片已保存');
      }
    } catch {
      toast.error('图片导出失败，请稍后重试');
    } finally {
      setGenerating(false);
    }
  }

  /** 下载分享图片：转换成功后直接保存 PNG */
  async function handleDownloadShareImage() {
    if (generating) return;
    setGenerating(true);
    try {
      const blob = await generateShareImageBlob();
      downloadShareImage(blob);
      toast.success('图片已保存');
    } catch {
      toast.error('图片导出失败，请稍后重试');
    } finally {
      setGenerating(false);
    }
  }

  return { handleCopyShareImage, handleDownloadShareImage };
}

function downloadShareImage(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${APP_NAME}-分享-${Date.now()}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
