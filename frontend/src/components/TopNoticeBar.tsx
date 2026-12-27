import { CloseOutlined } from '@ant-design/icons';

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
  return (
    <div className={`notice-bar notice-${tone}`} role="status" aria-live="polite">
      <div className="notice-marquee">
        <div className="notice-track">
          <span className="notice-text">{message}</span>
          {/* 复制一份文案：轨道位移 -50% 后首尾衔接，形成无缝循环 */}
          <span className="notice-text" aria-hidden="true">
            {message}
          </span>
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
