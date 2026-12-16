import { ThunderboltFilled } from '@ant-design/icons';

interface BrandLogoProps {
  /** 渲染尺寸（px），默认 36 */
  size?: number;
  /** 附加类名（如登录页的 login-brand-logo，用于外层间距） */
  className?: string;
}

/**
 * 品牌 Logo：渐变圆角瓷砖 + 闪电标记，单独封装 ThunderboltFilled。
 * 侧边栏、移动端顶栏、登录/注册共用，保证品牌视觉与尺寸一致；
 * 尺寸走内联样式，样式本体集中在 .app-brand-logo。
 */
export function BrandLogo({ size = 36, className }: BrandLogoProps) {
  const classes = className ? `app-brand-logo ${className}` : 'app-brand-logo';
  return (
    <span
      className={classes}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.52) }}
      aria-hidden="true"
    >
      <ThunderboltFilled />
    </span>
  );
}
