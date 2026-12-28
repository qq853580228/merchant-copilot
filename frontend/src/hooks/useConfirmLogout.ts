import { useQueryClient } from '@tanstack/react-query';
import { Modal } from 'antd';
import { useNavigate } from 'react-router-dom';
import { logout } from '@/api/auth';
import { ROUTE_PATH } from '@/constants/route';
import { useAuthStore } from '@/store/auth';
import { useConversationStatusStore } from '@/store/conversationStatus';
import { toast } from '@/utils/toast';

/** 退出登录前二次确认，防止误触；接口失败也照常清理本地登录态（ChatPage 侧边栏与设置页共用） */
export function useConfirmLogout() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return function confirmLogout() {
    Modal.confirm({
      title: '退出登录',
      content: '确定要退出当前账号吗？退出后需要重新登录。',
      okText: '退出登录',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: async () => {
        try {
          await logout();
        } catch {
          // 接口失败也继续清理本地状态，避免残留登录态
        }
        useAuthStore.getState().clearAuth();
        // 清空查询缓存，避免上一个账号的会话数据泄漏到重新登录后
        queryClient.clear();
        useConversationStatusStore.getState().clear();
        toast.success('退出登录成功');
        navigate(ROUTE_PATH.login, { replace: true });
      },
    });
  };
}
