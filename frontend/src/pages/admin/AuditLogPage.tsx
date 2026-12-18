import { useQuery } from '@tanstack/react-query';
import { Button, DatePicker, Form, Input, Space, Table, Tooltip } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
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

interface PageResult {
  items: AuditLogItem[];
  total: number;
  page: number;
  size: number;
}

const PAGE_SIZE = 20;

const ACTION_LABELS: Record<string, string> = {
  LOGIN: '登录',
  LOGIN_FAILED: '登录失败',
  CHANGE_PASSWORD: '修改密码',
  IMPORT: '数据导入',
};

/** 本地日期 yyyy-MM-dd（offsetDays 前/后 N 天），区间组装在查询参数里完成 */
function defaultDay(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

interface AuditFilter {
  keyword: string;
  fromDate: string;
  toDate: string;
}

function defaultFilter(): AuditFilter {
  return { keyword: '', fromDate: defaultDay(-3), toDate: defaultDay(0) };
}

export function AuditLogPage() {
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<AuditFilter>(defaultFilter);
  const [filter, setFilter] = useState<AuditFilter>(defaultFilter);

  const logsQuery = useQuery({
    queryKey: ['admin', 'audit-logs', page, filter],
    queryFn: async () =>
      unwrap<PageResult>(
        await http.get<PageResult>('/api/admin/audit-logs', {
          params: {
            page,
            size: PAGE_SIZE,
            keyword: filter.keyword || undefined,
            createdFrom: filter.fromDate ? `${filter.fromDate} 00:00:00` : undefined,
            createdTo: filter.toDate ? `${filter.toDate} 23:59:59` : undefined,
          },
        }),
      ),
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

  const columns = [
    { title: 'ID', dataIndex: 'id' },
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
      render: (value: number | null) => (value != null ? `#${value}` : '-'),
    },
    {
      title: '明细',
      dataIndex: 'detail',
      width: 280,
      ellipsis: { showTitle: false },
      render: (value: string | null) =>
        value ? (
          <Tooltip title={value}>
            <span className="audit-detail-cell">{value}</span>
          </Tooltip>
        ) : (
          '-'
        ),
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      render: (value: string) => new Date(value).toLocaleString('zh-CN'),
    },
  ];

  return (
    <div style={{ padding: 'var(--page-padding)' }}>
      <h2>审计日志</h2>
      <Form layout="inline" className="admin-filter-form">
        <Form.Item label="用户">
          <Input
            className="admin-filter-keyword"
            placeholder="用户名"
            allowClear
            value={draft.keyword}
            onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
            onPressEnter={applyFilter}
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
      <Table<AuditLogItem>
        rowKey="id"
        loading={logsQuery.isLoading}
        columns={columns}
        dataSource={logsQuery.data?.items}
        scroll={{ x: 'max-content' }}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total: logsQuery.data?.total ?? 0,
          onChange: setPage,
          showSizeChanger: false,
        }}
      />
    </div>
  );
}
