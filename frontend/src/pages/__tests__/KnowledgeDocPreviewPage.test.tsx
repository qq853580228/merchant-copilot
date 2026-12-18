// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KnowledgeDocPreviewPage } from '../KnowledgeDocPreviewPage';

const mocks = vi.hoisted(() => ({
  getRagDocumentContent: vi.fn(),
}));

vi.mock('@/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/client')>();
  return {
    ...actual,
    getRagDocumentContent: mocks.getRagDocumentContent,
  };
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/knowledge/doc/7']}>
      <Routes>
        <Route path="/knowledge/doc/:id" element={<KnowledgeDocPreviewPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('KnowledgeDocPreviewPage', () => {
  it('加载成功：渲染 sourcePath 与纯文本内容', async () => {
    mocks.getRagDocumentContent.mockResolvedValue({
      sourcePath: 'policy.md',
      content: '退换货政策正文',
    });
    renderPage();

    expect(await screen.findByText('policy.md')).toBeInTheDocument();
    expect(screen.getByText('退换货政策正文')).toBeInTheDocument();
    expect(mocks.getRagDocumentContent).toHaveBeenCalledWith(7);
  });

  it('404/加载失败：显示「文档不存在或已删除」', async () => {
    mocks.getRagDocumentContent.mockRejectedValue(new Error('404'));
    renderPage();

    expect(await screen.findByText('文档不存在或已删除')).toBeInTheDocument();
  });
});
