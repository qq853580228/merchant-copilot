import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Message } from '@/types';
import { toast } from '@/utils/toast';
import { APP_NAME } from '@/constants/app';

interface UseShareImageExportParams {
  /** 预览内容 DOM：导出时以它为模板复制一份，保证图片与弹窗显示完全一致 */
  exportRef: RefObject<HTMLDivElement>;
  /** 预览弹窗是否打开（且有待导出内容）：打开即预生成图片 */
  previewOpen: boolean;
  /** 有回答正在生成：正文还在增长，预生成的图片会立刻过期，且转换会和流式渲染抢主线程 */
  streaming: boolean;
  /** 内容过多（图片体积/转换耗时会失控）：不再预生成，调用方也会禁用图片按钮 */
  imageDisabled: boolean;
  /** 勾选变化后失效图片缓存 */
  selectedMessageIds: Set<string>;
  /** 可分享消息变化后失效图片缓存 */
  shareableMessages: Message[];
}

/** iOS Safari 单张 canvas 面积上限约 16.7M 像素，超出只得到空白图或 toBlob 返回 null */
const MAX_CANVAS_AREA = 16_000_000;
const MOBILE_UA = /Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i;

/**
 * 分享图片导出：把预览弹窗里的内容原样转为 PNG，支持复制、系统分享与下载。
 * 预览打开时就在后台预生成图片（点击时图片已就绪），这样移动端点击仍在用户手势内，
 * 剪贴板写入与系统分享面板才不会被浏览器拒绝。
 */
export function useShareImageExport({
  exportRef,
  previewOpen,
  streaming,
  imageDisabled,
  selectedMessageIds,
  shareableMessages,
}: UseShareImageExportParams) {
  const [generating, setGenerating] = useState(false);

  /** 已生成的分享图片：关闭预览或分享内容变化后失效 */
  const shareImageBlobRef = useRef<Blob | null>(null);
  /** 正在转换中的任务：避免重复渲染 */
  const pendingRef = useRef<Promise<Blob> | null>(null);
  /** 内容版本号：失效后让仍在转换中的旧结果直接丢弃 */
  const versionRef = useRef(0);

  useEffect(() => {
    versionRef.current += 1;
    shareImageBlobRef.current = null;
    pendingRef.current = null;
  }, [previewOpen, selectedMessageIds, shareableMessages]);

  /** 生成（或复用）分享图片 Blob */
  const generateShareImageBlob = useCallback(async (): Promise<Blob> => {
    const cached = shareImageBlobRef.current;
    if (cached) return cached;
    const inflight = pendingRef.current;
    if (inflight) return inflight;

    const version = versionRef.current;
    const task = (async () => {
      // 弹窗刚打开时内容节点可能还没挂载，等一帧再取
      let node = exportRef.current;
      if (!node) {
        await new Promise((resolve) => window.requestAnimationFrame(resolve));
        node = exportRef.current;
      }
      if (!node) throw new Error('export node missing');
      // 关闭弹窗或内容变更后立即放弃，避免无效的克隆与转换继续占用主线程
      return captureShareImage(node, () => version !== versionRef.current);
    })();

    pendingRef.current = task;
    void task
      .catch(() => undefined)
      .finally(() => {
        if (pendingRef.current === task) pendingRef.current = null;
      });

    const blob = await task;
    if (version === versionRef.current) {
      shareImageBlobRef.current = blob;
    }
    return blob;
  }, [exportRef]);

  // 空闲时预生成：点击「复制图片 / 下载图片」时图片通常已就绪，同时避免和弹窗首帧、流式渲染抢主线程
  useEffect(() => {
    if (!previewOpen || streaming || imageDisabled) return;
    const run = () => {
      void generateShareImageBlob().catch(() => undefined);
    };
    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(run, { timeout: 1500 });
      return () => window.cancelIdleCallback(idleId);
    }
    const timer = window.setTimeout(run, 300);
    return () => window.clearTimeout(timer);
  }, [previewOpen, streaming, imageDisabled, generateShareImageBlob]);

  /** 复制分享图片：图片剪贴板 → 系统分享面板 → 保存文件，逐级降级 */
  async function handleCopyShareImage() {
    if (generating || imageDisabled) return;
    const ready = shareImageBlobRef.current;
    if (ready) {
      await deliverCopyImage(ready);
      return;
    }
    setGenerating(true);
    try {
      await deliverCopyImage(await generateShareImageBlob());
    } catch {
      toast.error('图片导出失败，请稍后重试');
    } finally {
      setGenerating(false);
    }
  }

  /** 下载分享图片：移动端优先走系统分享（存入相册），不支持时再保存文件 */
  async function handleDownloadShareImage() {
    if (generating || imageDisabled) return;
    const ready = shareImageBlobRef.current;
    if (ready) {
      await deliverDownloadImage(ready);
      return;
    }
    setGenerating(true);
    try {
      await deliverDownloadImage(await generateShareImageBlob());
    } catch {
      toast.error('图片导出失败，请稍后重试');
    } finally {
      setGenerating(false);
    }
  }

  return { handleCopyShareImage, handleDownloadShareImage };
}

/**
 * 把预览内容渲染为 PNG：复制弹窗里实际渲染的节点（同 DOM、同宽度）到视口外，
 * 再解除限高与滚动裁剪后转换，导出的图片与用户看到的预览一致。
 * `shouldAbort` 在每次等待后检查：弹窗已关闭或内容已变时立刻放弃，不再做克隆与转换。
 */
async function captureShareImage(node: HTMLElement, shouldAbort: () => boolean): Promise<Blob> {
  // 按需加载，避免图片导出依赖进入首屏包
  const { default: html2canvas } = await import('html2canvas');
  await document.fonts.ready;
  // 等待图片、图表与字体渲染完成
  await new Promise((resolve) =>
    window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)),
  );
  await new Promise((resolve) => window.setTimeout(resolve, 250));
  if (shouldAbort()) throw new Error('export aborted');

  // 等待气泡里的图片加载完成（最多 1.5s），否则导出的图片会缺图
  await waitForImages(node);
  if (shouldAbort()) throw new Error('export aborted');
  const sandbox = document.createElement('div');
  sandbox.className = 'share-export-sandbox';
  sandbox.style.width = `${Math.ceil(node.getBoundingClientRect().width)}px`;
  const clone = node.cloneNode(true) as HTMLElement;
  clone.classList.add('is-capturing');
  copyCanvasContents(node, clone);
  sandbox.appendChild(clone);
  document.body.appendChild(sandbox);

  try {
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    const width = sandbox.offsetWidth;
    const height = sandbox.offsetHeight;
    // 移动端 canvas 面积受限，按面积反推安全倍率，避免导出空白图
    const scale = Math.min(
      2,
      Math.max(1, Math.sqrt(MAX_CANVAS_AREA / Math.max(width * height, 1))),
    );
    const canvas = await html2canvas(sandbox, {
      backgroundColor: '#ffffff',
      scale,
      useCORS: true,
      logging: false,
    });
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('toBlob failed');
    return blob;
  } finally {
    sandbox.remove();
  }
}

/** 等待节点内图片加载完成，避免导出时缺图 */
async function waitForImages(node: HTMLElement) {
  const images = Array.from(node.querySelectorAll('img'));
  if (images.length === 0) return;
  const loaded = images.map((image) =>
    image.complete
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          const done = () => resolve();
          image.addEventListener('load', done, { once: true });
          image.addEventListener('error', done, { once: true });
        }),
  );
  await Promise.race([
    Promise.all(loaded),
    new Promise((resolve) => window.setTimeout(resolve, 1500)),
  ]);
}

/** cloneNode 不复制 canvas 位图，手动把原画布内容画到副本上（消息里的图表） */
function copyCanvasContents(source: HTMLElement, clone: HTMLElement) {
  const canvases = Array.from(source.querySelectorAll('canvas'));
  if (canvases.length === 0) return;
  const cloned = Array.from(clone.querySelectorAll('canvas'));
  canvases.forEach((canvas, index) => {
    const target = cloned[index];
    if (!target) return;
    target.width = canvas.width;
    target.height = canvas.height;
    target.getContext('2d')?.drawImage(canvas, 0, 0);
  });
}

/** 复制图片：写入图片剪贴板，不支持时降级为系统分享 / 保存 */
async function deliverCopyImage(blob: Blob) {
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
      throw new Error('clipboard unsupported');
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast.success('图片已复制');
    return;
  } catch {
    // 微信等内置浏览器不支持图片剪贴板，继续降级
  }
  if (await shareImageFile(blob)) return;
  saveImageFile(blob);
}

/** 下载图片：移动端 <a download> 常被拦截，优先拉起系统分享面板保存到相册 */
async function deliverDownloadImage(blob: Blob) {
  if (isMobileBrowser() && (await shareImageFile(blob))) return;
  saveImageFile(blob);
}

/** 通过系统分享面板分享图片；返回 false 表示当前浏览器不支持 */
async function shareImageFile(blob: Blob): Promise<boolean> {
  if (typeof File !== 'function' || typeof navigator.share !== 'function') return false;
  const file = new File([blob], shareFileName(), { type: 'image/png' });
  if (typeof navigator.canShare !== 'function' || !navigator.canShare({ files: [file] })) {
    return false;
  }
  try {
    await navigator.share({ files: [file], title: `${APP_NAME} 经营会话分享` });
    return true;
  } catch (error) {
    // 用户主动取消分享视为已处理，不再降级保存
    return error instanceof DOMException && error.name === 'AbortError';
  }
}

/** 保存图片：移动端下载常被拦截，改为打开图片由用户长按保存 */
function saveImageFile(blob: Blob) {
  const url = URL.createObjectURL(blob);
  if (isMobileBrowser()) {
    window.open(url, '_blank', 'noopener');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    toast.info('已打开图片，可长按保存');
    return;
  }
  const link = document.createElement('a');
  link.href = url;
  link.download = shareFileName();
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 立即 revoke 会让部分浏览器下载中断
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  toast.success('图片已保存');
}

function shareFileName() {
  return `${APP_NAME}-分享-${Date.now()}.png`;
}

/** 移动端（含微信等内置浏览器） */
function isMobileBrowser() {
  return typeof navigator !== 'undefined' && MOBILE_UA.test(navigator.userAgent);
}
