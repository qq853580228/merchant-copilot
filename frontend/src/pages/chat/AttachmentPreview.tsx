import {
  CloseOutlined,
  DownloadOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons';
import { Button, Empty, Spin, Tooltip } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import { assetUrl } from '@/api/client';
import { AttachmentIcon } from '@/components/AttachmentIcon';
import type { MessageAttachment } from '@/types';

// react-pdf 基于 pdfjs 官方 worker 渲染，交由 Vite 作为静态资源打包
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const DOCX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** 预览缩放范围与步长（50% ~ 300%，每次 25%） */
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;

/** PDF 分批渲染：首屏只画前几页，滚动接近末尾时再按批追加，避免打开即绘制全部 canvas */
const PDF_PAGE_BATCH = 10;
const PDF_MAX_RENDERED_PAGES = 50;
/** 页宽跟随的尾部防抖时长：折叠/展开动画期间 ResizeObserver 高频触发，只在稳定后取宽 */
const RESIZE_SETTLE_MS = 150;

interface AttachmentPreviewProps {
  attachment: MessageAttachment;
  onClose: () => void;
}

type AttachmentLoad =
  | { ok: true; bytes: ArrayBuffer }
  | { ok: false; status: number };

/** 并发中的附件读取：StrictMode 下 effect 会执行两次，同 URL 合并为一次网络请求 */
const inflightLoads = new Map<string, Promise<AttachmentLoad>>();

/**
 * 读取附件字节。Response body 只能读一次，故共享解析结果而非 Response，
 * 两次 effect 消费同一份 ArrayBuffer（可重复读取）。
 */
function loadAttachment(url: string): Promise<AttachmentLoad> {
  const existing = inflightLoads.get(url);
  if (existing) return existing;
  const pending = fetch(url, { cache: 'force-cache' })
    .then(async (response): Promise<AttachmentLoad> =>
      response.ok
        ? { ok: true, bytes: await response.arrayBuffer() }
        : { ok: false, status: response.status },
    )
    .finally(() => {
      inflightLoads.delete(url);
    });
  inflightLoads.set(url, pending);
  return pending;
}

/**
 * 字节转 PDF Blob。必须显式带上 MIME：blob URL 响应的 Content-Type 由 blob.type
 * 决定，为空时响应没有任何头，pdfjs 的 _onHeadersReceived 拿到空字符串会构造
 * Headers([['', '']]) 抛 "Invalid name"，导致 react-pdf 渲染失败。
 */
function toPdfBlob(bytes: ArrayBuffer): Blob {
  return new Blob([bytes], { type: 'application/pdf' });
}

function isPdf(attachment: MessageAttachment): boolean {
  return attachment.contentType === 'application/pdf' || /\.pdf$/i.test(attachment.name);
}

function isDocx(attachment: MessageAttachment): boolean {
  return attachment.contentType === DOCX_CONTENT_TYPE || /\.docx$/i.test(attachment.name);
}

function formatBytes(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * 对话区右侧的附件预览面板：与 .chat-panel 同级挂在 .app-workspace 下，
 * 从右向左滑入并与对话区平分宽度（移动端占满全屏）。
 * PDF 用 react-pdf 原生渲染；Word 优先用后端 LibreOffice 转出的 PDF（排版保真），
 * 转换服务不可用时回退 mammoth 前端转 HTML；其余文档展示服务端提取的纯文本。
 */
export function AttachmentPreview({ attachment, onClose }: AttachmentPreviewProps) {
  const pdf = isPdf(attachment);
  const docx = isDocx(attachment);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageWidth, setPageWidth] = useState<number | undefined>(undefined);
  const [docHtml, setDocHtml] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  /** 入场/退场动画状态：挂载后再挂 is-open，驱动从右向左的滑入 */
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  /** 内容缩放比例（PDF 按页宽缩放，Word/文本按 CSS zoom） */
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  /** 已渲染到第几页（1-based 上限），滚动接近末尾时按批追加 */
  const [renderLimit, setRenderLimit] = useState(PDF_PAGE_BATCH);
  const closingRef = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  const pageSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // 同步全屏状态（Esc 退出由浏览器处理，按钮图标随之切换）
  useEffect(() => {
    const handleChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleChange);
    return () => document.removeEventListener('fullscreenchange', handleChange);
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

  /** 关闭时先播放滑出动画，动画结束再通知父级卸载 */
  const handleClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    // 全屏状态下先退出，保证滑出动画可见
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    window.setTimeout(() => onClose(), 300);
  }, [onClose]);

  // PDF 页宽跟随面板宽度，避免固定宽度溢出。
  // 侧栏折叠等动画期间 ResizeObserver 会逐帧触发，若每次都 setPageWidth，
  // 所有已挂载的 Page 会拿到新 width 并重绘 canvas —— 这里做尾部防抖，
  // 只在宽度稳定后更新一次；挂载时先同步取一次初始宽度。
  useEffect(() => {
    const element = bodyRef.current;
    if (!element) return;
    let settleTimer: number | undefined;
    const applyWidth = () => {
      const width = element.clientWidth - 32;
      if (width > 0) setPageWidth(Math.min(width, 960));
    };
    applyWidth();
    const observer = new ResizeObserver(() => {
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(applyWidth, RESIZE_SETTLE_MS);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.clearTimeout(settleTimer);
    };
  }, []);

  // 滚动接近已渲染页末尾时追加一批；到达页数/上限后停止观察
  useEffect(() => {
    const sentinel = pageSentinelRef.current;
    const maxPages = Math.min(numPages, PDF_MAX_RENDERED_PAGES);
    if (!sentinel || renderLimit >= maxPages) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        // 本批只追加一次，避免回调重入导致一次跳多批
        observer.disconnect();
        setRenderLimit((current) => Math.min(current + PDF_PAGE_BATCH, maxPages));
      },
      { root: bodyRef.current ?? null, rootMargin: '600px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [numPages, renderLimit]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setLoading(true);
    setError(null);
    setPdfUrl(null);
    setNumPages(0);
    setDocHtml(null);
    setText(null);
    setZoom(1);
    setRenderLimit(PDF_PAGE_BATCH);

    async function load() {
      try {
        if (pdf) {
          const result = await loadAttachment(assetUrl(attachment.url));
          if (!result.ok) throw new Error(`HTTP ${result.status}`);
          if (cancelled) return;
          objectUrl = URL.createObjectURL(toPdfBlob(result.bytes));
          setPdfUrl(objectUrl);
        } else if (docx) {
          // 优先走后端 LibreOffice 转出的 PDF（排版由 LibreOffice 还原，保真度高）；
          // 转换服务不可用（未装 LibreOffice 等）时回退前端 mammoth 转 HTML
          const preview = await loadAttachment(
            assetUrl(`/api/uploads/${attachment.id}/preview`),
          );
          if (preview.ok) {
            if (cancelled) return;
            objectUrl = URL.createObjectURL(toPdfBlob(preview.bytes));
            setPdfUrl(objectUrl);
          } else {
            const source = await loadAttachment(assetUrl(attachment.url));
            if (!source.ok) throw new Error(`HTTP ${source.status}`);
            if (cancelled) return;
            // 按需加载转换库，避免首屏打包体积受累
            const mammoth = await import('mammoth');
            const result = await mammoth.convertToHtml({ arrayBuffer: source.bytes });
            if (cancelled) return;
            setDocHtml(result.value);
          }
        } else {
          const result = await loadAttachment(assetUrl(`/api/uploads/${attachment.id}/text`));
          if (!result.ok) throw new Error(`HTTP ${result.status}`);
          if (cancelled) return;
          setText(new TextDecoder().decode(result.bytes));
        }
      } catch {
        if (!cancelled) setError('文件预览失败，请稍后重试或下载后查看。');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.id, attachment.url, pdf, docx]);

  const className = [
    'attachment-preview',
    entered && !closing ? 'is-open' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <aside className={className} ref={rootRef} aria-label={`预览 ${attachment.name}`}>
      <div className="attachment-preview-head">
        <span className="attachment-preview-icon">
          <AttachmentIcon name={attachment.name} />
        </span>
        <div className="attachment-preview-meta">
          <strong className="attachment-preview-name" title={attachment.name}>
            {attachment.name}
          </strong>
          <span className="attachment-preview-sub">{formatBytes(attachment.size)}</span>
        </div>
        <div className="attachment-preview-actions">
          <Tooltip title={`缩小（${Math.round(zoom * 100)}%）`}>
            <Button
              type="text"
              size="small"
              className="attachment-preview-action"
              icon={<ZoomOutOutlined />}
              disabled={zoom <= ZOOM_MIN}
              onClick={() =>
                setZoom((current) => Math.max(ZOOM_MIN, +(current - ZOOM_STEP).toFixed(2)))
              }
              aria-label="缩小"
            />
          </Tooltip>
          <Tooltip title={`放大（${Math.round(zoom * 100)}%）`}>
            <Button
              type="text"
              size="small"
              className="attachment-preview-action"
              icon={<ZoomInOutlined />}
              disabled={zoom >= ZOOM_MAX}
              onClick={() =>
                setZoom((current) => Math.min(ZOOM_MAX, +(current + ZOOM_STEP).toFixed(2)))
              }
              aria-label="放大"
            />
          </Tooltip>
          <Tooltip title={fullscreen ? '退出全屏' : '全屏'}>
            <Button
              type="text"
              size="small"
              className="attachment-preview-action"
              icon={fullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
              onClick={toggleFullscreen}
              aria-label={fullscreen ? '退出全屏' : '全屏'}
            />
          </Tooltip>
          <a
            className="attachment-preview-download"
            href={assetUrl(attachment.url)}
            download={attachment.name}
            title="下载原文件"
          >
            <DownloadOutlined />
          </a>
          <Button
            type="text"
            size="small"
            className="attachment-preview-close"
            icon={<CloseOutlined />}
            onClick={handleClose}
            aria-label="关闭预览"
          />
        </div>
      </div>
      <div className="attachment-preview-body" ref={bodyRef}>
        {loading && (
          <div className="attachment-preview-loading">
            <Spin />
          </div>
        )}
        {!loading && error && (
          <Empty description={error} image={Empty.PRESENTED_IMAGE_SIMPLE} />
        )}
        {!loading && !error && pdfUrl && (
          <>
            <Document
              file={pdfUrl}
              loading={
                <div className="attachment-preview-loading">
                  <Spin />
                </div>
              }
              onLoadSuccess={({ numPages: count }) => setNumPages(count)}
              error={
                <Empty
                  description="PDF 加载失败，可下载后查看。"
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                />
              }
            >
              {Array.from(
                { length: Math.min(numPages, renderLimit, PDF_MAX_RENDERED_PAGES) },
                (_, index) => index + 1,
              ).map((pageNumber) => (
                <Page
                  key={pageNumber}
                  pageNumber={pageNumber}
                  width={pageWidth === undefined ? undefined : Math.round(pageWidth * zoom)}
                  renderTextLayer={false}
                  renderAnnotationLayer={false}
                />
              ))}
            </Document>
            {/* 滚动到该哨兵附近时由 IntersectionObserver 追加下一批页面 */}
            {Math.min(numPages, renderLimit, PDF_MAX_RENDERED_PAGES) < numPages &&
              Math.min(numPages, renderLimit) < PDF_MAX_RENDERED_PAGES && (
                <div ref={pageSentinelRef} aria-hidden="true" />
              )}
          </>
        )}
        {!loading && !error && docx && docHtml !== null && (
          // 与 PDF 共用 react-pdf__Document / react-pdf__Page 容器，
          <div className="react-pdf__Document" style={{ zoom }}>
            <div
              className="react-pdf__Page attachment-preview-html"
              dangerouslySetInnerHTML={{ __html: docHtml }}
            />
          </div>
        )}
        {!loading && !error && !pdf && !docx && text !== null && (
          <pre className="attachment-preview-text" style={{ zoom }}>
            {text}
          </pre>
        )}
      </div>
    </aside>
  );
}
