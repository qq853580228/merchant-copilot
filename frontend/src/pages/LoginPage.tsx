import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { fetchCaptcha, login } from '@/api/auth';
import { errorCodePrompt } from '@/api/errorCode';
import { AuthLayout } from '@/components/AuthLayout';
import { CaptchaField } from '@/components/CaptchaField';
import { ROUTE_PATH } from '@/constants/route';
import { useAuthStore } from '@/store/auth';
import type { CaptchaResponse, User } from '@/types/auth';
import { captchaRules, loginPasswordRules, trimValue, usernameRules } from '@/utils/validation';
import { toast } from '@/utils/toast';
import { Button, Form, Input, Typography } from 'antd';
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
        toast.success('登录成功');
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
    <AuthLayout title="登录商家工作台">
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
    </AuthLayout>
  );
}
