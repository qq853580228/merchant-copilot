import { DislikeOutlined, LikeOutlined } from '@ant-design/icons';
import { useState } from 'react';
import { submitFeedback } from '@/api/client';
import { toast } from '@/utils/toast';
import '@/styles/ai-widgets.css';

interface FeedbackButtonsProps {
  messageId: string;
  /** 消息流式生成中或不可反馈时禁用 */
  disabled?: boolean;
}

/**
 * 点赞/点踩：提交到 POST /api/feedback，落库 ai_message_feedback，
 * 供后续反馈率统计与 bad case 回捞。再次点击同一按钮为撤销。
 */
export function FeedbackButtons({ messageId, disabled = false }: FeedbackButtonsProps) {
  const [liked, setLiked] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (value: boolean) => {
    if (pending || disabled) return;
    const next = liked === value ? null : value;
    const previous = liked;
    setLiked(next);
    setPending(true);
    try {
      await submitFeedback({ messageId, liked: next });
    } catch {
      // 失败回滚到上一个状态，不静默丢反馈
      setLiked(previous);
      toast.error('反馈提交失败，请稍后重试');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="feedback-buttons" role="group" aria-label="反馈这条回答">
      <button
        type="button"
        aria-label="点赞"
        aria-pressed={liked === true}
        disabled={pending || disabled}
        className={`feedback-button${liked === true ? ' is-active-like' : ''}`}
        onClick={() => void submit(true)}
      >
        <LikeOutlined />
      </button>
      <button
        type="button"
        aria-label="点踩"
        aria-pressed={liked === false}
        disabled={pending || disabled}
        className={`feedback-button${liked === false ? ' is-active-dislike' : ''}`}
        onClick={() => void submit(false)}
      >
        <DislikeOutlined />
      </button>
    </div>
  );
}
