import { useQuery } from '@tanstack/react-query';
import { Button, DatePicker, Form, Input, Modal, Select, Space, Switch, Table, Tag } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { http, unwrap } from '@/api/http';
import { dateTimeFormat, offsetDate } from '@/utils/util';
import { toast } from '@/utils/toast';
import { useAuthStore } from '@/store/auth';

interface AdminUserItem {
  id: number;
  username: string;
  nickname: string;
  status: number;
  roles: string[];
  createdAt: string;
  updatedAt: string;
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

interface UserFilter {
  keyword: string;
  role: string;
  status: string;
  fromDate: string;
  toDate: string;
}

function defaultFilter(): UserFilter {
  return { keyword: '', role: '', status: '', fromDate: offsetDate(-30), toDate: offsetDate(0) };
}

export function UsersPage() {
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<UserFilter>(defaultFilter);
  const [filter, setFilter] = useState<UserFilter>(defaultFilter);
  const [resetUser, setResetUser] = useState<AdminUserItem | null>(null);
  const [resetPwd, setResetPwd] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const user = useAuthStore((state) => state.user);

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', page, filter],
    queryFn: async () =>
      unwrap<PageResult>(
        await http.get<PageResult>('/api/admin/users', {
          params: {
            page,
            size: PAGE_SIZE,
            keyword: filter.keyword || undefined,
            role: filter.role || undefined,
            status: filter.status || undefined,
            createdFrom: filter.fromDate ? `${filter.fromDate} 00:00:00` : undefined,
            createdTo: filter.toDate ? `${filter.toDate} 23:59:59` : undefined,
          },
        }),
      ),
  });
  const rolesQuery = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: async () => unwrap<RoleOption[]>(await http.get<RoleOption[]>('/api/admin/roles')),
  });

  function applyFilter() {
    setPage(1);
    setFilter({ ...draft });
  }

  function resetFilter() {
    const next = defaultFilter();
    setPage(1);
    setDraft(next);
    setFilter(next);
  }

  async function updateRoles(id: number, roleCodes: string[]) {
    await http.put(`/api/admin/users/${id}/roles`, { roleCodes });
    await usersQuery.refetch();
  }

  async function updateStatus(id: number, enabled: boolean) {
    await http.put(`/api/admin/users/${id}/status`, { enabled });
    await usersQuery.refetch();
  }

  async function confirmResetPassword() {
    if (!resetUser) return;
    setResetLoading(true);
    try {
      await http.put(`/api/admin/users/${resetUser.id}/password`, { password: resetPwd });
      await usersQuery.refetch();
      toast.success('密码已重置');
      setResetUser(null);
      setResetPwd('');
    } finally {
      setResetLoading(false);
    }
  }

  const columns = [
    { title: 'ID', dataIndex: 'id' },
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
          tagRender={(props) => {
          // 只剩一项时，关闭按钮隐藏
          const closable = value.length > 1;
          return (
            <Tag
              closable={closable}
              onClose={props.onClose}
              style={{ marginRight: 3 }}
            >
              {props.label}
            </Tag>
          );
        }}
        />
      ),
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      render: (value: string) => dateTimeFormat(value),
    },
    {
      title: '修改时间',
      dataIndex: 'updatedAt',
      render: (value: string) => dateTimeFormat(value),
    },
    {
      title: '状态',
      fixed: 'right' as const,
      dataIndex: 'status',
      render: (value: number, record: AdminUserItem) => (
        <Switch
          checked={value === 1}
          disabled={record.id === user?.id}
          onChange={(checked) => void updateStatus(record.id, checked)}
        />
      ),
    },
    {
      title: '操作',
      fixed: 'right' as const,
      render: (_: unknown, record: AdminUserItem) => (
        <Button
          type="link"
          onClick={() => {
            setResetUser(record);
            setResetPwd('');
          }}
        >
          重置密码
        </Button>
      ),
    },
  ];

  return (
    <div style={{ padding: 'var(--page-padding)' }}>
      <h2>用户管理</h2>
      <Form layout="inline" className="admin-filter-form">
        <Form.Item label="关键字">
          <Input
            className="admin-filter-keyword"
            placeholder="用户名 / 昵称"
            allowClear
            value={draft.keyword}
            onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
            onPressEnter={applyFilter}
          />
        </Form.Item>
        <Form.Item label="角色">
          <Select
            className="admin-filter-select"
            value={draft.role}
            onChange={(role) => setDraft({ ...draft, role })}
            options={[
              { value: '', label: '全部角色' },
              ...(rolesQuery.data ?? []).map((role) => ({ value: role.code, label: role.name })),
            ]}
          />
        </Form.Item>
        <Form.Item label="状态">
          <Select
            className="admin-filter-select"
            value={draft.status}
            onChange={(status) => setDraft({ ...draft, status })}
            options={[
              { value: '', label: '全部状态' },
              { value: '1', label: '启用' },
              { value: '0', label: '禁用' },
            ]}
          />
        </Form.Item>
        <Form.Item label="创建时间">
          <DatePicker.RangePicker
            allowClear
            value={
              draft.fromDate && draft.toDate
                ? [dayjs(draft.fromDate), dayjs(draft.toDate)]
                : null
            }
            onChange={(dates) =>
              setDraft({
                ...draft,
                fromDate: dates?.[0] ? dates[0].format('YYYY-MM-DD') : '',
                toDate: dates?.[1] ? dates[1].format('YYYY-MM-DD') : '',
              })
            }
          />
        </Form.Item>
        <Form.Item>
          <Space size={8}>
            <Button type="primary" onClick={applyFilter}>
              查询
            </Button>
            <Button onClick={resetFilter}>重置</Button>
          </Space>
        </Form.Item>
      </Form>
      <Table<AdminUserItem>
        rowKey="id"
        loading={usersQuery.isLoading}
        columns={columns}
        dataSource={usersQuery.data?.items}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: usersQuery.data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
        }}
      />
      <Modal
        title={resetUser ? `重置密码 - ${resetUser.username}` : '重置密码'}
        open={resetUser !== null}
        onOk={() => void confirmResetPassword()}
        onCancel={() => setResetUser(null)}
        confirmLoading={resetLoading}
        okText="确认重置"
        okButtonProps={{ disabled: resetPwd.length < 6 || resetPwd.length > 20 }}
      >
        <Form layout="vertical">
          <Form.Item label="新密码（6-20 位）" required>
            <Input.Password
              value={resetPwd}
              onChange={(e) => setResetPwd(e.target.value)}
              placeholder="请输入新密码"
              maxLength={20}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
