import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { fetchCaptcha, login } from '@/api/auth';
import { errorCodePrompt } from '@/api/errorCode';
import { BrandLogo } from '@/components/BrandLogo';
import { ROUTE_PATH } from '@/constants/route';
import { useAuthStore } from '@/store/auth';
import type { CaptchaResponse, User } from '@/types/auth';
import { captchaRules, loginPasswordRules, trimValue, usernameRules } from '@/utils/validation';
import { toast } from '@/utils/toast';
import { Button, Card, Form, Input, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

// 仅显式 true 时启用演示登录，缺省走真实鉴权（避免生产构建漏配 env 时静默降级）
const isDemoAuth = import.meta.env.VITE_DEMO_AUTH === 'true';

const DEMO_USER: User = {
  id: 'demo-user',
  username: 'admin',
  nickname: '演示商家',
  roles: ['admin'],
  permissions: ['*'],
};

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
function CaptchaField({ value, onChange, captcha, loading, onRefresh }: CaptchaFieldProps) {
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

export function LoginPage() {
  const navigate = useNavigate();
  const setTokens = useAuthStore((state) => state.setTokens);
  const setUser = useAuthStore((state) => state.setUser);
  const [loading, setLoading] = useState(false);
  const [captcha, setCaptcha] = useState<CaptchaResponse | null>(null);
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const [form] = Form.useForm();

  async function loadCaptcha() {
    setCaptchaLoading(true);
    try {
      setCaptcha(await fetchCaptcha());
    } catch {
      // http 拦截器已统一提示
    } finally {
      setCaptchaLoading(false);
    }
  }

  useEffect(() => {
    if (!isDemoAuth) void loadCaptcha();
  }, []);

  async function handleFinish(values: { username: string; password: string; captchaCode?: string }) {
    if (!isDemoAuth && !captcha) {
      toast.warning('验证码尚未加载，请稍候');
      return;
    }
    setLoading(true);
    try {
      if (isDemoAuth) {
        // 演示模式：不调用后端登录接口，直接写入模拟登录态，保证前端架构可独立运行
        await new Promise((resolve) => setTimeout(resolve, 300));
        setTokens('demo-access-token', 'demo-refresh-token');
        setUser(DEMO_USER);
      } else {
        const result = await login({
          username: values.username.trim(),
          password: values.password,
          captchaId: captcha!.captchaId,
          captchaCode: (values.captchaCode || '').trim(),
        });
        setTokens(result.accessToken, result.refreshToken);
        setUser(result.user);
      }
      navigate(ROUTE_PATH.root, { replace: true });
    } catch (error) {
      toast.error(errorCodePrompt.resolve(error, '登录失败，请稍后重试'));
      // 登录失败后刷新一次性验证码；用 resetFields 同时清空输入和旧的校验状态
      if (!isDemoAuth) {
        form.resetFields(['captchaCode']);
        void loadCaptcha();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-brand">
        <BrandLogo size={60} className="login-brand-logo" />
        <h1>掌柜</h1>
        <p>看懂经营数据，给出可执行的行动建议</p>
      </div>

      <Card className="login-card" bordered={false}>
        <Typography.Title level={3} style={{ marginTop: 0 }}>
          登录商家工作台
        </Typography.Title>
        {isDemoAuth && (
          <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
            当前为演示模式，任意账号密码均可登录体验前端能力。
          </Typography.Text>
        )}

        <Form form={form} layout="vertical" onFinish={handleFinish} autoComplete="off">
          <Form.Item
            label="账号"
            name="username"
            rules={usernameRules}
            normalize={trimValue}
            initialValue="admin"
          >
            <Input prefix={<UserOutlined />} placeholder="请输入账号" size="large" maxLength={20} />
          </Form.Item>
          <Form.Item label="密码" name="password" initialValue="666666" rules={loginPasswordRules}>
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="请输入密码"
              size="large"
              maxLength={64}
            />
          </Form.Item>
          {!isDemoAuth && (
            <Form.Item
              label="验证码"
              name="captchaCode"
              rules={captchaRules}
              normalize={trimValue}
            >
              <CaptchaField
                captcha={captcha}
                loading={captchaLoading}
                onRefresh={() => void loadCaptcha()}
              />
            </Form.Item>
          )}
          <Form.Item style={{ marginBottom: 8 }}>
            <Button type="primary" htmlType="submit" block size="large" loading={loading}>
              登 录
            </Button>
          </Form.Item>
          {!isDemoAuth && (
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              还没有账号？
              <Button
                type="link"
                size="small"
                style={{ padding: 0 }}
                onClick={() => navigate(ROUTE_PATH.register)}
              >
                立即注册
              </Button>
            </Typography.Text>
          )}
        </Form>
      </Card>
    </div>
  );
}
