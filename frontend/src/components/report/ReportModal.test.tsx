// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportModal } from './ReportModal';
import { submitReport } from '@/api/client';

vi.mock('@/api/client', () => ({
  submitReport: vi.fn().mockResolvedValue(undefined),
}));

const submitReportMock = vi.mocked(submitReport);

describe('<ReportModal />', () => {
  beforeEach(() => {
    submitReportMock.mockClear();
  });

  it('未选分类时提交按钮禁用', () => {
    render(
      <ReportModal open onClose={vi.fn()} targetType="MESSAGE" targetId="m1" categories={['其他']} />,
    );
    // antd 会给两字中文按钮加字间距，可访问名是「提 交」
    expect(screen.getByRole('button', { name: /提\s*交/ })).toBeDisabled();
  });

  it('选择分类后提交携带完整举报内容', async () => {
    const onClose = vi.fn();
    render(
      <ReportModal
        open
        onClose={onClose}
        targetType="MESSAGE"
        targetId="m1"
        categories={['有害/不安全', '其他']}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: '有害/不安全' }));
    fireEvent.click(screen.getByRole('button', { name: /提\s*交/ }));

    await waitFor(() =>
      expect(submitReportMock).toHaveBeenCalledWith({
        targetType: 'MESSAGE',
        targetId: 'm1',
        category: '有害/不安全',
        detail: undefined,
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('对话级举报使用 CONVERSATION 目标', async () => {
    render(
      <ReportModal
        open
        onClose={vi.fn()}
        targetType="CONVERSATION"
        targetId="c1"
        title="反馈与举报"
        categories={['信息虚假']}
      />,
    );
    expect(screen.getByText('反馈与举报')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: '信息虚假' }));
    fireEvent.click(screen.getByRole('button', { name: /提\s*交/ }));

    await waitFor(() =>
      expect(submitReportMock).toHaveBeenCalledWith(
        expect.objectContaining({ targetType: 'CONVERSATION', targetId: 'c1' }),
      ),
    );
  });
});
