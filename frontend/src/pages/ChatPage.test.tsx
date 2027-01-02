// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp } from 'antd';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatPage } from './ChatPage';
import { ROUTE_PATH } from '@/constants/route';
import type { Conversation, StreamDone } from '@/types';
import { useAuthStore } from '@/store/auth';
import { useConversationStatusStore } from '@/store/conversationStatus';
import { STORAGE_KEY } from '@/constants/storage';

const mocks = vi.hoisted(() => ({
  listConversations: vi.fn(),
  listMessagePage: vi.fn(),
  listAiModels: vi.fn(),
  createConversation: vi.fn(),
  streamConversationMessage: vi.fn(),
  uploadFile: vi.fn(),
  fetchLatestMessageStatus: vi.fn(),
}));

vi.mock('@/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/client')>();
  return {
    ...actual,
    listConversations: mocks.listConversations,
    listMessagePage: mocks.listMessagePage,
    listAiModels: mocks.listAiModels,
    createConversation: mocks.createConversation,
    uploadFile: mocks.uploadFile,
    fetchLatestMessageStatus: mocks.fetchLatestMessageStatus,
  };
});

// 流式请求已从 client.ts 拆到 stream.ts（C 档重构），mock 需跟随新路径
vi.mock('@/api/stream', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/stream')>();
  return {
    ...actual,
    streamConversationMessage: mocks.streamConversationMessage,
  };
});

// jsdom 没有 Worker，PDF 预览的 worker 构造器在测试中替换为空实现
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?worker', () => ({
  default: class PdfWorkerMock {},
}));

// react-pdf 依赖 pdfjs worker 与 canvas，测试中用桩组件替代
vi.mock('react-pdf', async () => {
  const React = await import('react');
  return {
    pdfjs: { GlobalWorkerOptions: { workerSrc: '' } },
    Document: ({ children }: { children?: ReactNode }) =>
      React.createElement('div', { 'data-testid': 'pdf-document' }, children),
    Page: () => React.createElement('div'),
  };
});

const conversation: Conversation = {
  id: 'c1',
  title: '测试会话',
  pinned: false,
  createdAt: '2026-12-15T00:00:00.000Z',
  updatedAt: '2026-12-15T00:00:00.000Z',
};

const streamDone: StreamDone = {
  messageId: 'm2',
  status: 'done',
  durationMs: 10,
  ttftMs: 5,
  reasoningMs: null,
  promptTokens: null,
  completionTokens: null,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderChat(entry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <QueryClientProvider client={queryClient}>
        <AntApp>
          <Routes>
            <Route path={ROUTE_PATH.chat} element={<ChatPage />} />
            <Route path={ROUTE_PATH.chatDetail} element={<ChatPage />} />
          </Routes>
        </AntApp>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

/** 以基础布局结构渲染：ChatPage 为父路由，子路由（看板等）经 Outlet 进入内容区 */
function renderLayout(entry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <QueryClientProvider client={queryClient}>
        <AntApp>
          <Routes>
            <Route path={ROUTE_PATH.root} element={<ChatPage />}>
              <Route path="chat" element={null} />
              <Route path="chat/:conversationId" element={null} />
              <Route path="analytics" element={<div data-testid="analytics-stub" />} />
            </Route>
          </Routes>
        </AntApp>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

/** 输入文字并点击发送，返回输入框元素 */
async function typeAndSend(text: string) {
  const textarea = await screen.findByLabelText('输入经营问题');
  fireEvent.change(textarea, { target: { value: text } });
  const sendButton = screen.getByRole('button', { name: '发送消息' });
  await waitFor(() => expect(sendButton).toBeEnabled());
  await userEvent.click(sendButton);
  return textarea;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.listConversations.mockResolvedValue({
    items: [conversation],
    page: 1,
    size: 20,
    total: 1,
    hasMore: false,
  });
  mocks.listMessagePage.mockResolvedValue({ items: [], hasMore: false, nextCursor: null });
  mocks.listAiModels.mockResolvedValue({ provider: 'none', defaultModel: '', models: [] });
  useAuthStore.setState({
    accessToken: 'at',
    refreshToken: 'rt',
    user: { id: 1, username: 'admin', nickname: 'admin', roles: ['admin'], permissions: ['*'] },
  });
  // 生成中/未读是持久化的全局状态，测试间互相隔离
  useConversationStatusStore.setState({ generatingIds: [], unreadIds: [] });
  localStorage.removeItem(STORAGE_KEY.CONVERSATION_STATUS);
});

describe('ChatPage 输入框回显策略', () => {
  it('消息发送后立即清空输入框，生成期间保持为空', async () => {
    const stream = deferred<StreamDone>();
    mocks.streamConversationMessage.mockReturnValue(stream.promise);
    renderChat(ROUTE_PATH.conversation('c1'));

    const textarea = await typeAndSend('转化率下降该先检查什么');
    await waitFor(() => expect(textarea).toHaveValue(''));
    expect(mocks.streamConversationMessage).toHaveBeenCalledTimes(1);
  }, 15000);

  it('发送失败后回显输入内容，方便修改重试', async () => {
    const stream = deferred<StreamDone>();
    mocks.streamConversationMessage.mockReturnValue(stream.promise);
    renderChat(ROUTE_PATH.conversation('c1'));

    const textarea = await typeAndSend('转化率下降该先检查什么');
    await waitFor(() => expect(textarea).toHaveValue(''));

    stream.reject(new Error('网络异常'));
    await waitFor(() => expect(textarea).toHaveValue('转化率下降该先检查什么'));
  }, 15000);

  it('发送成功后不回填，且不覆盖生成期间新输入的内容', async () => {
    const stream = deferred<StreamDone>();
    mocks.streamConversationMessage.mockReturnValue(stream.promise);
    renderChat(ROUTE_PATH.conversation('c1'));

    const textarea = await typeAndSend('第一个问题');
    await waitFor(() => expect(textarea).toHaveValue(''));
    fireEvent.change(textarea, { target: { value: '第二个问题' } });

    stream.resolve(streamDone);
    await waitFor(() => expect(screen.queryByText('正在生成回答')).not.toBeInTheDocument());
    expect(textarea).toHaveValue('第二个问题');
  }, 15000);

  it('新建会话失败时立即回显输入内容', async () => {
    const create = deferred<Conversation>();
    mocks.createConversation.mockReturnValue(create.promise);
    renderChat(ROUTE_PATH.chat);

    const textarea = await typeAndSend('第一个问题');
    // 创建请求尚未返回时输入框已清空
    await waitFor(() => expect(textarea).toHaveValue(''));

    create.reject(new Error('服务不可用'));
    await waitFor(() => expect(textarea).toHaveValue('第一个问题'));
    expect(mocks.streamConversationMessage).not.toHaveBeenCalled();
  }, 15000);

  it('附件发送后立即隐藏，失败时回显附件', async () => {
    // 上传入口默认隐藏，仅当选中模型声明 upload 能力时才渲染
    mocks.listAiModels.mockResolvedValue({
      provider: 'openai',
      defaultModel: 'vision',
      models: [{ id: 'vision', label: '视觉模型', upload: true }],
    });
    mocks.uploadFile.mockResolvedValue({
      id: 'a1',
      url: '/api/uploads/a1',
      name: 'a1.png',
      contentType: 'image/png',
      size: 1024,
      kind: 'image',
    });
    const stream = deferred<StreamDone>();
    mocks.streamConversationMessage.mockReturnValue(stream.promise);
    renderChat(ROUTE_PATH.conversation('c1'));

    await screen.findByLabelText('输入经营问题');

    const file = new File(['x'], 'a1.png', { type: 'image/png' });
    // 模型列表异步返回后才渲染上传控件
    const uploadInput = await waitFor(() => {
      const input = document.querySelector<HTMLInputElement>('input[type="file"]');
      expect(input).not.toBeNull();
      return input!;
    });
    // 消息列表加载期间上传控件是禁用的，等其可用再上传
    await waitFor(() => expect(uploadInput).toBeEnabled());
    await userEvent.upload(uploadInput, file);
    await waitFor(() => expect(screen.getByLabelText('移除 a1.png')).toBeInTheDocument());

    // 仅附件、无文字也可发送，发送后附件立即从输入区消失
    const sendButton = screen.getByRole('button', { name: '发送消息' });
    await waitFor(() => expect(sendButton).toBeEnabled());
    await userEvent.click(sendButton);
    await waitFor(() => expect(screen.queryByLabelText('移除 a1.png')).not.toBeInTheDocument());

    stream.reject(new Error('网络异常'));
    await waitFor(() => expect(screen.getByLabelText('移除 a1.png')).toBeInTheDocument());
  }, 15000);
});

describe('侧边栏悬浮交互', () => {
  /** 侧边栏会话标题按钮 */
  function conversationSelect(title: string) {
    const button = screen
      .getAllByRole('button')
      .find(
        (el) =>
          el.classList.contains('conversation-select') && el.textContent?.includes(title),
      );
    if (!button) throw new Error(`未找到会话按钮: ${title}`);
    return button;
  }

  it('点击 ⋯ 按钮展开操作菜单', async () => {
    renderChat(ROUTE_PATH.conversation('c1'));

    // 会话列表异步加载（全量运行时可能需要数秒），等待渲染后再点击
    await waitFor(() => conversationSelect('测试会话'), { timeout: 5000 });
    await userEvent.click(screen.getByRole('button', { name: '会话操作 测试会话' }));

    expect(await screen.findByText('重命名')).toBeInTheDocument();
    expect(await screen.findByText('置顶')).toBeInTheDocument();
  }, 15000);

  it('生成中显示转圈，悬浮会话项后一定换成省略号', async () => {
    const stream = deferred<StreamDone>();
    mocks.streamConversationMessage.mockReturnValue(stream.promise);
    renderChat(ROUTE_PATH.conversation('c1'));

    await typeAndSend('转化率下降该先检查什么');
    await waitFor(() => conversationSelect('测试会话'), { timeout: 5000 });

    const operationButton = () =>
      screen.getByRole('button', { name: '会话操作 测试会话' });

    // 消息生成中：转圈
    await waitFor(() =>
      expect(operationButton().querySelector('.anticon-loading')).not.toBeNull(),
    );

    // 悬浮会话项：一定换成省略号（优先级高于转圈）
    const item = operationButton().closest('.conversation-item');
    expect(item).not.toBeNull();
    await userEvent.hover(item!);
    await waitFor(() => {
      expect(operationButton().querySelector('.anticon-loading')).toBeNull();
      expect(operationButton().querySelector('.anticon-ellipsis')).not.toBeNull();
    });

    // 离开悬浮：回到转圈
    await userEvent.unhover(item!);
    await waitFor(() =>
      expect(operationButton().querySelector('.anticon-loading')).not.toBeNull(),
    );
    // 含多次 hover/unhover 交互，低配机器单用例约 19s，单独放宽
  }, 30000);

  it('点击标题进入会话，且不误开操作菜单', async () => {
    mocks.listConversations.mockResolvedValue({
      items: [conversation, { ...conversation, id: 'c2', title: '另一个会话' }],
      page: 1,
      size: 20,
      total: 2,
      hasMore: false,
    });
    renderChat(ROUTE_PATH.conversation('c1'));

    await waitFor(() => conversationSelect('另一个会话'), { timeout: 5000 });
    // 菜单只由 ⋯ 按钮触发：点击标题只导航，不应弹出菜单
    fireEvent.click(conversationSelect('另一个会话'));
    expect(screen.queryByText('重命名')).not.toBeInTheDocument();
    await waitFor(
      () =>
        expect(
          conversationSelect('另一个会话').closest('.conversation-item')?.classList.contains(
            'is-active',
          ),
        ).toBe(true),
      { timeout: 5000 },
    );
  }, 15000);
});

describe('后台生成完成才亮未读红点', () => {
  /** 侧边栏会话标题按钮（⋯ 按钮 textContent 为空，不会误匹配） */
  function conversationButton(title: string) {
    const button = screen
      .getAllByRole('button')
      .find(
        (el) =>
          el.classList.contains('conversation-select') && el.textContent?.includes(title),
      );
    if (!button) throw new Error(`未找到会话按钮: ${title}`);
    return button;
  }

  it('生成中切走保持转圈，生成完成且未查看才亮红点，进入会话熄灭', async () => {
    const stream = deferred<StreamDone>();
    mocks.streamConversationMessage.mockReturnValue(stream.promise);

    // 轮询返回最新消息状态，由测试推进 streaming → done（消息列表保持为空，避免触发自动续接）
    let latestStatus = 'streaming';
    mocks.fetchLatestMessageStatus.mockImplementation(() =>
      Promise.resolve({ ok: true, status: latestStatus }),
    );
    mocks.listConversations.mockResolvedValue({
      items: [conversation, { ...conversation, id: 'c2', title: '另一个会话' }],
      page: 1,
      size: 20,
      total: 2,
      hasMore: false,
    });
    renderChat(ROUTE_PATH.conversation('c1'));

    await typeAndSend('转化率下降该先检查什么');
    await waitFor(() => expect(mocks.streamConversationMessage).toHaveBeenCalledTimes(1));

    // 生成期间：操作按钮展示转圈
    expect(await screen.findByTitle('正在生成回答')).toBeInTheDocument();

    // 切走会话：不亮红点，转圈保留（服务端继续生成）；状态已持久化，刷新不丢
    await userEvent.click(await screen.findByText('另一个会话'));
    await waitFor(() => expect(screen.queryByLabelText('有未读内容')).not.toBeInTheDocument());
    expect(screen.getByTitle('正在生成回答')).toBeInTheDocument();
    const persisted = JSON.parse(
      localStorage.getItem(STORAGE_KEY.CONVERSATION_STATUS) ?? '{}',
    ) as { state?: { generatingIds?: string[] } };
    expect(persisted.state?.generatingIds).toContain('c1');

    // 生成完成（done）且此刻不在 c1：摘转圈、亮红点（轮询周期 2.5s）
    latestStatus = 'done';
    expect(await screen.findByLabelText('有未读内容', {}, { timeout: 7000 })).toBeInTheDocument();
    expect(screen.queryByTitle('正在生成回答')).not.toBeInTheDocument();
    // 红点在按钮外：属于会话状态，点击不误触菜单
    expect(screen.getByLabelText('有未读内容').closest('button')).toBeNull();

    // 进入会话：视为已读，红点熄灭
    await userEvent.click(conversationButton('测试会话'));
    await waitFor(() => expect(screen.queryByLabelText('有未读内容')).not.toBeInTheDocument());
  }, 20000);
});

/**
 * 可控 ResizeObserver：jsdom 无布局、不会自动交付回调，
 * 测试里手动对指定目标触发一次回调，模拟展开/折叠内容引起的尺寸变化。
 */
function stubControllableResizeObserver() {
  const observations: Array<{ callback: ResizeObserverCallback; targets: Element[] }> = [];
  class ResizeObserverMock {
    private readonly observation: { callback: ResizeObserverCallback; targets: Element[] };

    constructor(callback: ResizeObserverCallback) {
      this.observation = { callback, targets: [] };
      observations.push(this.observation);
    }

    observe(target: Element) {
      this.observation.targets.push(target);
    }

    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  return (target: Element) => {
    for (const observation of observations) {
      if (observation.targets.includes(target)) {
        observation.callback([], {} as ResizeObserver);
      }
    }
  };
}

describe('阅读模式「回到底部」按钮', () => {
  it('离开底部时出现，点击后贴底并隐藏', async () => {
    mocks.listMessagePage.mockResolvedValue({
      items: [
        {
          id: 'm1',
          conversationId: 'c1',
          role: 'user',
          content: '转化率下降该先检查什么',
          status: 'done',
          createdAt: '2026-12-15T00:00:00.000Z',
        },
      ],
      hasMore: false,
      nextCursor: null,
    });
    renderChat(ROUTE_PATH.conversation('c1'));
    await screen.findByLabelText('输入经营问题');
    // 等消息数据落位（按钮显隐依赖 messages.length > 0）。
    // jsdom 无布局、虚拟列表 range 为空，消息行本身不会渲染，改等虚拟列表容器
    await waitFor(() => expect(document.querySelector('.virtual-message-list')).not.toBeNull());

    const container = document.querySelector('.messages-scroll');
    expect(container).not.toBeNull();
    // jsdom 无布局：手工给出滚动几何（总高度 1000、视口 400）
    Object.defineProperty(container!, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(container!, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(container!, 'scrollTop', {
      value: 600,
      writable: true,
      configurable: true,
    });

    // 跟随态先贴着末尾（600 = 1000 - 400），按钮不出现
    fireEvent.scroll(container!);
    expect(screen.queryByLabelText('回到底部')).not.toBeInTheDocument();

    // 上移离开底部（100，距末尾 500px）→ 进入阅读模式，按钮出现
    (container as HTMLElement).scrollTop = 100;
    fireEvent.scroll(container!);
    const jumpButton = await screen.findByLabelText('回到底部');

    const scrollToSpy = vi.spyOn(Element.prototype, 'scrollTo');
    await userEvent.click(jumpButton);
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 1000, behavior: 'smooth' });
    // 点击即恢复跟随 → 按钮隐藏
    await waitFor(() => expect(screen.queryByLabelText('回到底部')).not.toBeInTheDocument());
    scrollToSpy.mockRestore();
  }, 15000);

  it('折叠内容后滚动条消失，无需 scroll 事件也会退出阅读模式', async () => {
    const fireResize = stubControllableResizeObserver();

    try {
      mocks.listMessagePage.mockResolvedValue({
        items: [
          {
            id: 'm1',
            conversationId: 'c1',
            role: 'user',
            content: '转化率下降该先检查什么',
            status: 'done',
            createdAt: '2026-12-15T00:00:00.000Z',
          },
        ],
        hasMore: false,
        nextCursor: null,
      });
      renderChat(ROUTE_PATH.conversation('c1'));
      await screen.findByLabelText('输入经营问题');
      await waitFor(() => expect(document.querySelector('.virtual-message-list')).not.toBeNull());

      const container = document.querySelector('.messages-scroll') as HTMLElement;
      Object.defineProperty(container, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(container, 'clientHeight', { value: 400, configurable: true });
      Object.defineProperty(container, 'scrollTop', {
        value: 600,
        writable: true,
        configurable: true,
      });
      fireEvent.scroll(container);
      container.scrollTop = 100;
      fireEvent.scroll(container);
      await screen.findByLabelText('回到底部');

      // 折叠后总高度小于视口，浏览器钳制 scrollTop，但不派发 scroll 事件。
      Object.defineProperty(container, 'scrollHeight', { value: 300, configurable: true });
      container.scrollTop = 0;
      act(() => fireResize(container));

      await waitFor(() => expect(screen.queryByLabelText('回到底部')).not.toBeInTheDocument());
    } finally {
      vi.unstubAllGlobals();
    }
  }, 15000);

  it('展开内容把视口推出末尾时进入阅读模式并显示按钮', async () => {
    const fireResize = stubControllableResizeObserver();

    try {
      mocks.listMessagePage.mockResolvedValue({
        items: [
          {
            id: 'm1',
            conversationId: 'c1',
            role: 'user',
            content: '转化率下降该先检查什么',
            status: 'done',
            createdAt: '2026-12-15T00:00:00.000Z',
          },
        ],
        hasMore: false,
        nextCursor: null,
      });
      renderChat(ROUTE_PATH.conversation('c1'));
      await screen.findByLabelText('输入经营问题');
      await waitFor(() => expect(document.querySelector('.virtual-message-list')).not.toBeNull());

      const container = document.querySelector('.messages-scroll') as HTMLElement;
      Object.defineProperty(container, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(container, 'clientHeight', { value: 400, configurable: true });
      Object.defineProperty(container, 'scrollTop', {
        value: 600,
        writable: true,
        configurable: true,
      });
      // 贴底跟随态，按钮不出现
      fireEvent.scroll(container);
      expect(screen.queryByLabelText('回到底部')).not.toBeInTheDocument();

      // 首屏贴底阶段会持续把内容钉在末尾，等它结束后再模拟展开
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2600));
      });

      // 展开后总高度变大、滚动偏移不变（浏览器不派发 scroll）→ 视口离开末尾
      Object.defineProperty(container, 'scrollHeight', { value: 1600, configurable: true });
      act(() => fireResize(container));
      expect(await screen.findByLabelText('回到底部')).toBeInTheDocument();

      // 手动滚回末尾 → 恢复跟随，按钮隐藏
      container.scrollTop = 1200;
      fireEvent.scroll(container);
      await waitFor(() => expect(screen.queryByLabelText('回到底部')).not.toBeInTheDocument());
    } finally {
      vi.unstubAllGlobals();
    }
  }, 15000);

  it('流式生成期间内容长高不由尺寸观察器判定，按钮不出现', async () => {
    const fireResize = stubControllableResizeObserver();

    try {
      mocks.listMessagePage.mockResolvedValue({
        items: [
          {
            id: 'm1',
            conversationId: 'c1',
            role: 'user',
            content: '转化率下降该先检查什么',
            status: 'done',
            createdAt: '2026-12-15T00:00:00.000Z',
          },
        ],
        hasMore: false,
        nextCursor: null,
      });
      const stream = deferred<StreamDone>();
      mocks.streamConversationMessage.mockReturnValue(stream.promise);
      renderChat(ROUTE_PATH.conversation('c1'));
      await screen.findByLabelText('输入经营问题');
      await waitFor(() => expect(document.querySelector('.virtual-message-list')).not.toBeNull());

      const container = document.querySelector('.messages-scroll') as HTMLElement;
      Object.defineProperty(container, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(container, 'clientHeight', { value: 400, configurable: true });
      Object.defineProperty(container, 'scrollTop', {
        value: 600,
        writable: true,
        configurable: true,
      });

      // 首屏贴底有自己的观察器负责，等它结束后再验证流式路径
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2600));
      });

      await typeAndSend('转化率下降该先检查什么');
      await waitFor(() => expect(mocks.streamConversationMessage).toHaveBeenCalledTimes(1));

      // 流式增量长高时贴底可能尚未执行：观察器不得据此切阅读模式
      container.scrollTop = 600;
      Object.defineProperty(container, 'scrollHeight', { value: 1400, configurable: true });
      act(() => fireResize(container));
      expect(screen.queryByLabelText('回到底部')).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 20000);

  it('回答结束后定稿渲染撑高末行，跟随态继续贴底而不进入阅读模式', async () => {
    const fireResize = stubControllableResizeObserver();

    try {
      mocks.listMessagePage.mockResolvedValue({
        items: [
          {
            id: 'm1',
            conversationId: 'c1',
            role: 'user',
            content: '转化率下降该先检查什么',
            status: 'done',
            createdAt: '2026-12-15T00:00:00.000Z',
          },
        ],
        hasMore: false,
        nextCursor: null,
      });
      const stream = deferred<StreamDone>();
      mocks.streamConversationMessage.mockReturnValue(stream.promise);
      renderChat(ROUTE_PATH.conversation('c1'));
      await screen.findByLabelText('输入经营问题');
      await waitFor(() => expect(document.querySelector('.virtual-message-list')).not.toBeNull());

      const container = document.querySelector('.messages-scroll') as HTMLElement;
      Object.defineProperty(container, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(container, 'clientHeight', { value: 400, configurable: true });
      Object.defineProperty(container, 'scrollTop', {
        value: 600,
        writable: true,
        configurable: true,
      });

      // 首屏贴底有自己的观察器负责，等它结束后再验证流结束路径
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 2600));
      });

      await typeAndSend('转化率下降该先检查什么');
      await waitFor(() => expect(mocks.streamConversationMessage).toHaveBeenCalledTimes(1));

      // 回答定稿：操作条出现把末行撑高（33px），滚动偏移仍停在旧末尾
      act(() => stream.resolve(streamDone));
      await waitFor(() => expect(screen.queryByText('正在生成回答')).not.toBeInTheDocument());
      Object.defineProperty(container, 'scrollHeight', { value: 1033, configurable: true });
      act(() => fireResize(container.firstElementChild as Element));

      // 收尾窗口内补齐贴底：不再差出几十像素，也不切阅读模式
      await waitFor(() => expect(container.scrollTop).toBe(1033));
      expect(screen.queryByLabelText('回到底部')).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 20000);
});

describe('ChatPage 基础布局（顶栏/上下文栏跨页面常驻）', () => {
  it('非对话路由渲染子页面：隐藏会话标题与消息区，保留上下文栏和顶栏', async () => {
    renderLayout(ROUTE_PATH.analytics);
    expect(await screen.findByTestId('analytics-stub')).toBeInTheDocument();
    // context-copy 会话标题非对话页面不显示（顶栏与上下文栏均不渲染标题）
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    const contextBar = document.querySelector<HTMLElement>('.chat-context-bar');
    const topbar = document.querySelector<HTMLElement>('.app-topbar');
    expect(contextBar).not.toBeNull();
    expect(topbar).not.toBeNull();
    // ChatHeader 左侧操作保留在上下文栏；新建会话在上下文栏与移动端顶栏各一份（CSS 按端显隐）
    expect(within(contextBar!).getByLabelText('收起侧边栏')).toBeInTheDocument();
    expect(within(contextBar!).getByLabelText('新建会话')).toBeInTheDocument();
    expect(within(topbar!).getByLabelText('新建会话')).toBeInTheDocument();
    // 消息区与输入框不渲染
    expect(screen.queryByLabelText('输入经营问题')).not.toBeInTheDocument();
  });

  it('对话路由渲染消息区并显示会话标题', async () => {
    renderLayout(ROUTE_PATH.chat);
    expect(await screen.findByLabelText('输入经营问题')).toBeInTheDocument();
    const contextBar = document.querySelector<HTMLElement>('.chat-context-bar');
    expect(contextBar).not.toBeNull();
    expect(
      within(contextBar!).getByRole('heading', { level: 2, name: '新会话' }),
    ).toBeInTheDocument();
    // 移动端顶栏同样持有会话标题（与上下文栏按端显隐）
    expect(
      within(document.querySelector<HTMLElement>('.app-topbar')!).getByRole('heading', {
        level: 2,
        name: '新会话',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('analytics-stub')).not.toBeInTheDocument();
    // /chat 已是空白新会话态：新建会话入口在上下文栏与顶栏都隐藏
    expect(within(contextBar!).queryByLabelText('新建会话')).not.toBeInTheDocument();
    expect(
      within(document.querySelector<HTMLElement>('.app-topbar')!).queryByLabelText('新建会话'),
    ).not.toBeInTheDocument();
  });

  it('会话详情保留新建会话入口', async () => {
    renderLayout(ROUTE_PATH.conversation('c1'));
    expect(await screen.findByLabelText('输入经营问题')).toBeInTheDocument();
    const contextBar = document.querySelector<HTMLElement>('.chat-context-bar');
    expect(within(contextBar!).getByLabelText('新建会话')).toBeInTheDocument();
    expect(
      within(document.querySelector<HTMLElement>('.app-topbar')!).getByLabelText('新建会话'),
    ).toBeInTheDocument();
  });

  it('侧边栏导航高亮当前页面（背景同悬浮色由样式表实现）', async () => {
    renderLayout(ROUTE_PATH.analytics);
    // 按钮可访问名含图标标签（如 "thunderbolt 经营分析"），用子串正则匹配
    const analyticsNav = await screen.findByRole('button', { name: /经营分析/ });
    expect(analyticsNav).toHaveClass('is-active');
    expect(analyticsNav).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: /数据导入/ })).not.toHaveClass('is-active');
    // 新建会话是动作而非页面，不高亮（限侧边栏导航内，避免与顶栏/上下文栏同名按钮混淆）
    const sidebarNav = document.querySelector<HTMLElement>('.sidebar-nav');
    expect(
      within(sidebarNav!).getByRole('button', { name: /新建会话/ }),
    ).not.toHaveClass('is-active');
  });
});
