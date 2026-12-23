import { LockOutlined, UserOutlined } from '@ant-design/icons';
import { fetchCaptcha, register } from '@/api/auth';
import { AuthLayout } from '@/components/AuthLayout';
import { CaptchaField } from '@/components/CaptchaField';
import { ROUTE_PATH } from '@/constants/route';
import { useAuthStore } from '@/store/auth';
import { Button, Form, Input, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CaptchaResponse } from '@/types/auth';
import {
  captchaRules,
  nicknameRules,
  registerPasswordRules,
  trimValue,
  usernameRules,
} from '@/utils/validation';
import { toast } from '@/utils/toast';

export function RegisterPage() {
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
      // http 拦截器已提示
    } finally {
      setCaptchaLoading(false);
    }
  }

  useEffect(() => {
    void loadCaptcha();
  }, []);

  async function handleFinish(values: {
    username: string;
    password: string;
    nickname?: string;
    captchaCode: string;
  }) {
    if (!captcha) {
      toast.warning('验证码尚未加载，请稍候');
      return;
    }
    setLoading(true);
    try {
      const result = await register({
        username: values.username.trim(),
        password: values.password,
        nickname: values.nickname?.trim() || undefined,
        captchaId: captcha.captchaId,
        captchaCode: values.captchaCode.trim(),
      });
      setTokens(result.accessToken, result.refreshToken);
      setUser(result.user);
      toast.success('注册成功，已为你登录');
      navigate(ROUTE_PATH.root, { replace: true });
    } catch {
      // 注册失败后刷新验证码（一次性）
      form.setFieldValue('captchaCode', '');
      void loadCaptcha();
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="创建商家账号">
      <Form form={form} layout="vertical" onFinish={handleFinish} autoComplete="off">
          <Form.Item
            label="账号"
            name="username"
            rules={usernameRules}
            normalize={trimValue}
          >
            <Input
              prefix={<UserOutlined />}
              placeholder="3-20 位账号，不含空格"
              size="large"
              maxLength={20}
            />
          </Form.Item>
          <Form.Item label="昵称（选填）" name="nickname" rules={nicknameRules} normalize={trimValue}>
            <Input placeholder="方便我们称呼你" size="large" maxLength={20} />
          </Form.Item>
          <Form.Item label="密码" name="password" rules={registerPasswordRules}>
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="6-20 位密码"
              size="large"
              maxLength={20}
            />
          </Form.Item>
          <Form.Item
            label="确认密码"
            name="confirmPassword"
            dependencies={['password']}
            rules={[
              { required: true, message: '请再次输入密码' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('password') === value) return Promise.resolve();
                  return Promise.reject(new Error('两次输入的密码不一致'));
                },
              }),
            ]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="再次输入密码"
              size="large"
              maxLength={20}
            />
          </Form.Item>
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
          <Form.Item style={{ marginBottom: 8 }}>
            <Button type="primary" htmlType="submit" block size="large" loading={loading}>
              注 册
            </Button>
          </Form.Item>
          <Typography.Text type="secondary" style={{ fontSize: 13 }}>
            已有账号？
            <Button type="link" size="small" style={{ padding: 0 }} onClick={() => navigate(ROUTE_PATH.login)}>
              去登录
            </Button>
          </Typography.Text>
      </Form>
    </AuthLayout>
  );
}
