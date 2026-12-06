import type { ThemeConfig } from 'antd';

export const themeConfig: ThemeConfig = {
  token: {
    colorPrimary: '#315efb',
    colorInfo: '#315efb',
    colorText: '#1c2538',
    colorTextSecondary: '#697386',
    colorBgLayout: '#f5f7fb',
    borderRadius: 10,
    fontFamily:
      "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif",
  },
  components: {
    Button: { controlHeight: 38, fontWeight: 500 },
  },
};
