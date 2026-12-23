import { Button, Input } from 'antd';
import type { CaptchaResponse } from '@/types/auth';

interface CaptchaFieldProps {
  value?: string;
  onChange?: (value: string) => void;
  captcha: CaptchaResponse | null;
  loading: boolean;
  onRefresh: () => void;
}

/**
 * 验证码输入 + 刷新图片的组合控件。
 * Form.Item 只会给直接子元素注入 value/onChange，因此这里必须自己转发，
 * 否则表单状态和输入框内容会不一致（例如清空表单后输入框仍显示旧验证码）。
 */
export function CaptchaField({ value, onChange, captcha, loading, onRefresh }: CaptchaFieldProps) {
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <Input
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        placeholder="请输入验证码"
        size="large"
        maxLength={4}
        style={{ flex: 1 }}
      />
      {captcha?.image ? (
        <img
          src={captcha.image}
          alt="验证码"
          title="点击刷新验证码"
          onClick={onRefresh}
          style={{
            height: 40,
            cursor: 'pointer',
            borderRadius: 6,
            border: '1px solid #d9d9d9',
          }}
        />
      ) : (
        <Button size="large" loading={loading} onClick={onRefresh}>
          加载
        </Button>
      )}
    </div>
  );
}
