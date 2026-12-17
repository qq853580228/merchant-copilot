// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App as AntApp } from 'antd';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowledgePage } from '../KnowledgePage';
import type { RagSearchHit } from '@/api/client';

const mocks = vi.hoisted(() => ({
  indexRagDocument: vi.fn(),
  searchRag: vi.fn(),
}));

vi.mock('@/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/client')>();
  return {
    ...actual,
    indexRagDocument: mocks.indexRagDocument,
    searchRag: mocks.searchRag,
  };
});

function renderPage() {
  return render(
    <AntApp>
      <KnowledgePage />
    </AntApp>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('KnowledgePage', () => {
  it('上传文件：读取文本后调 indexRagDocument 并展示入库结果', async () => {
    mocks.indexRagDocument.mockResolvedValue({ documentId: 42 });
    renderPage();

    const file = new File(['知识正文'], 'demo.txt', { type: 'text/plain' });
    Object.defineProperty(file, 'text', { value: async () => '知识正文' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(mocks.indexRagDocument).toHaveBeenCalledWith({
        sourcePath: 'demo.txt',
        content: '知识正文',
      });
    });
    expect(await screen.findByText(/已入库：demo\.txt（文档 #42）/)).toBeInTheDocument();
  });

  it('搜索：调 searchRag 并渲染命中片段', async () => {
    const hits: RagSearchHit[] = [
      {
        content: '退换货政策原文片段',
        documentId: 1,
        sourcePath: 'policy.md',
        chunkIndex: 0,
        score: 0.91,
      },
    ];
    mocks.searchRag.mockResolvedValue(hits);
    renderPage();

    const input = screen.getByPlaceholderText('输入问题检索知识库');
    await userEvent.type(input, '退货政策');
    fireEvent.click(screen.getByRole('button', { name: /搜索/ }));

    await waitFor(() => {
      expect(mocks.searchRag).toHaveBeenCalledWith('退货政策');
    });
    expect(await screen.findByText('policy.md')).toBeInTheDocument();
    expect(screen.getByText('退换货政策原文片段')).toBeInTheDocument();
    expect(screen.getByText('score 0.910')).toBeInTheDocument();
  });
});
