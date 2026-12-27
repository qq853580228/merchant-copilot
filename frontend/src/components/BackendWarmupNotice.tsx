import { useEffect, useState } from 'react';
import { TopNoticeBar } from '@/components/TopNoticeBar';
import {
  probeBackendUntilReady,
  subscribeBackendWarmup,
  type BackendWarmupState,
} from '@/api/warmup';

/** 启动瞬间不闪现：后端未在此时长内就绪才提示 */
const SHOW_DELAY = 800;

const WARMING_MESSAGE =
  '后端部署在 Render 免费实例，长时间无访问会休眠，首次打开约需 30~60 秒唤醒；期间数据会在服务就绪后自动加载，请耐心等待。';
const UNAVAILABLE_MESSAGE =
  '后端服务暂未响应，可能仍在冷启动或已休眠，请稍后刷新页面重试。';

/** 后端冷启动提示：探测健康检查唤醒实例，就绪后自动收起，也可手动关闭 */
export function BackendWarmupNotice() {
  const [state, setState] = useState<BackendWarmupState>('warming');
  const [visible, setVisible] = useState(false);
  // 手动关闭后本次页面生命周期内不再提示
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeBackendWarmup(setState);
    void probeBackendUntilReady();
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (state === 'ready') return;
    const timer = window.setTimeout(() => setVisible(true), SHOW_DELAY);
    return () => window.clearTimeout(timer);
  }, [state]);

  // 就绪后自动收起：横幅描述的是“正在唤醒”，服务已通则继续保留会误导
  if (!visible || dismissed || state === 'ready') return null;

  return (
    <TopNoticeBar
      message={state === 'unavailable' ? UNAVAILABLE_MESSAGE : WARMING_MESSAGE}
      tone={state === 'unavailable' ? 'warning' : 'info'}
      onClose={() => setDismissed(true)}
    />
  );
}
