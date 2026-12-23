import { BrandLogo } from '@/components/BrandLogo';
import { Card, Typography } from 'antd';
import type { ReactNode } from 'react';

interface AuthLayoutProps {
  title: string;
  children: ReactNode;
}

/** 登录 / 注册页共用外壳：左侧品牌区 + 右侧卡片。 */
export function AuthLayout({ title, children }: AuthLayoutProps) {
  return (
    <div className="login-page">
      <div className="login-brand">
        <BrandLogo size={60} className="login-brand-logo" />
        <h1>掌柜</h1>
        <p>看懂经营数据，给出可执行的行动建议</p>
      </div>

      <Card className="login-card" bordered={false}>
        <Typography.Title level={3} style={{ marginTop: 0 }}>
          {title}
        </Typography.Title>
        {children}
      </Card>
    </div>
  );
}
