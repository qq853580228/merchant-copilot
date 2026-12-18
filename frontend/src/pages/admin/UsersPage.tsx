import { useQuery } from '@tanstack/react-query';
import { Select, Switch, Table } from 'antd';
import { useState } from 'react';
import { http, unwrap } from '@/api/http';

interface AdminUserItem {
  id: number;
  username: string;
  nickname: string;
  status: number;
  roles: string[];
}

interface PageResult {
  items: AdminUserItem[];
  total: number;
  page: number;
  size: number;
}

interface RoleOption {
  code: string;
  name: string;
}

const PAGE_SIZE = 20;

export function UsersPage() {
  const [page, setPage] = useState(1);

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', page],
    queryFn: async () =>
      unwrap<PageResult>(
        await http.get<PageResult>('/api/admin/users', { params: { page, size: PAGE_SIZE } }),
      ),
  });
  const rolesQuery = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: async () => unwrap<RoleOption[]>(await http.get<RoleOption[]>('/api/admin/roles')),
  });

  async function updateRoles(id: number, roleCodes: string[]) {
    await http.put(`/api/admin/users/${id}/roles`, { roleCodes });
    await usersQuery.refetch();
  }

  async function updateStatus(id: number, enabled: boolean) {
    await http.put(`/api/admin/users/${id}/status`, { enabled });
    await usersQuery.refetch();
  }

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '用户名', dataIndex: 'username' },
    { title: '昵称', dataIndex: 'nickname' },
    {
      title: '角色',
      dataIndex: 'roles',
      render: (value: string[], record: AdminUserItem) => (
        <Select
          mode="multiple"
          value={value}
          style={{ minWidth: 220 }}
          options={(rolesQuery.data ?? []).map((role) => ({ value: role.code, label: role.name }))}
          onChange={(codes) => void updateRoles(record.id, codes)}
        />
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      render: (value: number, record: AdminUserItem) => (
        <Switch
          checked={value === 1}
          onChange={(checked) => void updateStatus(record.id, checked)}
        />
      ),
    },
  ];

  return (
    <div style={{ padding: 'var(--page-padding)' }}>
      <h2>用户管理</h2>
      <Table<AdminUserItem>
        rowKey="id"
        loading={usersQuery.isLoading}
        columns={columns}
        dataSource={usersQuery.data?.items}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: usersQuery.data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
        }}
      />
    </div>
  );
}
