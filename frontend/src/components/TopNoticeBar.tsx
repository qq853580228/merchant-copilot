import { CloseOutlined } from '@ant-design/icons';
import { useEffect, useRef, useState } from 'react';

interface TopNoticeBarProps {
  /** 循环滚动的提示文案 */
  message: string;
  /** 语义色调：info 常规提示，warning 需要用户注意 */
  tone?: 'info' | 'warning';
  /** 传入才显示关闭按钮 */
  onClose?: () => void;
}

/** 全局顶部通栏提示（横向滚动）：冷启动、系统公告等全局提示复用 */
export function TopNoticeBar({ message, tone = 'info', onClose }: TopNoticeBarProps) {
  const marqueeRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  // 文案超出可视宽度才滚动：大屏放得下时静态居中，避免复制文案重复露出两份
  const [scrollable, setScrollable] = useState(false);

  useEffect(() => {
    const marquee = marqueeRef.current;
    const text = textRef.current;
    if (!marquee || !text) return;

    const update = () => setScrollable(text.scrollWidth > marquee.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(marquee);
    return () => observer.disconnect();
  }, [message]);

  return (
    <div className={`notice-bar notice-${tone}`} role="status" aria-live="polite">
      <div
        className={`notice-marquee${scrollable ? '' : ' notice-marquee-static'}`}
        ref={marqueeRef}
      >
        <div
          className={`notice-track ${scrollable ? 'notice-track-scrolling' : 'notice-track-static'}`}
        >
          <span className="notice-text" ref={textRef}>
            {message}
          </span>
          {scrollable && (
            // 复制一份文案：轨道位移 -50% 后首尾衔接，形成无缝循环
            <span className="notice-text" aria-hidden="true">
              {message}
            </span>
          )}
        </div>
      </div>
      {onClose && (
        <button type="button" className="notice-close" onClick={onClose} aria-label="关闭提示">
          <CloseOutlined />
        </button>
      )}
    </div>
  );
}
