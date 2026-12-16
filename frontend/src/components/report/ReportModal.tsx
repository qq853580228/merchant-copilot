import { Button, Input, Modal } from 'antd';
import { useEffect, useState } from 'react';
import { submitReport } from '@/api/client';
import { REPORT_CATEGORIES, type ReportTargetType } from '@/constants/report';
import { toast } from '@/utils/toast';
import '@/styles/ai-widgets.css';

const { TextArea } = Input;

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  targetType: ReportTargetType;
  targetId: string;
  /** 弹窗标题：消息级默认「举报」，对话级用「反馈与举报」 */
  title?: string;
  /** 举报分类，默认主应用完整列表；分享页传精简列表 */
  categories?: readonly string[];
}

/**
 * 举报弹窗：分类 chips + 补充描述（0/500）。
 * 提交 POST /api/report；分享页未登录也可提交（后端允许匿名）。
 */
export function ReportModal({
  open,
  onClose,
  targetType,
  targetId,
  title = '举报',
  categories = REPORT_CATEGORIES,
}: ReportModalProps) {
  const [category, setCategory] = useState<string | null>(null);
  const [detail, setDetail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 每次打开重置，避免上一次的分类/描述残留
  useEffect(() => {
    if (open) {
      setCategory(null);
      setDetail('');
      setSubmitting(false);
    }
  }, [open]);

  const handleSubmit = async () => {
    if (!category || submitting) return;
    setSubmitting(true);
    try {
      await submitReport({
        targetType,
        targetId,
        category,
        detail: detail.trim() || undefined,
      });
      toast.success('举报已提交，我们会尽快处理');
      onClose();
    } catch {
      toast.error('举报提交失败，请稍后重试');
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={title}
      footer={[
        <Button key="cancel" onClick={onClose} disabled={submitting}>
          取消
        </Button>,
        <Button
          key="submit"
          type="primary"
          loading={submitting}
          disabled={!category}
          onClick={() => void handleSubmit()}
        >
          提交
        </Button>,
      ]}
      onCancel={onClose}
      width={420}
    >
      <div className="report-categories" role="radiogroup" aria-label="举报分类">
        {categories.map((item) => (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={category === item}
            className={`report-category${category === item ? ' is-active' : ''}`}
            onClick={() => setCategory(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <TextArea
        className="report-detail"
        rows={5}
        maxLength={500}
        showCount
        value={detail}
        placeholder="我们想知道你举报的原因，你可以描述你遇到的问题。"
        onChange={(event) => setDetail(event.target.value)}
      />
      {/* showCount 塌陷 */}
      <div style={{height: "10px"}} />
    </Modal>
  );
}
