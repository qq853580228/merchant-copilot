import { App as AntApp } from 'antd';
import { useEffect } from 'react';
import { registerToastApi } from '@/utils/toast';

/** 把 AntApp 的 message 实例注册给全局 toast 队列，保证提示只有一个容器 */
export function ToastBridge() {
  const { message } = AntApp.useApp();
  useEffect(() => registerToastApi(message), [message]);
  return null;
}
