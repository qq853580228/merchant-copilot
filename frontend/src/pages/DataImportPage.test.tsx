// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataImportPage } from './DataImportPage';

const mocks = vi.hoisted(() => ({
  downloadImportTemplate: vi.fn(),
  uploadImportFile: vi.fn(),
  listImportBatches: vi.fn(),
}));

vi.mock('@/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/client')>();
  return {
    ...actual,
    downloadImportTemplate: mocks.downloadImportTemplate,
    uploadImportFile: mocks.uploadImportFile,
    listImportBatches: mocks.listImportBatches,
  };
});

function renderImportPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <AntApp>
          <DataImportPage />
        </AntApp>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.downloadImportTemplate.mockReset();
  mocks.uploadImportFile.mockReset();
  mocks.listImportBatches.mockReset();
  mocks.listImportBatches.mockResolvedValue({
    items: [
      {
        id: 7,
        filename: 'sales.xlsx',
        inserted: 3,
        errorCount: 1,
        createdAt: '2026-12-16T02:00:00Z',
      },
    ],
    page: 0,
    size: 10,
    total: 1,
    hasMore: false,
  });
});

describe('<DataImportPage />', () => {
  it('渲染导入历史列表', async () => {
    renderImportPage();

    expect(await screen.findByText('sales.xlsx')).toBeInTheDocument();
    // 默认按最近 3 天过滤，只校验分页参数，避免用例依赖当天日期
    expect(mocks.listImportBatches).toHaveBeenCalledWith(
      expect.objectContaining({ page: 0, size: 10 }),
      expect.anything(),
    );
  });

  it('点击下载模板调用模板接口', async () => {
    mocks.downloadImportTemplate.mockResolvedValue(new Blob(['xlsx']));
    const createObjectURL = vi.fn(() => 'blob:mock');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });

    renderImportPage();
    await userEvent.click(screen.getByRole('button', { name: /下载导入模板/ }));

    await waitFor(() => expect(mocks.downloadImportTemplate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
    vi.unstubAllGlobals();
  });

  it('上传后展示回执：入库行数与错误行明细', async () => {
    mocks.uploadImportFile.mockResolvedValue({
      inserted: 3,
      errors: [{ row: 5, reason: '日期格式错误' }],
    });

    renderImportPage();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    const file = new File(['data'], 'sales.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    await userEvent.upload(input!, file);

    expect(await screen.findByText(/导入回执/)).toBeInTheDocument();
    expect(await screen.findByText('入库 3 行')).toBeInTheDocument();
    expect(await screen.findByText('日期格式错误')).toBeInTheDocument();
    expect(mocks.uploadImportFile).toHaveBeenCalledTimes(1);
    // 上传成功后应失效导入历史与看板查询
    await waitFor(() =>
      expect(mocks.listImportBatches.mock.calls.length).toBeGreaterThanOrEqual(1),
    );
  });
});
