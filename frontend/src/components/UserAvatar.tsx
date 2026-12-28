import { UserOutlined } from '@ant-design/icons';
import { Avatar } from 'antd';
import type { User } from '@/types/auth';

interface UserAvatarProps {
  user?: User | null;
  /** 尺寸（px），默认 30 */
  size?: number;
  className?: string;
}

/**
 * 用户头像：有头像图片时直接展示；否则展示品牌渐变的默认头像。
 */
export function UserAvatar({ user, size = 30, className }: UserAvatarProps) {
  if (user?.avatar) {
    return <Avatar src={user.avatar} size={size} className={className} />;
  }
  return (
    <Avatar
      size={size}
      className={className}
      icon={<UserOutlined />}
      style={{
        color: '#fff',
        fontWeight: 600,
        background: 'linear-gradient(135deg, #4977ff, #6246d9)',
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.28)',
      }}
    />
  );
}
