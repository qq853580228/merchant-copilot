import { CopyOutlined, MenuOutlined } from '@ant-design/icons';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Drawer, Input, Modal } from 'antd';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type UIEvent } from 'react';
import {
  assetUrl,
  createConversation,
  createConversationShare,
  deleteConversation,
  disableConversationShare,
  fetchLatestMessageStatus,
  listAiModels,
  listConversations,
  listMessagePage,
  updateConversation,
  uploadFile,
} from '@/api/client';
import { logout } from '@/api/auth';
import { Composer } from '@/components/Composer';
import { BrandLogo } from '@/components/BrandLogo';
import { ConversationSidebar } from '@/components/ConversationSidebar';
import { MessageList } from '@/components/MessageList';
import { ROUTE_PATH } from '@/constants/route';
import type { Conversation, Message, MessageAttachment, MessagePage } from '@/types';
import { findPreviousUserMessage, getConversationTitle } from '@/utils/chat';
import { toast } from '@/utils/toast';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AttachmentPreview } from './chat/AttachmentPreview';
import { ChatHeader } from './chat/ChatHeader';
import { ChatMessages } from './chat/ChatMessages';
import { SharePreviewModal } from './chat/SharePreviewModal';
import { ShareSelectBar } from './chat/ShareSelectBar';
import {
  MAX_SHARE_MESSAGES,
  MESSAGE_PAGE_SIZE,
  buildMessageDisplayItems,
  conversationIdFromPath,
  conversationsKey,
  messagesKey,
  reuseDisplayItems,
  type MessageDisplayItem,
} from './chat/messages';
import { useChatStream } from './chat/useChatStream';
import { useMessageSelection } from './chat/useMessageSelection';
import { useAuthStore } from '@/store/auth';
import { useConversationStatusStore } from '@/store/conversationStatus';
import { streamScrollHook } from '@/store/streamingMessage';

/** 后台生成完成轮询节奏：首次 3s，退避至 6s、10s 封顶（大多数生成在前 30s 内结束） */
const POLL_BASE_MS = 3_000;
const POLL_MAX_MS = 10_000;

/**
 * 「贴合列表末尾」的判定容差：仅为亚像素取整误差（scrollTop 贴底回读可能
 * 差零点几像素），**不是底部容错区间**。离开末尾超过 1px 即离开末尾，
 * 没有 80px 之类的宽松区——轻微上移一小段也必须立刻进入阅读模式。
 */
const FOLLOW_END_EPS_PX = 1;

/**
 * 是否应继续贴底（贴底前的最后闸门）。判定基于滚动偏移 + 总高度 + 视口高度：
 *
 * - 用户上移（滚动偏移变小）且此刻不贴合末尾（距离 > 1px）→ 阅读模式，停跟。
 *   读取 scrollTop 会强制同步合成器滚动偏移，能在 scroll 事件到来前抢在
 *   程序化贴底之前识别用户上移，避免「贴底先拽回、事件后到」的拽回循环。
 * - 程序化滚动不改状态：贴底/向上翻页补偿/虚拟列表尺寸补偿的位移要么变大，
 *   要么位移后仍贴合末尾（距离 ≤ 1px），都不会落进「变小且不贴合」分支。
 * - 流式新增内容长高只改总高度、不改滚动偏移，不会被误判为用户上移。
 *
 * 恢复跟随只由滚动事件按「贴合末尾」几何判定（见 handleMessagesScroll）。
 */
function shouldPinToBottom(
  container: HTMLElement,
  lastScrollTopRef: { current: number | null },
  autoScrollRef: { current: boolean },
): boolean {
  const { scrollTop, scrollHeight, clientHeight } = container;
  const previous = lastScrollTopRef.current;
  lastScrollTopRef.current = scrollTop;
  const distanceToBottom = scrollHeight - scrollTop - clientHeight;
  if (previous !== null && scrollTop < previous && distanceToBottom > FOLLOW_END_EPS_PX) {
    autoScrollRef.current = false;
    return false;
  }
  return autoScrollRef.current;
}

export function ChatPage() {
  const authStore = useAuthStore();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeId = useMemo(() => conversationIdFromPath(location.pathname), [location.pathname]);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [previewAttachment, setPreviewAttachment] = useState<MessageAttachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [selectedModel, setSelectedModel] = useState('');
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareEnabled, setShareEnabled] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const creatingConversationRef = useRef(false);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const loadingOlderRef = useRef(false);
  /** 仅在用户位于底部附近时跟随流式输出，向上阅读时保持当前位置 */
  const shouldAutoScrollRef = useRef(true);
  /** 上次观测到的 scrollTop：识别「用户上移阅读」（scroll 事件可能晚于贴底派发） */
  const lastKnownScrollTopRef = useRef<number | null>(null);
  /** 记录因「加载更早消息」而需要跳过自动滚底的会话 */
  const skipScrollConversationRef = useRef<string | null>(null);
  /** 记录已完成首屏定位的会话，进入会话时直接跳到底部而不做滚动动画 */
  const lastScrollConversationRef = useRef<string | null>(null);
  /** 首屏贴底阶段：期间不触发向上翻页，也不做平滑滚动 */
  const initialPinningRef = useRef(false);

  /**
   * 发送瞬间暂存的正文与附件：输入框立即清空，只有请求失败才回显。
   * 成功后直接丢弃暂存，不再触碰草稿，避免覆盖用户生成期间新输入的内容。
   */
  const pendingSendRef = useRef<{ content: string; attachments: MessageAttachment[] } | null>(null);

  /** 回显发送时清空的内容；未清空过的路径（建议提问等）没有暂存，无需回显 */
  function restorePendingSend(content: string) {
    const pending = pendingSendRef.current;
    if (!pending) return;
    pendingSendRef.current = null;
    setDraft((current) => current || content);
    if (pending.attachments.length) {
      setAttachments((current) => (current.length ? current : pending.attachments));
    }
  }

  const { activeStream, activeStreamRef, failures, startStream, resumeStream, stopStreaming } = useChatStream({
    activeId,
    onRequestSucceeded: () => {
      pendingSendRef.current = null;
    },
    onRequestFailed: (content, regenerate) => {
      if (!regenerate) restorePendingSend(content);
    },
  });

  const conversationsQuery = useInfiniteQuery({
    queryKey: conversationsKey,
    queryFn: ({ pageParam, signal }) => listConversations({ page: pageParam, size: 20 }, signal),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
  });

  const aiModelsQuery = useQuery({
    queryKey: ['ai-models'],
    queryFn: ({ signal }) => listAiModels(signal),
    staleTime: 5 * 60 * 1000,
  });

  const aiModels = aiModelsQuery.data?.models ?? [];
  const showModelSelect = aiModelsQuery.data?.provider !== 'none' && aiModels.length > 0;
  const requestModel = showModelSelect && selectedModel ? selectedModel : undefined;

  useEffect(() => {
    const data = aiModelsQuery.data;
    if (!data) return;
    setSelectedModel((current) => {
      if (current && data.models.some((model) => model.id === current)) return current;
      const preferred = data.models.some((model) => model.id === data.defaultModel)
        ? data.defaultModel
        : data.models[0]?.id;
      return preferred ?? '';
    });
  }, [aiModelsQuery.data]);

  const messagesQuery = useQuery({
    queryKey: messagesKey(activeId || 'none'),
    queryFn: ({ signal }) => listMessagePage(activeId!, { limit: MESSAGE_PAGE_SIZE }, signal),
    enabled: Boolean(activeId),
    // 分页数据由本地合并维护，避免切回会话时被重新拉取覆盖为只有一页
    staleTime: Infinity,
  });

  const conversations = useMemo(
    () => conversationsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [conversationsQuery.data],
  );
  const messages = useMemo(
    () => (activeId ? (messagesQuery.data?.items ?? []) : []),
    [activeId, messagesQuery.data],
  );
  /** 已删除的消息只用于渲染删除痕迹，不参与分享、重新生成等逻辑 */
  const visibleMessages = useMemo(() => messages.filter((item) => !item.deleted), [messages]);
  /** 展示项结构未变时复用旧对象，让 memo 的消息行在流式输出/翻页时跳过重渲染 */
  const prevDisplayItemsRef = useRef<MessageDisplayItem[] | null>(null);
  const displayItems = useMemo(() => {
    const next = reuseDisplayItems(
      prevDisplayItemsRef.current,
      buildMessageDisplayItems(messages),
    );
    prevDisplayItemsRef.current = next;
    return next;
  }, [messages]);
  const activeConversation = conversations.find((conversation) => conversation.id === activeId);

  /** 已尝试过续接的助手消息 id：防止续流失败后 refetch 仍为 streaming 时无限重连 */
  const resumedMessageIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    resumedMessageIdsRef.current.clear();
  }, [activeId]);

  // 刷新/重进页面时，最后一条助手消息仍为 streaming → 自动续接后台生成的流
  useEffect(() => {
    if (!activeId || activeStream) return;
    const last = messages[messages.length - 1];
    if (!last || last.role !== 'assistant' || last.status !== 'streaming' || !last.id) return;
    if (resumedMessageIdsRef.current.has(last.id)) return;
    resumedMessageIdsRef.current.add(last.id);
    void resumeStream(activeId, last.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, activeStream, messages]);

  // 切换会话时关闭正在预览的附件
  useEffect(() => {
    setPreviewAttachment(null);
  }, [activeId]);

  // 进入会话即视为已读：清除后台生成留下的未读红点
  useEffect(() => {
    if (activeId) useConversationStatusStore.getState().markRead(activeId);
  }, [activeId]);

  /** 服务端生成中的会话 id（持久化，刷新后恢复）：驱动侧边栏转圈与完成轮询 */
  const generatingList = useConversationStatusStore((state) => state.generatingIds);
  /** 轮询异步完成瞬间的 activeId：判断“此刻是否正在查看该会话”要用最新值 */
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  /**
   * 后台生成完成检测：轮询生成中会话的最新消息状态。
   * - 生成中（streaming）→ 保持转圈；
   * - 完成（done）且此刻不在该会话 → 摘转圈、亮未读红点；
   * - 会话已删除 → 停止跟踪；网络瞬断 → 下轮再试（请求 silent，不弹错误提示）。
   * 成本控制：3s → 6s → 10s 退避；标签页隐藏时暂停、恢复可见立即补检；
   * ChatPage 卸载（跳看板）时暂停，重新进入时立即补检一次。
   */
  useEffect(() => {
    if (generatingList.length === 0) return;
    let cancelled = false;
    let running = false;
    /** 下一次检测的等待时长（每轮排完后翻倍至封顶） */
    let delay = POLL_BASE_MS;
    let timer: number | null = null;

    async function checkGenerating() {
      if (running) return;
      running = true;
      try {
        const store = useConversationStatusStore.getState();
        for (const id of [...store.generatingIds]) {
          if (cancelled) return;
          // 本地仍挂载实时流的会话由流回调收尾，无需轮询
          if (activeStream && activeStream.conversationId === id) continue;
          const result = await fetchLatestMessageStatus(id);
          if (cancelled) return;
          if (!result.ok) {
            // 会话已删除/无权限：停止跟踪；临时失败保留状态、下轮再试
            if (result.notFound) store.clearGenerating(id);
            continue;
          }
          if (result.status === null) {
            // 会话已无消息可等：直接摘除转圈
            store.clearGenerating(id);
            continue;
          }
          if (result.status === 'streaming') continue;
          // 终态：摘除转圈；生成完成且此刻不在该会话 → 亮红点
          store.clearGenerating(id);
          if (id !== activeIdRef.current && result.status === 'done') {
            store.markUnread(id);
          }
        }
      } catch {
        // 单轮检测异常（网络抖动等）不打扰用户，下轮重试
      } finally {
        running = false;
      }
    }

    function clearTimer() {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    }

    /** 立即检测一轮，再按退避节奏排下一轮；隐藏时不排，恢复可见时由 visibilitychange 补检 */
    async function tick() {
      clearTimer();
      if (cancelled) return;
      await checkGenerating();
      if (cancelled || document.hidden) return;
      timer = window.setTimeout(() => void tick(), delay);
      delay = Math.min(delay * 2, POLL_MAX_MS);
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') void tick();
    }

    void tick();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      clearTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [generatingList, activeStream, activeId]);

  // 窄屏（<1440px）打开文件预览时自动收起侧边栏，给预览面板让出合理宽度，
  // 关闭预览后恢复；预览期间用户手动展开/收起则尊重用户操作，不再接管
  const autoCollapsedRef = useRef(false);
  /**
   * 预览触发的侧栏自动切换要跳过过渡（.sidebar-no-transition）：
   * 侧栏 flex-basis 过渡期间工作区宽度逐帧变化，会让 chat-panel 每帧重排，
   * 与预览面板开关叠加即为可感知的卡顿；计数器保证连续触发时定时器重新计时。
   */
  const [sidebarSnapTick, setSidebarSnapTick] = useState(0);
  useEffect(() => {
    if (!sidebarSnapTick) return;
    const timer = window.setTimeout(() => setSidebarSnapTick(0), 320);
    return () => window.clearTimeout(timer);
  }, [sidebarSnapTick]);
  useEffect(() => {
    if (
      previewAttachment &&
      window.innerWidth < 1440 &&
      !sidebarCollapsed &&
      !autoCollapsedRef.current
    ) {
      autoCollapsedRef.current = true;
      setSidebarSnapTick((tick) => tick + 1);
      setSidebarCollapsed(true);
    } else if (!previewAttachment && autoCollapsedRef.current) {
      autoCollapsedRef.current = false;
      setSidebarSnapTick((tick) => tick + 1);
      setSidebarCollapsed(false);
    }
  }, [previewAttachment, sidebarCollapsed]);

  // 会话切换或分享状态变化时，同步详情页的「分享」勾选状态
  useEffect(() => {
    setShareEnabled(Boolean(activeConversation?.shared));
  }, [activeId, activeConversation?.shared]);

  /** 分享开关同步回调：引用保持稳定，是 handleCopySelectedShare 的依赖 */
  const handleShareEnabled = useCallback(() => setShareEnabled(true), []);

  const {
    selectMode,
    selectedMessageIds,
    messageGroupMap,
    shareableMessages,
    shareGroupMap,
    allShareSelected,
    selectedShareMessages,
    previewingShare,
    setPreviewingShare,
    exitSelectMode,
    toggleMessageSelection,
    toggleAllVisibleShare,
    handleShareMessage,
    handleDeleteMessage,
    handleDeleteSelectedMessages,
    handleCopySelectedShare,
    handleCopyShareImage,
    handleDownloadShareImage,
  } = useMessageSelection({
    activeId,
    messages,
    visibleMessages,
    sharing,
    setSharing,
    exportRef,
    onShareEnabled: handleShareEnabled,
  });

  /** 分享预览展示的消息：分享勾选模式下为已勾选内容，否则为整段会话（与后端一致剔除生成失败的回答） */
  const sharePreviewMessages = useMemo(
    () =>
      selectMode === 'share' && selectedShareMessages.length > 0
        ? selectedShareMessages
        : shareableMessages,
    [selectMode, selectedShareMessages, shareableMessages],
  );
  /** 预览弹窗与离屏导出卡片共用同一份展示项，保证所见即所得 */
  const sharePreviewDisplayItems = useMemo(
    () => buildMessageDisplayItems(sharePreviewMessages),
    [sharePreviewMessages],
  );

  // 从看板「用 AI 分析」跳转过来时，预填提问草稿并清除 URL 参数
  useEffect(() => {
    const prompt = searchParams.get('prompt');
    if (prompt) {
      setDraft(prompt);
      searchParams.delete('prompt');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 进入会话：首屏消息到达后直接贴底，不做平滑动画。
  // 依赖只用 isSuccess，避免向上翻页合并消息时被 cleanup 中断。
  useEffect(() => {
    if (!activeId || !messagesQuery.isSuccess) return;
    if (lastScrollConversationRef.current === activeId) return;

    const container = messageScrollRef.current;
    if (!container) return;

    lastScrollConversationRef.current = activeId;
    initialPinningRef.current = true;
    // 新会话从「贴底跟随」重新开始：清掉上一会话的阅读状态与过期滚动观测值，
    // 否则残留的 false 让本会话不再跟随，残留的旧 scrollTop 会把首帧误判成「用户上移」
    shouldAutoScrollRef.current = true;
    lastKnownScrollTopRef.current = null;

    const pin = () => {
      // 首屏贴底同样服从跟随状态：用户已用滚动条/键盘离开底部时立即让路，
      // 否则虚拟列表与富文本的持续测量会在头 2.5 秒把阅读位置反复拽回底部
      if (!shouldAutoScrollRef.current) return;
      container.scrollTop = container.scrollHeight;
      lastKnownScrollTopRef.current = container.scrollTop;
    };
    pin();

    // 虚拟列表和富文本（图表/表格）高度会随后续测量变化，稳定前持续校正
    const content = container.firstElementChild;
    let observer: ResizeObserver | null = null;
    if (content) {
      observer = new ResizeObserver(pin);
      observer.observe(content);
    }
    const timer = window.setTimeout(() => {
      observer?.disconnect();
      initialPinningRef.current = false;
    }, 2500);

    const stopPinning = () => {
      observer?.disconnect();
      window.clearTimeout(timer);
      initialPinningRef.current = false;
    };
    // 用户主动滚动时立即停止贴底，避免打断阅读
    container.addEventListener('wheel', stopPinning, { once: true, passive: true });
    container.addEventListener('touchmove', stopPinning, { once: true, passive: true });

    // 兜底：首帧高度可能尚未测量，连续几帧再校正
    let raf = window.requestAnimationFrame(pin);
    raf = window.requestAnimationFrame(() => {
      raf = window.requestAnimationFrame(pin);
    });

    return () => {
      stopPinning();
      window.cancelAnimationFrame(raf);
      container.removeEventListener('wheel', stopPinning);
      container.removeEventListener('touchmove', stopPinning);
      // 允许 StrictMode 的重复挂载或再次进入时重新定位
      if (lastScrollConversationRef.current === activeId) {
        lastScrollConversationRef.current = null;
      }
    };
  }, [activeId, messagesQuery.isSuccess]);

  /**
   * 贴底跟随用 useLayoutEffect 在绘制前同步执行：内容长高与滚动落在同一帧，
   * 浏览器不会先绘制一帧「视口被顶上去」再滚回来（滚动条一顶一顶的来源）。
   * 放在 useEffect + rAF 里则必然晚一帧，流式期间每批增量都会抖一次。
   */
  useLayoutEffect(() => {
    // 向上加载更早消息时保持当前视口，交给 loadOlderMessages 修正滚动位置
    if (skipScrollConversationRef.current === activeId) {
      skipScrollConversationRef.current = null;
      return;
    }
    if (!activeId) {
      lastScrollConversationRef.current = null;
      return;
    }
    if (!messagesQuery.data) return;
    // 首屏贴底阶段由上面的 effect 负责
    if (initialPinningRef.current) return;
    // 只有流式进行中才允许自动贴底：发送时占位消息与 activeStream 同帧生效，
    // 「贴到底部开跟随」走的就是这一条路径。流式完成/空闲状态一律不滚动——
    // 回答结束保持用户当前阅读位置，不回弹、不回到发送消息时的 scrollTop；
    // 空闲状态滚动完全交给用户
    if (!activeStream) return;

    const container = messageScrollRef.current;
    if (!container || !shouldPinToBottom(container, lastKnownScrollTopRef, shouldAutoScrollRef)) {
      return;
    }
    // 流式期间直接赋值贴底：每批增量都要同步跟上，走 scrollTo 对象参数没有收益
    container.scrollTop = container.scrollHeight;
    // 记录贴底后的实际位置，避免下次以贴底前的旧值为基准误判「用户上移」
    lastKnownScrollTopRef.current = container.scrollTop;
  }, [activeId, messages, activeStream, messagesQuery.data]);

  /**
   * 流式增量 store 的贴底钩子：流式期间 ChatPage 不再随 delta 重渲染，
   * 上面的布局效果不会触发，改由 store 写入后的微任务调用这里
   * （渲染 → 本滚动 → 绘制，仍在同一帧内完成，无「先顶起再滚回」的抖动）。
   */
  const scrollStreamToBottom = useCallback(() => {
    // 流终止时的收尾冲刷也会排队一次本钩子（活动流此时已置空）：
    // 按规则回答完成保持当前位置，不贴底、不回弹
    if (!activeStreamRef.current) return;
    const container = messageScrollRef.current;
    if (!container || !shouldPinToBottom(container, lastKnownScrollTopRef, shouldAutoScrollRef)) {
      return;
    }
    container.scrollTop = container.scrollHeight;
    // 记录贴底后的实际位置，避免下次以贴底前的旧值为基准误判「用户上移」
    lastKnownScrollTopRef.current = container.scrollTop;
  }, [activeStreamRef]);
  useEffect(() => {
    streamScrollHook.current = scrollStreamToBottom;
    return () => {
      if (streamScrollHook.current === scrollStreamToBottom) streamScrollHook.current = null;
    };
  }, [scrollStreamToBottom]);

  async function loadOlderMessages() {
    if (!activeId || loadingOlderRef.current) return;
    const page = queryClient.getQueryData<MessagePage>(messagesKey(activeId));
    if (!page?.hasMore || !page.nextCursor) return;

    loadingOlderRef.current = true;
    try {
      const older = await listMessagePage(activeId, {
        before: page.nextCursor,
        limit: MESSAGE_PAGE_SIZE,
      });
      if (older.items.length === 0) {
        queryClient.setQueryData<MessagePage>(messagesKey(activeId), (current) =>
          current ? { ...current, hasMore: older.hasMore, nextCursor: older.nextCursor } : older,
        );
        loadingOlderRef.current = false;
        return;
      }
      const container = messageScrollRef.current;
      const previousHeight = container?.scrollHeight ?? 0;
      skipScrollConversationRef.current = activeId;
      queryClient.setQueryData<MessagePage>(messagesKey(activeId), (current) =>
        current
          ? {
              items: [...older.items, ...current.items],
              hasMore: older.hasMore,
              nextCursor: older.nextCursor,
            }
          : older,
      );
      // 旧消息插入到顶部后，按高度差补偿 scrollTop，避免视口跳动
      window.requestAnimationFrame(() => {
        const element = messageScrollRef.current;
        if (element) element.scrollTop += element.scrollHeight - previousHeight;
        // 等这次布局变化引发的 scroll 事件处理完再解锁，避免同一次滚动连续加载两页
        window.setTimeout(() => {
          loadingOlderRef.current = false;
        }, 200);
      });
    } catch {
      skipScrollConversationRef.current = null;
      loadingOlderRef.current = false;
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    }
  }

  function handleMessagesScroll(event: UIEvent<HTMLDivElement>) {
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
    const previousScrollTop = lastKnownScrollTopRef.current;
    lastKnownScrollTopRef.current = scrollTop;

    // 加载更早消息期间的位置补偿会触发滚动事件，不在此更新跟随状态
    if (loadingOlderRef.current) return;

    // 非对称状态机（滚动偏移 + 总高度 + 视口高度判定，不依赖最后一条是否可见）：
    // - 跟随 → 阅读：必须是滚动偏移变小（用户上移）且此刻不贴合末尾。
    //   跟随中「距离末尾变大」是新增内容尚未贴底的正常中间态（贴底在渲染后的
    //   微任务里执行，滚动事件可能落在长高与贴底之间）——只看距离会把这种
    //   事件误判成离开，导致跟随逐帧掉落、无法钉住底部。
    // - 阅读 → 跟随：贴合末尾（≤1px 亚像素容差）才恢复，无 80px 容错区。
    // 程序性滚动（贴底、翻页补偿）要么位移变大、要么位移后仍贴合末尾，
    // 两个方向都不会产生状态跃迁；状态变化都来自用户滚动。
    const distanceToBottom = scrollHeight - scrollTop - clientHeight;
    if (shouldAutoScrollRef.current) {
      if (
        previousScrollTop !== null &&
        scrollTop < previousScrollTop &&
        distanceToBottom > FOLLOW_END_EPS_PX
      ) {
        shouldAutoScrollRef.current = false;
      }
    } else if (distanceToBottom <= FOLLOW_END_EPS_PX) {
      shouldAutoScrollRef.current = true;
    }
    // 首屏贴底阶段忽略滚动事件，避免误触发向上翻页
    if (initialPinningRef.current) return;
    if (scrollTop <= 80) void loadOlderMessages();
  }

  const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
  const DOCUMENT_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'xls', 'csv'];
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024;

  async function handleUpload(file: File) {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const isImage = IMAGE_TYPES.includes(file.type) || IMAGE_EXTENSIONS.includes(extension);
    const isDocument = DOCUMENT_EXTENSIONS.includes(extension);
    if (!isImage && !isDocument) {
      toast.error('仅支持图片（PNG/JPEG/WebP/GIF）或文档（PDF/Word/Excel/CSV）');
      return;
    }
    if (isImage && file.size > MAX_IMAGE_BYTES) {
      toast.error('图片大小不能超过 5MB');
      return;
    }
    if (!isImage && file.size > MAX_DOCUMENT_BYTES) {
      toast.error('文档大小不能超过 15MB');
      return;
    }
    if (attachments.length >= 4) {
      toast.warning('一次最多上传 4 个附件');
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadFile(file);
      setAttachments((current) =>
        current.length >= 4
          ? current
          : [...current, { ...uploaded, url: assetUrl(uploaded.url) }],
      );
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    } finally {
      setUploading(false);
    }
  }

  async function handleSend(contentOverride?: string) {
    const sourceDraft = draft;
    const trimmed = (contentOverride ?? sourceDraft).trim();
    const hasPendingAttachments = contentOverride === undefined && attachments.length > 0;
    const hasTextContent = trimmed.length > 0;
    // 仅上传文件、未输入文字时正文留空（不再填充占位提问），附件内容由后端拼进模型上下文
    const content = hasTextContent ? trimmed : '';
    if (
      (!content && !hasPendingAttachments) ||
      content.length > 4000 ||
      uploading ||
      activeStreamRef.current ||
      creatingConversationRef.current
    ) {
      return;
    }

    // 发送瞬间清空输入框与附件，只有创建会话/流式请求失败才回显，
    // 避免「消息已上屏但输入框内容要等回答完成才消失」的割裂体验
    if (contentOverride === undefined) {
      setDraft((current) => (current === sourceDraft ? '' : current));
      pendingSendRef.current = { content, attachments };
      setAttachments([]);
    } else {
      // 建议提问未清空过输入框，丢弃可能残留的旧暂存，防止失败时回显错乱
      pendingSendRef.current = null;
    }

    let conversationId = activeId;
    if (!conversationId) {
      creatingConversationRef.current = true;
      setCreating(true);
      try {
        const conversation = await createConversation(getConversationTitle(content));
        conversationId = conversation.id;
        // 先切换 URL 到会话详情，再立即开始流式输出
        navigate(ROUTE_PATH.conversation(conversation.id), { replace: true });
        void queryClient.invalidateQueries({ queryKey: conversationsKey });
      } catch {
        toast.error('会话创建失败，请检查服务连接后重试。');
        // 会话没建起来即为发送失败，立即回显
        restorePendingSend(content);
        return;
      } finally {
        creatingConversationRef.current = false;
        setCreating(false);
      }
    }

    // 创建会话期间可能已有其他流开始（如点了重新生成），放弃本次发送并回显，避免内容丢失
    if (activeStreamRef.current) {
      restorePendingSend(content);
      return;
    }
    // 发送新消息时先定位到最新问答，之后用户向上滚动会暂停自动跟随
    shouldAutoScrollRef.current = true;
    void startStream({
      conversationId,
      content,
      model: requestModel,
      thinking,
      attachments: contentOverride === undefined ? attachments : [],
    });
  }

  function handleSelectConversation(id: string) {
    setDrawerOpen(false);
    if (id === activeId) return;
    navigate(ROUTE_PATH.conversation(id));
  }

  function handleCreateConversation() {
    if (creatingConversationRef.current) return;
    // 不主动停止生成：离开会话由 useChatStream 软断开，服务端继续后台生成并标记未读
    setDraft('');
    setAttachments([]);
    setDrawerOpen(false);
    navigate(ROUTE_PATH.chat);
  }

  async function handleDeleteConversation(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await deleteConversation(id);
      queryClient.removeQueries({ queryKey: messagesKey(id), exact: true });
      // 被删除的会话不再展示转圈与未读红点
      useConversationStatusStore.getState().clearGenerating(id);
      useConversationStatusStore.getState().markRead(id);
      if (id === activeId) {
        stopStreaming();
        setDraft('');
        setAttachments([]);
        navigate(ROUTE_PATH.chat, { replace: true });
      }
      await queryClient.invalidateQueries({ queryKey: conversationsKey });
      toast.success('会话已删除');
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRenameConversation(id: string, title: string): Promise<boolean> {
    const trimmed = title.trim();
    if (!trimmed) {
      toast.warning('标题不能为空');
      return false;
    }
    try {
      await updateConversation(id, { title: trimmed });
      await queryClient.invalidateQueries({ queryKey: conversationsKey });
      toast.success('会话已重命名');
      return true;
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
      return false;
    }
  }

  async function handleTogglePin(id: string, pinned: boolean) {
    try {
      await updateConversation(id, { pinned });
      await queryClient.invalidateQueries({ queryKey: conversationsKey });
      toast.success(pinned ? '会话已置顶' : '已取消置顶');
    } catch {
      // 失败详情由 http 拦截器统一提示，避免重复弹窗
    }
  }

  // 通过 ref 引用最新的 startStream，避免回调随每次渲染变化导致消息行重复渲染
  const startStreamRef = useRef(startStream);
  startStreamRef.current = startStream;

  const handlePreviewAttachment = useCallback((attachment: MessageAttachment) => {
    setPreviewAttachment(attachment);
  }, []);

  /** 供重试/重新生成读取最新的失败信息与可见消息，保持回调引用稳定（消息行 memo 依赖） */
  const promptSourceRef = useRef({ failures, visibleMessages });
  promptSourceRef.current = { failures, visibleMessages };

  /** 重新生成/重试需要原提问：文件+文本组合的提问正文可能为空，附件也算有效提问 */
  const getPromptForAssistant = useCallback(
    (assistant: Message): { content: string; hasAttachments: boolean } => {
      const { failures, visibleMessages } = promptSourceRef.current;
      const failure = failures[assistant.id];
      const assistantIndex = visibleMessages.findIndex((item) => item.id === assistant.id);
      const previousUser = findPreviousUserMessage(visibleMessages, assistantIndex);
      return {
        content: failure ? failure.content : previousUser?.content ?? '',
        hasAttachments: Boolean(previousUser?.attachments?.length),
      };
    },
    [],
  );

  const handleRetry = useCallback(
    (assistant: Message) => {
      if (!activeId || activeStreamRef.current) return;
      const { content, hasAttachments } = getPromptForAssistant(assistant);
      if (!content && !hasAttachments) return;
      void startStreamRef.current({
        conversationId: activeId,
        content,
        regenerate: true,
        model: requestModel,
        thinking,
        replaceAssistantId: assistant.id,
        targetMessageId: assistant.id,
      });
    },
    [activeId, activeStreamRef, getPromptForAssistant, requestModel, thinking],
  );

  const handleRegenerate = useCallback(
    (assistant: Message) => {
      if (!activeId || activeStreamRef.current) return;
      const { content, hasAttachments } = getPromptForAssistant(assistant);
      if (!content && !hasAttachments) {
        toast.warning('未找到对应的提问，暂时无法重新生成。');
        return;
      }
      void startStreamRef.current({
        conversationId: activeId,
        content,
        regenerate: true,
        model: requestModel,
        thinking,
        replaceAssistantId: assistant.id,
        targetMessageId: assistant.id,
      });
    },
    [activeId, activeStreamRef, getPromptForAssistant, requestModel, thinking],
  );

  /** 最近会话「更多」菜单：分享指定会话为链接 */
  async function handleShareConversationFromList(conversation: Conversation) {
    if (sharing) return;
    setSharing(true);
    try {
      const { token } = await createConversationShare(conversation.id);
      setShareUrl(`${window.location.origin}${ROUTE_PATH.share(token)}`);
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } catch {
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } finally {
      setSharing(false);
    }
  }

  /** 详情页勾选开关：开启生成/复用链接，关闭后链接立即失效 */
  async function handleToggleShare(checked: boolean) {
    if (!activeId || sharing) return;
    setSharing(true);
    try {
      if (checked) {
        const { token } = await createConversationShare(activeId);
        setShareUrl(`${window.location.origin}${ROUTE_PATH.share(token)}`);
        setShareEnabled(true);
      } else {
        await disableConversationShare(activeId);
        setShareUrl(null);
        setShareEnabled(false);
        toast.success('已关闭链接分享');
      }
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } catch {
      void queryClient.invalidateQueries({ queryKey: conversationsKey });
    } finally {
      setSharing(false);
    }
  }

  async function handleCopyShareUrl() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('链接已复制');
    } catch {
      toast.error('复制失败，请手动选择链接复制');
    }
  }

  /** 退出登录前二次确认，防止误触；接口失败也照常清理本地登录态 */
  function confirmLogout() {
    Modal.confirm({
      title: '退出登录',
      content: '确定要退出当前账号吗？退出后需要重新登录。',
      okText: '退出登录',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await logout();
        } catch {
          // 接口失败也继续清理本地状态，避免残留登录态
        }
        useAuthStore.getState().clearAuth();
        // 清空查询缓存，避免上一个账号的会话数据泄漏到重新登录后
        queryClient.clear();
        useConversationStatusStore.getState().clear();
        navigate(ROUTE_PATH.login, { replace: true });
      },
    });
  }

  /** 服务端生成中的会话：侧边栏操作按钮展示转圈（含后台生成，刷新后由持久化恢复） */
  const generatingIds = useMemo(() => new Set(generatingList), [generatingList]);
  /** 生成完成但尚未查看的会话：侧边栏展示未读红点 */
  const unreadList = useConversationStatusStore((state) => state.unreadIds);
  const unreadIds = useMemo(() => new Set(unreadList), [unreadList]);

  const sidebar = (
    <ConversationSidebar
      conversations={conversations}
      activeId={activeId}
      total={conversationsQuery.data?.pages[0]?.total ?? conversations.length}
      loading={conversationsQuery.isLoading}
      loadFailed={conversationsQuery.isError && !conversationsQuery.data}
      creating={creating}
      deletingId={deletingId}
      generatingIds={generatingIds}
      unreadIds={unreadIds}
      hasMore={Boolean(conversationsQuery.hasNextPage)}
      loadingMore={conversationsQuery.isFetchingNextPage}
      onCreate={handleCreateConversation}
      onSelect={handleSelectConversation}
      onDelete={(id) => void handleDeleteConversation(id)}
      onRename={handleRenameConversation}
      onTogglePin={(id, pinned) => void handleTogglePin(id, pinned)}
      onShare={handleShareConversationFromList}
      onLoadMore={() => void conversationsQuery.fetchNextPage()}
      onRetryLoad={() => void conversationsQuery.refetch()}
      user={authStore?.user}
      onAnalytics={() => {
        setDrawerOpen(false);
        navigate(ROUTE_PATH.analytics);
      }}
      onLogout={confirmLogout}
    />
  );

  return (
    <div className="app-shell">
      <header className="app-topbar">
        <div className="app-brand-area">
          <Button
            type="text"
            className="app-mobile-menu-button"
            icon={<MenuOutlined />}
            onClick={() => setDrawerOpen(true)}
            aria-label="打开会话列表"
          />
          <BrandLogo />
          <div className="app-brand-copy">
            <div>
              <strong>掌柜</strong>
              <span>商家经营参谋</span>
            </div>
            <small>MERCHANT ADVISOR</small>
          </div>
        </div>
      </header>

      <div className="app-workspace">
        <aside
          className={`app-desktop-sidebar${sidebarCollapsed ? ' is-collapsed' : ''}${
            sidebarSnapTick ? ' sidebar-no-transition' : ''
          }`}
          aria-hidden={sidebarCollapsed}
        >
          {sidebar}
        </aside>
        <Drawer
          className="app-mobile-sidebar-drawer"
          placement="left"
          width={286}
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          closable={false}
          styles={{ body: { padding: 0 } }}
        >
          {sidebar}
        </Drawer>

        <main className={`chat-panel ${selectMode ? 'is-share-select' : ''}`}>
          <ChatHeader
            selectMode={selectMode}
            onExitSelect={exitSelectMode}
            sidebarCollapsed={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            onCollapseSidebar={() => setSidebarCollapsed(true)}
            onCreateConversation={handleCreateConversation}
            sidebar={sidebar}
            title={activeConversation?.title || '新会话'}
            activeConversationId={activeId}
            hasActiveConversation={Boolean(activeId)}
            shareEnabled={shareEnabled}
            sharing={sharing}
            onToggleShare={(checked) => void handleToggleShare(checked)}
            onOpenSharePreview={() => setPreviewingShare(true)}
          />

          <ChatMessages
            scrollRef={messageScrollRef}
            onScroll={handleMessagesScroll}
            activeId={activeId}
            messages={messages}
            loading={messagesQuery.isLoading}
            loadFailed={messagesQuery.isError}
            onReload={() => void messagesQuery.refetch()}
            displayItems={displayItems}
            /* 分享勾选用可分享分组（剔除失败回答），删除勾选用完整分组 */
            messageGroupMap={selectMode === 'share' ? shareGroupMap : messageGroupMap}
            selectMode={selectMode}
            selectedMessageIds={selectedMessageIds}
            failures={failures}
            activeStream={activeStream}
            onRetry={handleRetry}
            onRegenerate={handleRegenerate}
            onShare={handleShareMessage}
            onDelete={handleDeleteMessage}
            onToggleSelect={toggleMessageSelection}
            onSelectSuggestion={(question) => void handleSend(question)}
            onPreviewAttachment={handlePreviewAttachment}
          />

          {selectMode ? (
            <ShareSelectBar
              mode={selectMode}
              selectedCount={selectedMessageIds.size}
              allSelected={allShareSelected}
              maxShareMessages={MAX_SHARE_MESSAGES}
              sharing={sharing}
              onToggleAll={toggleAllVisibleShare}
              onExportImage={() => setPreviewingShare(true)}
              onCopyLink={() => void handleCopySelectedShare()}
              onDelete={() => void handleDeleteSelectedMessages()}
            />
          ) : (
            <Composer
              value={draft}
              disabled={creating || messagesQuery.isLoading || uploading}
              isStreaming={Boolean(activeStream)}
              uploading={uploading}
              attachments={attachments}
              models={aiModels}
              model={selectedModel}
              showModelSelect={showModelSelect}
              thinking={thinking}
              onThinkingChange={setThinking}
              onChange={setDraft}
              onModelChange={setSelectedModel}
              onUpload={(file) => void handleUpload(file)}
              onRemoveAttachment={(id) =>
                setAttachments((current) => current.filter((item) => item.id !== id))
              }
              onPreviewAttachment={handlePreviewAttachment}
              onSend={() => void handleSend()}
              onStop={stopStreaming}
            />
          )}

        </main>

        {previewAttachment && (
          <AttachmentPreview
            key={previewAttachment.id}
            attachment={previewAttachment}
            // 退场动画有 300ms 延迟：只清理仍是自己的那条，避免误关刚打开的新预览
            onClose={() =>
              setPreviewAttachment((current) =>
                current?.id === previewAttachment.id ? null : current,
              )
            }
          />
        )}
      </div>

      {/* 离屏导出卡片：预览打开期间挂载在视口外，点击复制/下载时才由 html2canvas 转换 */}
      {previewingShare && sharePreviewDisplayItems.length > 0 && (
        <div className="share-export-capture" aria-hidden="true">
          <div className="share-export-card" ref={exportRef}>
            <div className="share-export-head">
              <span className="share-export-brand">掌柜</span>
              <span className="share-export-sub">经营会话分享</span>
            </div>
            <div className="share-export-messages">
              <MessageList displayItems={sharePreviewDisplayItems} />
            </div>
            <div className="share-export-foot">由掌柜生成的经营分析内容</div>
          </div>
        </div>
      )}

      <SharePreviewModal
        open={previewingShare}
        messages={sharePreviewMessages}
        onClose={() => setPreviewingShare(false)}
        onCopyImage={handleCopyShareImage}
        onDownloadImage={handleDownloadShareImage}
      />

      <Modal
        title="分享这段会话"
        open={Boolean(shareUrl)}
        onCancel={() => setShareUrl(null)}
        footer={[
          <Button
            key="copy"
            type="primary"
            icon={<CopyOutlined />}
            onClick={() => void handleCopyShareUrl()}
          >
            复制链接
          </Button>,
        ]}
      >
        <p className="share-modal-tip">任何拿到链接的人都可以查看这段对话（只读）。</p>
        <Input
          readOnly
          value={shareUrl ?? ''}
          onFocus={(event) => event.currentTarget.select()}
        />
      </Modal>
    </div>
  );
}
