import { useQuery } from '@tanstack/react-query';
import { Table } from 'antd';
import { http, unwrap } from '@/api/http';

/** 审计日志表格（T3.2）：登录/导入/改密留痕，契约见 /api/admin/audit-logs */
interface AuditLogItem {
  id: number;
  merchantId: number | null;
  userId: number | null;
  username: string | null;
  action: string;
  detail: string | null;
  createdAt: string;
}

const ACTION_LABELS: Record<string, string> = {
  LOGIN: '登录',
  LOGIN_FAILED: '登录失败',
  CHANGE_PASSWORD: '修改密码',
  IMPORT: '数据导入',
};

export function AuditLogPage() {
  const logsQuery = useQuery({
    queryKey: ['admin', 'audit-logs'],
    queryFn: async () =>
      unwrap<AuditLogItem[]>(
        await http.get<AuditLogItem[]>('/api/admin/audit-logs', { params: { page: 0, size: 100 } }),
      ),
  });

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '时间', dataIndex: 'createdAt', width: 200 },
    {
      title: '用户',
      dataIndex: 'username',
      render: (value: string | null, record: AuditLogItem) =>
        value ?? (record.userId != null ? `#${record.userId}` : '-'),
    },
    {
      title: '动作',
      dataIndex: 'action',
      render: (value: string) => ACTION_LABELS[value] ?? value,
    },
    {
      title: '商户',
      dataIndex: 'merchantId',
      width: 100,
      render: (value: number | null) => (value != null ? `#${value}` : '-'),
    },
    { title: '明细', dataIndex: 'detail' },
  ];

  return (
    <div style={{ padding: 'var(--page-padding)' }}>
      <h2>审计日志</h2>
      <Table<AuditLogItem>
        rowKey="id"
        loading={logsQuery.isLoading}
        columns={columns}
        dataSource={logsQuery.data}
        pagination={false}
      />
    </div>
  );
}
