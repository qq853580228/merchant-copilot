import { Button, Result } from 'antd';
import { useNavigate } from 'react-router-dom';
import { ROUTE_PATH } from '@/constants/route';

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <Result
      status="404"
      title="404"
      subTitle="抱歉，你访问的页面不存在。"
      extra={
        <Button type="primary" onClick={() => navigate(ROUTE_PATH.root, { replace: true })}>
          返回首页
        </Button>
      }
    />
  );
}
