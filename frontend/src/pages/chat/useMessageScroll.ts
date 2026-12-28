import { useLayoutEffect, useEffect, useRef, useState, type RefObject, type UIEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { listMessagePage } from '@/api/client';
import { streamScrollHook } from '@/store/streamingMessage';
import type { Message, MessagePage } from '@/types';
import { MESSAGE_PAGE_SIZE, messagesKey, type ActiveStream } from './messages';

/**
 * 「贴合列表末尾」的判定容差：仅为亚像素取整误差（scrollTop 贴底回读可能
 * 差零点几像素），**不是底部容错区间**。离开末尾超过 1px 即离开末尾，
 * 没有 80px 之类的宽松区——轻微上移一小段也必须立刻进入阅读模式。
 */
const FOLLOW_END_EPS_PX = 1;

/**
 * 回答定稿后的收尾贴底窗口（ms）：流结束时最后一行的布局还会再变一次——
 * 操作条出现（约 33px）、思考面板兜底收起、Markdown 终稿重排（表格/代码块转正）。
 * 这些都是 activeStream 置空之后的高度变化，而贴底只在流式期间生效，残留的
 * 高度差（几像素到几十像素）会被几何判定当成「离开末尾」而切进阅读模式。
 * 跟随态在窗口内继续贴底补齐，用户主动上移则立即让路。
 */
const STREAM_SETTLE_MS = 500;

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
 * 恢复跟随由滚动事件或内容尺寸变化按「贴合末尾」几何判定。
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

interface UseMessageScrollOptions {
  activeId: string | null;
  messages: Message[];
  /** react-query 结果的结构化子集：只需 isSuccess 与 data（分页数据由 ChatPage 合并维护） */
  messagesQuery: { isSuccess: boolean; data: MessagePage | undefined };
  activeStream: ActiveStream | null;
  activeStreamRef: RefObject<ActiveStream | null>;
}

/**
 * 消息区滚动跟随（从 ChatPage 抽出，行为与原实现一致）：
 * - 首屏进入会话直接贴底（虚拟列表/富文本测量期间持续校正 2.5s）
 * - 流式期间贴底跟随；用户上移进入阅读模式，贴合末尾（≤1px）才恢复
 * - 向上滚动到顶附近加载更早消息，插入后的视口补偿由 ChatMessages 在绘制前完成
 * - 通过 streamingMessage store 的 streamScrollHook 接收流式增量后的微任务滚动
 */
export function useMessageScroll({
  activeId,
  messages,
  messagesQuery,
  activeStream,
  activeStreamRef,
}: UseMessageScrollOptions) {
  const queryClient = useQueryClient();
  const messageScrollRef = useRef<HTMLDivElement>(null);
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
  /** 流结束后的收尾贴底窗口：期间尺寸观察器不参与跟随判定，避免与贴底竞争 */
  const settlePinningRef = useRef(false);
  /** 上一轮的流式状态：识别「流刚结束」这次跃迁，并让尺寸观察器跳过交接窗口 */
  const wasStreamingRef = useRef(false);
  const loadingOlderRef = useRef(false);
  /**
   * 是否处于贴底跟随（驱动「回到底部」按钮显隐的 state）。
   * 判定仍以 shouldAutoScrollRef 为准（滚动微任务同步读取），每次写 ref 处
   * 同步一份到 state；同值更新 React 会跳过渲染，不会带来额外开销。
   */
  const [isFollowing, setIsFollowing] = useState(true);

  /** 发送新消息时调用：从「阅读模式」切回「贴底跟随」 */
  function resumeFollow() {
    shouldAutoScrollRef.current = true;
    setIsFollowing(true);
  }

  /**
   * 「回到底部」按钮：贴底并恢复跟随。
   * 属于用户主动操作，允许接管滚动——平滑滚回末尾，期间的滚动事件会按
   * 「贴合末尾」几何判定维持跟随；流式进行中下一个增量的贴底会立即对齐。
   */
  function jumpToBottom() {
    const container = messageScrollRef.current;
    if (!container) return;
    shouldAutoScrollRef.current = true;
    setIsFollowing(true);
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
  }

  /**
   * 展开/折叠内容只改变列表高度、滚动偏移不变，浏览器也不派发 scroll；
   * 跟随态若只由 scroll 事件驱动就会与几何事实脱节：
   * - 折叠后滚动条消失却仍是阅读模式，「回到底部」按钮残留；
   * - 展开后视口已离开末尾却仍算跟随，按钮不出现，用户没有回底入口。
   * 因此尺寸变化时按几何重新判定两个方向。
   * 但流式期间不介入：贴底写入由布局效果与流式微任务钩子独占，观察器若在
   * 「内容已长高、贴底尚未执行」的窗口里参与判定，就会与贴底竞争，
   * 表现为滚动条一顶一顶地抖。
   */
  useEffect(() => {
    if (!activeId) return;
    const container = messageScrollRef.current;
    if (!container) return;

    const syncFollowState = () => {
      // 流式期间贴底由布局效果与微任务钩子独占，末尾收尾窗口由贴底钩子独占：
      // 观察器一律不介入，避免「内容已长高、贴底尚未执行」的窗口里反推阅读模式。
      // wasStreamingRef 覆盖「流已结束、收尾效果尚未执行」的交接窗口：流式行的
      // 估算高度被实测值替换时列表会先缩高（短回答从 160px 估到一行高），浏览器
      // 钳制 scrollTop，若此刻按几何反推就会把贴底的跟随态误判成阅读模式，收尾
      // 效果看到跟随态为 false 直接退出，最后几像素再也补不上。
      if (activeStreamRef.current || settlePinningRef.current || wasStreamingRef.current) return;
      const atEnd =
        container.scrollHeight - container.scrollTop - container.clientHeight <=
        FOLLOW_END_EPS_PX;
      if (atEnd === shouldAutoScrollRef.current) return;
      // 首屏贴底期间内容仍在测量长高：只允许「回到末尾→退出阅读」，
      // 反推阅读会让贴底提前让路
      if (!atEnd && initialPinningRef.current) return;
      shouldAutoScrollRef.current = atEnd;
      lastKnownScrollTopRef.current = container.scrollTop;
      setIsFollowing(atEnd);
    };
    const observer = new ResizeObserver(syncFollowState);
    observer.observe(container);
    if (container.firstElementChild) observer.observe(container.firstElementChild);
    return () => observer.disconnect();
  }, [activeId, activeStreamRef]);

  /**
   * 跟随态贴底的唯一写入口：首屏定位、流式布局效果、流式微任务钩子共用，
   * 避免「判定 → 同步按钮态 → 写位置 → 回写观测基准」这套逻辑在三处重复。
   *
   * - detectUserUp：是否用 shouldPinToBottom 识别用户上移。首屏定位传 false，
   *   此时只服从跟随态（用户上移由 wheel/touchmove 提前停跟），否则虚拟列表
   *   与富文本的持续测量会把滚动事件误判成阅读。
   * - 贴底闸门可能刚切入阅读模式（用户上移），判定后把跟随态同步给「回到底部」按钮。
   * - 流式期间直接赋值贴底：每批增量都要同步跟上，走 scrollTo 对象参数没有收益；
   *   写入后回写实际位置，避免下次以贴底前的旧值为基准误判「用户上移」。
   */
  function followToEnd(container: HTMLElement, detectUserUp = true) {
    const shouldPin = detectUserUp
      ? shouldPinToBottom(container, lastKnownScrollTopRef, shouldAutoScrollRef)
      : shouldAutoScrollRef.current;
    if (detectUserUp) setIsFollowing(shouldAutoScrollRef.current);
    if (!shouldPin) return;
    container.scrollTop = container.scrollHeight;
    lastKnownScrollTopRef.current = container.scrollTop;
  }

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
    setIsFollowing(true);
    lastKnownScrollTopRef.current = null;

    // 首屏定位不识别用户上移，只服从跟随态：用户已用滚动条/键盘离开底部时立即让路
    const pin = () => followToEnd(container, false);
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
   * 流结束后的收尾贴底：定稿渲染会改变末行高度（操作条出现、思考面板收起、
   * Markdown 终稿重排），而贴底只在流式期间生效，完成后视口就停在旧末尾上，
   * 差出几像素即被判定为阅读模式。跟随态在收尾窗口内继续贴底；阅读模式不介入，
   * 用户主动上移（滚轮/触摸/滚动条）立即停止。
   */
  useEffect(() => {
    const wasStreaming = wasStreamingRef.current;
    wasStreamingRef.current = Boolean(activeStream);
    if (!wasStreaming || activeStream) return;
    const container = messageScrollRef.current;
    if (!container || !shouldAutoScrollRef.current) return;

    let raf = 0;
    let timer = 0;
    let observer: ResizeObserver | null = null;
    const stopSettling = () => {
      settlePinningRef.current = false;
      observer?.disconnect();
      observer = null;
      window.clearTimeout(timer);
      window.cancelAnimationFrame(raf);
    };
    const pin = () => followToEnd(container, false);

    settlePinningRef.current = true;
    pin();
    // 末行新高度要先经虚拟列表测量才反映到容器总高度：容器尺寸一变就补一次，
    // 再用两帧兜底「测量晚一帧」的情况
    const content = container.firstElementChild;
    if (content) {
      observer = new ResizeObserver(pin);
      observer.observe(content);
    }
    raf = window.requestAnimationFrame(pin);
    raf = window.requestAnimationFrame(() => {
      raf = window.requestAnimationFrame(pin);
    });
    timer = window.setTimeout(stopSettling, STREAM_SETTLE_MS);
    container.addEventListener('wheel', stopSettling, { once: true, passive: true });
    container.addEventListener('touchmove', stopSettling, { once: true, passive: true });

    return () => {
      stopSettling();
      container.removeEventListener('wheel', stopSettling);
      container.removeEventListener('touchmove', stopSettling);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStream]);

  /**
   * 贴底跟随用 useLayoutEffect 在绘制前同步执行：内容长高与滚动落在同一帧，
   * 浏览器不会先绘制一帧「视口被顶上去」再滚回来（滚动条一顶一顶的来源）。
   * 放在 useEffect + rAF 里则必然晚一帧，流式期间每批增量都会抖一次。
   */
  useLayoutEffect(() => {
    // 向上加载更早消息时保持当前视口：视口补偿与虚拟区间重算由 ChatMessages
    // 在本次提交的布局效果里、绘制之前完成，这里只跳过贴底逻辑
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
    if (!container) return;
    followToEnd(container);
  }, [activeId, messages, activeStream, messagesQuery.data]);

  /**
   * 流式增量 store 的贴底钩子：流式期间 ChatPage 不再随 delta 重渲染，
   * 上面的布局效果不会触发，改由 store 写入后的微任务调用这里
   * （渲染 → 本滚动 → 绘制，仍在同一帧内完成，无「先顶起再滚回」的抖动）。
   */
  const scrollStreamToBottom = () => {
    // 流终止时的收尾冲刷也会排队一次本钩子（活动流此时已置空）：
    // 按规则回答完成保持当前位置，不贴底、不回弹
    if (!activeStreamRef.current) return;
    const container = messageScrollRef.current;
    if (!container) return;
    followToEnd(container);
  };
  useEffect(() => {
    streamScrollHook.current = scrollStreamToBottom;
    return () => {
      if (streamScrollHook.current === scrollStreamToBottom) streamScrollHook.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      // 视口补偿与虚拟区间重算由 ChatMessages 在接下来这次提交的布局效果里、
      // 绘制之前完成（见 startPrependAnchor）；这里只负责等布局变化引发的
      // scroll 事件处理完再解锁，避免同一次滚动连续加载两页
      window.setTimeout(() => {
        loadingOlderRef.current = false;
      }, 200);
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
    // 状态跃迁同步给「回到底部」按钮显隐（同值更新不触发渲染）
    setIsFollowing(shouldAutoScrollRef.current);
    // 首屏贴底阶段忽略滚动事件，避免误触发向上翻页
    if (initialPinningRef.current) return;
    if (scrollTop <= 80) void loadOlderMessages();
  }

  return { messageScrollRef, handleMessagesScroll, resumeFollow, isFollowing, jumpToBottom };
}
