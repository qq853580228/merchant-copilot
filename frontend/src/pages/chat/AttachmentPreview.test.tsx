// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { StrictMode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AttachmentPreview } from './AttachmentPreview';
import type { MessageAttachment } from '@/types';

// jsdom 没有 Worker，模块顶层的 new PdfWorker() 会抛 ReferenceError
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?worker', () => ({
  default: class PdfWorkerStub {
    port = {};
  },
}));

// react-pdf 依赖 pdfjs worker 与 canvas，测试中用桩组件替代，只验证请求行为
vi.mock('react-pdf', async () => {
  const React = await import('react');
  return {
    pdfjs: { GlobalWorkerOptions: { workerSrc: '' } },
    Document: ({ children }: { children?: ReactNode }) =>
      React.createElement('div', { 'data-testid': 'pdf-document' }, children),
    Page: () => React.createElement('div'),
  };
});

const PDF_ATTACHMENT: MessageAttachment = {
  id: '11111111-1111-1111-1111-111111111111',
  url: '/api/uploads/11111111-1111-1111-1111-111111111111',
  name: '经营月报.pdf',
  contentType: 'application/pdf',
  size: 1024,
};

const DOCX_ATTACHMENT: MessageAttachment = {
  id: '22222222-2222-2222-2222-222222222222',
  url: '/api/uploads/22222222-2222-2222-2222-222222222222',
  name: '季度总结.docx',
  contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  size: 2048,
};

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

function okResponse(): Response {
  return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
}

function statusResponse(status: number): Response {
  return new Response('x', { status });
}

describe('<AttachmentPreview />', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const createdBlobs: Blob[] = [];

  beforeAll(() => {
    // jsdom 未实现 blob URL，PDF 分支会用到
    URL.createObjectURL = vi.fn((blob: Blob) => {
      createdBlobs.push(blob);
      return 'blob:attachment-preview-test';
    });
    URL.revokeObjectURL = vi.fn();
  });

  afterAll(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  beforeEach(() => {
    createdBlobs.length = 0;
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('PDF 附件只请求原文件一次，绝不请求 /preview（StrictMode 双执行 effect）', async () => {
    fetchMock.mockResolvedValue(okResponse());
    render(
      <StrictMode>
        <AttachmentPreview attachment={PDF_ATTACHMENT} onClose={vi.fn()} />
      </StrictMode>,
    );
    await screen.findByTestId('pdf-document');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(PDF_ATTACHMENT.url);
    // Blob 必须带 MIME：否则 blob URL 响应无 Content-Type，pdfjs 构造 Headers 抛 Invalid name
    expect(createdBlobs[0]?.type).toBe('application/pdf');
  });

  it('docx 附件优先请求 /preview，且只发一次', async () => {
    fetchMock.mockResolvedValue(okResponse());
    render(
      <StrictMode>
        <AttachmentPreview attachment={DOCX_ATTACHMENT} onClose={vi.fn()} />
      </StrictMode>,
    );
    await screen.findByTestId('pdf-document');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/preview$/);
    expect(createdBlobs[0]?.type).toBe('application/pdf');
  });

  it('preview 返回 503 时回退请求原文件，两个接口各只发一次', async () => {
    fetchMock.mockImplementation(async (input) =>
      String(input).endsWith('/preview') ? statusResponse(503) : statusResponse(503),
    );
    render(
      <StrictMode>
        <AttachmentPreview attachment={DOCX_ATTACHMENT} onClose={vi.fn()} />
      </StrictMode>,
    );
    await screen.findByText('文件预览失败，请稍后重试或下载后查看。');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls[0]).toMatch(/\/preview$/);
    expect(urls[1]).toBe(DOCX_ATTACHMENT.url);
  });
});
