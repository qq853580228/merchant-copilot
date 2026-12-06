import { LockOutlined, ThunderboltFilled, UserOutlined } from '@ant-design/icons';
import { login } from '@/api/auth';
import { ROUTE_PATH } from '@/constants/route';
import { useAuthStore } from '@/store/auth';
import type { User } from '@/types/auth';
import { Button, Card, Form, Input, Typography } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const isDemoAuth = import.meta.env.VITE_DEMO_AUTH !== 'false';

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
  const [form] = Form.useForm();

  async function handleFinish(values: { username: string; password: string }) {
    setLoading(true);
    try {
      if (isDemoAuth) {
        // 演示模式：不调用后端登录接口，直接写入模拟登录态，保证前端架构可独立运行
        await new Promise((resolve) => setTimeout(resolve, 300));
        setTokens('demo-access-token', 'demo-refresh-token');
        setUser(DEMO_USER);
      } else {
        const result = await login(values);
        setTokens(result.accessToken, result.refreshToken);
        setUser(result.user);
      }
      navigate(ROUTE_PATH.root, { replace: true });
    } catch {
      // http 拦截器已统一提示错误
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
            rules={[{ required: true, message: '请输入账号' }]}
            initialValue="admin"
          >
            <Input prefix={<UserOutlined />} placeholder="请输入账号" size="large" />
          </Form.Item>
          <Form.Item
            label="密码"
            name="password"
            rules={[{ required: true, message: '请输入密码' }]}
            initialValue="Admin@123"
          >
            <Input.Password prefix={<LockOutlined />} placeholder="请输入密码" size="large" />
          </Form.Item>
          <Form.Item style={{ marginBottom: 0 }}>
            <Button type="primary" htmlType="submit" block size="large" loading={loading}>
              登 录
            </Button>
          </Form.Item>
        </Form>
      </Card>
    </div>
  );
}
