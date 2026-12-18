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
  listRagDocuments: vi.fn(),
  deleteRagDocument: vi.fn(),
}));

vi.mock('@/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/client')>();
  return {
    ...actual,
    indexRagDocument: mocks.indexRagDocument,
    searchRag: mocks.searchRag,
    listRagDocuments: mocks.listRagDocuments,
    deleteRagDocument: mocks.deleteRagDocument,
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
  mocks.listRagDocuments.mockResolvedValue([]);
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

  it('文档列表：挂载时加载并渲染已入库文档', async () => {
    mocks.listRagDocuments.mockResolvedValue([
      { documentId: 1, sourcePath: 'policy.md', createTime: '2026-12-18T10:00:00' },
    ]);
    renderPage();

    expect(await screen.findByText('policy.md')).toBeInTheDocument();
    expect(screen.getByText('入库时间：2026-12-18 10:00')).toBeInTheDocument();
    expect(mocks.listRagDocuments).toHaveBeenCalledTimes(1);
  });

  it('文档标题：点击后 window.open 新页签打开预览', async () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    mocks.listRagDocuments.mockResolvedValue([
      { documentId: 7, sourcePath: 'demo.txt', createTime: '2026-12-18T10:00:00' },
    ]);
    renderPage();

    fireEvent.click(await screen.findByText('demo.txt'));

    expect(openSpy).toHaveBeenCalledWith('/knowledge/doc/7', '_blank');
    openSpy.mockRestore();
  });

  it('删除文档：确认后调 deleteRagDocument 并刷新列表', async () => {
    // 首次加载有 1 条，删除后刷新为空
    mocks.listRagDocuments
      .mockResolvedValueOnce([{ documentId: 7, sourcePath: 'demo.txt', createTime: '2026-12-18T10:00:00' }])
      .mockResolvedValueOnce([]);
    mocks.deleteRagDocument.mockResolvedValue(undefined);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: '删除' }));
    fireEvent.click(await screen.findByText('OK'));

    await waitFor(() => {
      expect(mocks.deleteRagDocument).toHaveBeenCalledWith(7);
    });
    await waitFor(() => {
      expect(mocks.listRagDocuments).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('暂无文档')).toBeInTheDocument();
  });
});
