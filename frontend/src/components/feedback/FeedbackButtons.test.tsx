// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackButtons } from './FeedbackButtons';
import { submitFeedback } from '@/api/client';

vi.mock('@/api/client', () => ({
  submitFeedback: vi.fn().mockResolvedValue(undefined),
}));

const submitFeedbackMock = vi.mocked(submitFeedback);

describe('<FeedbackButtons />', () => {
  beforeEach(() => {
    submitFeedbackMock.mockClear();
  });

  it('点赞提交 liked=true，再次点击撤销为 liked=null', async () => {
    render(<FeedbackButtons messageId="m1" />);

    fireEvent.click(screen.getByLabelText('点赞'));
    await waitFor(() =>
      expect(submitFeedbackMock).toHaveBeenCalledWith({ messageId: 'm1', liked: true }),
    );
    expect(screen.getByLabelText('点赞')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByLabelText('点赞'));
    await waitFor(() =>
      expect(submitFeedbackMock).toHaveBeenCalledWith({ messageId: 'm1', liked: null }),
    );
    expect(screen.getByLabelText('点赞')).toHaveAttribute('aria-pressed', 'false');
  });

  it('提交失败时回滚选中态，不残留假成功', async () => {
    submitFeedbackMock.mockRejectedValueOnce(new Error('network'));
    render(<FeedbackButtons messageId="m2" />);

    fireEvent.click(screen.getByLabelText('点踩'));
    await waitFor(() =>
      expect(submitFeedbackMock).toHaveBeenCalledWith({ messageId: 'm2', liked: false }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText('点踩')).toHaveAttribute('aria-pressed', 'false'),
    );
  });

  it('disabled 时不发起请求', () => {
    render(<FeedbackButtons messageId="m3" disabled />);
    fireEvent.click(screen.getByLabelText('点赞'));
    expect(submitFeedbackMock).not.toHaveBeenCalled();
  });
});
