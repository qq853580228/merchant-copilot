import { App as AntApp } from 'antd';
import { useEffect } from 'react';

const VERSION_CHECK_INTERVAL = 60_000;
const VERSION_URL = `${import.meta.env.BASE_URL}version.json`;

export function DeploymentUpdatePrompt() {
  const { modal } = AntApp.useApp();

  useEffect(() => {
    let stopped = false;
    let updateFound = false;

    const checkVersion = async () => {
      if (stopped || updateFound || document.visibilityState === 'hidden') return;

      try {
        const response = await fetch(VERSION_URL, { cache: 'no-store' });
        if (!response.ok) return;

        const data = (await response.json()) as { version?: unknown };
        if (
          stopped ||
          updateFound ||
          typeof data.version !== 'string' ||
          data.version === __APP_BUILD_VERSION__
        ) {
          return;
        }

        // 用户选择“稍后”后，本次页面生命周期内不再重复提示
        updateFound = true;
        window.clearInterval(timer);
        modal.confirm({
          title: '发现新版本',
          content: '系统已更新，刷新页面即可使用最新版本。',
          okText: '立即刷新',
          cancelText: '稍后',
          onOk: () => window.location.reload(),
        });
      } catch {
        // 网络异常时等待下次定时检测
      }
    };

    const handleFocus = () => void checkVersion();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void checkVersion();
    };
    const timer = window.setInterval(() => void checkVersion(), VERSION_CHECK_INTERVAL);

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    void checkVersion();

    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [modal]);

  return null;
}
