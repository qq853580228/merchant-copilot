import { PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Card,
  Form,
  InputNumber,
  List,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
} from 'antd';
import { useState } from 'react';
import {
  createAlert,
  deleteAlert,
  listAlerts,
  listNotifications,
  markAllNotificationsRead,
  updateAlert,
  type AlertRule,
  type NotificationItem,
} from '@/api/client';
import { REQUEST_KEY } from '@/constants/api';
import { Can } from '@/components/Can';
import { toast } from '@/utils/toast';
import { dateTimeFormat } from '@/utils/util';
// 复用看板设计语言（.analytics-page 等类名）；样式随本页入口打包
import './analytics/index.css';

const ALERTS_KEY = [REQUEST_KEY.alerts] as const;
const NOTIFICATIONS_KEY = [REQUEST_KEY.notifications] as const;

type AlertFormValues = Omit<AlertRule, 'id' | 'merchantId' | 'createdAt'>;

const METRIC_OPTIONS = [
  { value: 'summary', label: '近30天销售额' },
  { value: 'trend', label: '趋势（即将支持）', disabled: true },
];

const DIRECTION_OPTIONS = [
  { value: 'lt', label: '低于' },
  { value: 'gt', label: '高于' },
];

/** 预警规则管理 + 站内通知（T2.1） */
export function AlertPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form] = Form.useForm<AlertFormValues>();

  const alertsQuery = useQuery({
    queryKey: ALERTS_KEY,
    queryFn: ({ signal }) => listAlerts(signal),
  });

  const notificationsQuery = useQuery({
    queryKey: NOTIFICATIONS_KEY,
    queryFn: ({ signal }) => listNotifications(signal),
  });

  function invalidateAlerts() {
    void queryClient.invalidateQueries({ queryKey: ALERTS_KEY });
  }

  const createMutation = useMutation({
    mutationFn: (values: AlertFormValues) => createAlert(values),
    onSuccess: () => {
      toast.success('规则已创建');
      invalidateAlerts();
      setOpen(false);
      form.resetFields();
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: number; values: AlertFormValues }) =>
      updateAlert(id, values),
    onSuccess: () => {
      toast.success('规则已更新');
      invalidateAlerts();
      setOpen(false);
      setEditingId(null);
      form.resetFields();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteAlert(id),
    onSuccess: () => {
      toast.success('规则已删除');
      invalidateAlerts();
    },
  });

  const markAllNotificationsReadMutation = useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: () => {
      toast.success('已全部标记为已读');
      void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
    },
  });

  const toggleEnabled = (record: AlertRule, enabled: boolean) => {
    updateMutation.mutate({
      id: record.id,
      values: {
        metric: record.metric,
        threshold: record.threshold,
        direction: record.direction,
        enabled,
      },
    });
  };

  function openCreate() {
    setEditingId(null);
    form.resetFields();
    setOpen(true);
  }

  function openEdit(record: AlertRule) {
    setEditingId(record.id);
    form.setFieldsValue({
      metric: record.metric,
      threshold: record.threshold,
      direction: record.direction,
      enabled: record.enabled,
    });
    setOpen(true);
  }

  function handleOk() {
    void form.validateFields().then((values) => {
      if (editingId === null) {
        createMutation.mutate(values);
      } else {
        updateMutation.mutate({ id: editingId, values });
      }
    });
  }

  const columns = [
    {
      title: '指标',
      dataIndex: 'metric',
      key: 'metric',
      render: (metric: AlertRule['metric']) =>
        metric === 'summary' ? '近30天销售额' : '趋势',
    },
    {
      title: '方向',
      dataIndex: 'direction',
      key: 'direction',
      render: (direction: AlertRule['direction']) =>
        direction === 'lt' ? '低于' : '高于',
    },
    {
      title: '阈值',
      dataIndex: 'threshold',
      key: 'threshold',
      render: (threshold: number) => threshold.toLocaleString('zh-CN'),
    },
    {
      title: '状态',
      dataIndex: 'enabled',
      key: 'enabled',
      render: (_: boolean, record: AlertRule) => (
        <Switch
          size="small"
          checked={record.enabled}
          loading={updateMutation.isPending && updateMutation.variables?.id === record.id}
          onChange={(checked) => toggleEnabled(record, checked)}
        />
      ),
    },
    {
      title: '操作',
      key: 'action',
      fixed: 'right' as const,
      width: 140,
      render: (_: unknown, record: AlertRule) => (
        <Space size={8}>
          <Button type="link" size="small" onClick={() => openEdit(record)}>
            编辑
          </Button>
          <Popconfirm
            title="删除该预警规则？"
            okText="删除"
            cancelText="取消"
            onConfirm={() => deleteMutation.mutate(record.id)}
          >
            <Button type="link" size="small" danger>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div className="analytics-page">
      <div className="analytics-inner">
        <header className="analytics-head">
          <div>
            <div className="analytics-eyebrow">Alerts</div>
            <h1 className="analytics-title">预警与通知</h1>
            <p className="analytics-subtitle">
              配置经营指标预警规则，接收站内通知提醒
            </p>
          </div>
        </header>

        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Can permission="biz_analytics">
            <Card
              title="预警规则"
              size="small"
              extra={
                <Button type="primary" size="small" icon={<PlusOutlined />} onClick={openCreate}>
                  新建规则
                </Button>
              }
            >
              <Table<AlertRule>
                rowKey="id"
                size="small"
                columns={columns}
                dataSource={alertsQuery.data ?? []}
                loading={alertsQuery.isLoading}
                pagination={false}
                scroll={{ x: 'max-content' }}
              />
            </Card>
          </Can>

          <Card
            title="站内通知"
            size="small"
            extra={
              <Button
                size="small"
                onClick={() => markAllNotificationsReadMutation.mutate()}
                loading={markAllNotificationsReadMutation.isPending}
              >
                全部已读
              </Button>
            }
          >
            <List<NotificationItem>
              dataSource={notificationsQuery.data ?? []}
              loading={notificationsQuery.isLoading}
              locale={{ emptyText: '暂无通知' }}
              renderItem={(item) => (
                <List.Item>
                  <List.Item.Meta
                    title={
                      <Space>
                        {!item.read && <Tag color="blue">未读</Tag>}
                        <span>{item.title}</span>
                      </Space>
                    }
                    description={item.body}
                  />
                  <span style={{ color: '#9aa2b1', fontSize: 12 }}>
                    {dateTimeFormat(item.createdAt)}
                  </span>
                </List.Item>
              )}
            />
          </Card>
        </Space>
      </div>

      <Modal
        title={editingId === null ? '新建预警规则' : '编辑预警规则'}
        open={open}
        onOk={handleOk}
        onCancel={() => {
          setOpen(false);
          setEditingId(null);
          form.resetFields();
        }}
        confirmLoading={createMutation.isPending || updateMutation.isPending}
        okText="保存"
        cancelText="取消"
        destroyOnClose
      >
        <Form<AlertFormValues>
          form={form}
          layout="vertical"
          initialValues={{ metric: 'summary', direction: 'gt', enabled: true }}
        >
          <Form.Item name="metric" label="指标" rules={[{ required: true }]}>
            <Select options={METRIC_OPTIONS} />
          </Form.Item>
          <Form.Item name="direction" label="方向" rules={[{ required: true }]}>
            <Select options={DIRECTION_OPTIONS} />
          </Form.Item>
          <Form.Item
            name="threshold"
            label="阈值（元）"
            rules={[{ required: true, message: '请输入阈值' }]}
          >
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="enabled"
            label="启用"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
