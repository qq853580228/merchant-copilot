import { useEffect, useRef, useState } from 'react';
import { assetUrl } from '@/api/client';
import type { MessageAttachment } from '@/types';

const DOCX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** PDF 分批渲染：首屏只画前几页，滚动接近末尾时再按批追加，避免打开即绘制全部 canvas */
const PDF_PAGE_BATCH = 10;
const PDF_MAX_RENDERED_PAGES = 50;
/** 页宽跟随的尾部防抖时长：折叠/展开动画期间 ResizeObserver 高频触发，只在稳定后取宽 */
const RESIZE_SETTLE_MS = 150;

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

export function isPdf(attachment: MessageAttachment): boolean {
  return attachment.contentType === 'application/pdf' || /\.pdf$/i.test(attachment.name);
}

export function isDocx(attachment: MessageAttachment): boolean {
  return attachment.contentType === DOCX_CONTENT_TYPE || /\.docx$/i.test(attachment.name);
}

/**
 * 附件内容加载：读取字节并产出可渲染内容（PDF blob URL / mammoth HTML / 纯文本），
 * 附带 PDF 页宽跟随与分批渲染进度。卸载或附件切换时撤销 blob URL。
 */
export function useAttachmentContent(attachment: MessageAttachment) {
  const pdf = isPdf(attachment);
  const docx = isDocx(attachment);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageWidth, setPageWidth] = useState<number | undefined>(undefined);
  const [docHtml, setDocHtml] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  /** 已渲染到第几页（1-based 上限），滚动接近末尾时按批追加 */
  const [renderLimit, setRenderLimit] = useState(PDF_PAGE_BATCH);
  const bodyRef = useRef<HTMLDivElement>(null);
  const pageSentinelRef = useRef<HTMLDivElement>(null);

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

  /** 本次实际渲染到的页数（分页数组长度） */
  const maxPages = Math.min(numPages, PDF_MAX_RENDERED_PAGES);
  const renderedPages = Math.min(renderLimit, maxPages);
  /** 还有未渲染页时才挂哨兵，与分批 observer 的启用条件一致 */
  const hasMorePages = renderedPages < maxPages;

  return {
    pdf,
    docx,
    loading,
    error,
    pdfUrl,
    setNumPages,
    docHtml,
    text,
    renderedPages,
    hasMorePages,
    pageWidth,
    bodyRef,
    pageSentinelRef,
  };
}
