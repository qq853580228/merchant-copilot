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
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';
import { assetUrl } from '@/api/client';
import { AttachmentIcon } from '@/components/AttachmentIcon';
import type { MessageAttachment } from '@/types';
import { useAttachmentContent } from './useAttachmentContent';
import { useAttachmentView } from './useAttachmentView';

// react-pdf 基于 pdfjs 官方 worker 渲染；PageOne 对 .mjs 回 octet-stream 导致
// module worker MIME 校验失败，改用 Vite ?worker 打包（产物为 .js）绕开
pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();

interface AttachmentPreviewProps {
  attachment: MessageAttachment;
  onClose: () => void;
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
  const { rootRef, zoom, fullscreen, canZoomIn, canZoomOut, zoomIn, zoomOut, toggleFullscreen } =
    useAttachmentView(attachment);
  const {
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
  } = useAttachmentContent(attachment);

  /** 入场/退场动画状态：挂载后再挂 is-open，驱动从右向左的滑入 */
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(raf);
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
              disabled={!canZoomOut}
              onClick={zoomOut}
              aria-label="缩小"
            />
          </Tooltip>
          <Tooltip title={`放大（${Math.round(zoom * 100)}%）`}>
            <Button
              type="text"
              size="small"
              className="attachment-preview-action"
              icon={<ZoomInOutlined />}
              disabled={!canZoomIn}
              onClick={zoomIn}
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
              {Array.from({ length: renderedPages }, (_, index) => index + 1).map(
                (pageNumber) => (
                  <Page
                    key={pageNumber}
                    pageNumber={pageNumber}
                    width={pageWidth === undefined ? undefined : Math.round(pageWidth * zoom)}
                    renderTextLayer={false}
                    renderAnnotationLayer={false}
                  />
                ),
              )}
            </Document>
            {/* 滚动到该哨兵附近时由 IntersectionObserver 追加下一批页面 */}
            {hasMorePages && <div ref={pageSentinelRef} aria-hidden="true" />}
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
