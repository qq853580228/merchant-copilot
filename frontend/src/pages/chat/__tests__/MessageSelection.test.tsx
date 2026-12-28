// @vitest-environment jsdom
import { useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { MessageList } from '@/components/MessageList';
import type { Message } from '@/types';
import { buildMessageDisplayItems } from '../messages';
import { useMessageSelection } from '../useMessageSelection';

function createMessage(overrides: Partial<Message>): Message {
  return {
    id: 'm1',
    conversationId: 'c1',
    role: 'user',
    content: '本月利润为什么下滑？',
    status: 'done',
    createdAt: '2026-12-15T00:00:00.000Z',
    ...overrides,
  } as Message;
}

const userMessage = createMessage({ id: 'm1' });
const streamingMessage = createMessage({
  id: 'm2',
  role: 'assistant',
  content: '正在分析',
  status: 'streaming',
});

interface SelectionHarnessProps {
  mode: 'share' | 'delete';
  messages: Message[];
  streamingMessageId: string | null;
}

function SelectionHarness({ mode, messages, streamingMessageId }: SelectionHarnessProps) {
  const [sharing, setSharing] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const selection = useMessageSelection({
    activeId: 'c1',
    messages,
    visibleMessages: messages,
    streamingMessageId,
    sharing,
    setSharing,
    exportRef,
    onShareEnabled: () => {},
  });

  return (
    <>
      <button
        onClick={() =>
          mode === 'share'
            ? selection.handleShareMessage(messages[0]!)
            : selection.handleDeleteMessage(messages[0]!)
        }
      >
        从问题进入
      </button>
      <button onClick={() => selection.handleShareMessage(messages[1]!)}>从回答进入</button>
      <button onClick={selection.toggleAllVisibleShare}>全选可选消息</button>
      <span data-testid="selected-ids">
        {Array.from(selection.selectedMessageIds).sort().join(',')}
      </span>
      <MessageList
        displayItems={buildMessageDisplayItems(messages)}
        messageGroupMap={mode === 'share' ? selection.shareGroupMap : selection.messageGroupMap}
        selectMode={selection.selectMode}
        selectedMessageIds={selection.selectedMessageIds}
        streamingMessageId={streamingMessageId}
        onToggleSelect={selection.toggleMessageSelection}
      />
      <div ref={exportRef} />
    </>
  );
}

function renderSelection(
  mode: 'share' | 'delete',
  messages: Message[],
  streamingMessageId: string | null,
  queryClient = new QueryClient(),
) {
  const ui = (
    <QueryClientProvider client={queryClient}>
      <SelectionHarness mode={mode} messages={messages} streamingMessageId={streamingMessageId} />
    </QueryClientProvider>
  );
  const view = render(ui);
  return {
    ...view,
    rerenderSelection(nextMessages: Message[], nextStreamingMessageId: string | null) {
      view.rerender(
        <QueryClientProvider client={queryClient}>
          <SelectionHarness
            mode={mode}
            messages={nextMessages}
            streamingMessageId={nextStreamingMessageId}
          />
        </QueryClientProvider>,
      );
    },
  };
}

describe('生成中消息的分享/删除勾选', () => {
  it.each([
    { mode: 'share' as const, label: '选择这组问答' },
    { mode: 'delete' as const, label: '选择要删除的消息' },
  ])('$mode 模式禁用生成中的回答，结束后恢复问答组联动', async ({ mode, label }) => {
    const view = renderSelection(mode, [userMessage, streamingMessage], 'm2');
    await userEvent.click(screen.getByRole('button', { name: '从问题进入' }));

    let checkboxes = screen.getAllByRole('checkbox', { name: label });
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).toBeDisabled();
    expect(checkboxes[1]).not.toBeChecked();
    expect(screen.getByTestId('selected-ids')).toHaveTextContent('m1');

    view.rerenderSelection(
      [userMessage, { ...streamingMessage, status: 'done', content: '分析完成' }],
      null,
    );

    checkboxes = screen.getAllByRole('checkbox', { name: label });
    expect(checkboxes[1]).toBeEnabled();
    await userEvent.click(checkboxes[1]!);

    checkboxes = screen.getAllByRole('checkbox', { name: label });
    expect(checkboxes[0]).toBeChecked();
    expect(checkboxes[1]).toBeChecked();
    expect(screen.getByTestId('selected-ids')).toHaveTextContent('m1,m2');
  });

  it('分享全选不包含正在生成的回答', async () => {
    renderSelection('share', [userMessage, streamingMessage], 'm2');
    await userEvent.click(screen.getByRole('button', { name: '从回答进入' }));
    expect(screen.getByTestId('selected-ids')).toBeEmptyDOMElement();

    await userEvent.click(screen.getByRole('button', { name: '全选可选消息' }));

    expect(screen.getByTestId('selected-ids')).toHaveTextContent('m1');
    expect(screen.getAllByRole('checkbox', { name: '选择这组问答' })[1]).toBeDisabled();
  });

  it('全选超出上限时保留最新的 50 条', async () => {
    const many = Array.from({ length: 60 }, (_, index) =>
      createMessage({ id: `m${index + 1}`, content: `问题 ${index + 1}` }),
    );
    renderSelection('share', many, null);

    await userEvent.click(screen.getByRole('button', { name: '全选可选消息' }));

    const ids = screen.getByTestId('selected-ids').textContent?.split(',') ?? [];
    expect(ids).toHaveLength(50);
    expect(ids).not.toContain('m10');
    expect(ids).toContain('m11');
    expect(ids).toContain('m60');
  });
});
