import { LockOutlined, ThunderboltFilled, UserOutlined } from '@ant-design/icons';
import { fetchCaptcha, register } from '@/api/auth';
import { ROUTE_PATH } from '@/constants/route';
import { useAuthStore } from '@/store/auth';
import { App as AntApp, Button, Card, Form, Input, Typography } from 'antd';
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

export function RegisterPage() {
  const navigate = useNavigate();
  const { message } = AntApp.useApp();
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
      message.warning('验证码尚未加载，请稍候');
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
      message.success('注册成功，已为你登录');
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
    <div className="login-page">
      <div className="login-brand">
        <div className="login-brand-logo">
          <ThunderboltFilled />
        </div>
        <h1>店策 Copilot</h1>
        <p>让 AI 看懂你的经营数据，给出可执行的行动建议</p>
      </div>

      <Card className="login-card" bordered={false}>
        <Typography.Title level={3} style={{ marginTop: 0 }}>
          创建商家账号
        </Typography.Title>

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
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Input placeholder="请输入验证码" size="large" maxLength={8} style={{ flex: 1 }} />
              {captcha?.image ? (
                <img
                  src={captcha.image}
                  alt="验证码"
                  title="点击刷新验证码"
                  onClick={() => void loadCaptcha()}
                  style={{
                    height: 40,
                    cursor: 'pointer',
                    borderRadius: 6,
                    border: '1px solid #d9d9d9',
                  }}
                />
              ) : (
                <Button size="large" loading={captchaLoading} onClick={() => void loadCaptcha()}>
                  加载
                </Button>
              )}
            </div>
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
      </Card>
    </div>
  );
}
