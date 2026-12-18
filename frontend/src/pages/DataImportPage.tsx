import {
  ArrowLeftOutlined,
  DownloadOutlined,
  InboxOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, DatePicker, Form, Input, Result, Space, Table, Tag, Typography, Upload } from 'antd';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  downloadImportTemplate,
  listImportBatches,
  uploadImportFile,
  type ImportBatch,
  type ImportResult,
} from '@/api/client';
import { ROUTE_PATH } from '@/constants/route';
import { toast } from '@/utils/toast';
// 复用看板设计语言（.analytics-page 等类名）；样式随本页入口打包，避免依赖看板懒加载 chunk
import './analytics/index.css';

const { Text } = Typography;

const HISTORY_PAGE_SIZE = 10;
const HISTORY_QUERY_KEY = ['imports', 'history'] as const;
/** 导入成功后看板聚合数会变化，一并失效让下次进入看板拿到新数据 */
const AFFECTED_QUERY_KEYS = [HISTORY_QUERY_KEY, ['analytics']] as const;

/** 本地日期 yyyy-MM-dd（offsetDays 前/后 N 天），区间组装在查询参数里完成 */
function defaultDay(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

interface ImportFilter {
  keyword: string;
  fromDate: string;
  toDate: string;
}

function defaultFilter(): ImportFilter {
  return { keyword: '', fromDate: defaultDay(-3), toDate: defaultDay(0) };
}

const HISTORY_COLUMNS = [
  { title: '文件名', dataIndex: 'filename', key: 'filename', ellipsis: true },
  {
    title: '成功行数',
    dataIndex: 'inserted',
    key: 'inserted',
    render: (value: number) => <Tag color="green">{value}</Tag>,
  },
  {
    title: '错误行数',
    dataIndex: 'errorCount',
    key: 'errorCount',
    render: (value: number) =>
      value > 0 ? <Tag color="red">{value}</Tag> : <Tag>0</Tag>,
  },
  {
    title: '导入时间',
    dataIndex: 'createdAt',
    key: 'createdAt',
    render: (value: string) => new Date(value).toLocaleString('zh-CN'),
  },
];

/** Excel 导入页：模板下载 + 上传回执 + 导入历史（PRODUCT_PLAN 1.2 / T0.5） */
export function DataImportPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<{ filename: string; data: ImportResult } | null>(null);
  const [draft, setDraft] = useState<ImportFilter>(defaultFilter);
  const [filter, setFilter] = useState<ImportFilter>(defaultFilter);

  const historyQuery = useQuery({
    queryKey: [...HISTORY_QUERY_KEY, page, filter],
    queryFn: ({ signal }) =>
      listImportBatches(
        {
          page,
          size: HISTORY_PAGE_SIZE,
          keyword: filter.keyword || undefined,
          createdFrom: filter.fromDate ? `${filter.fromDate} 00:00:00` : undefined,
          createdTo: filter.toDate ? `${filter.toDate} 23:59:59` : undefined,
        },
        signal,
      ),
  });

  function applyFilter() {
    setPage(0);
    setFilter({ ...draft });
  }

  function resetFilter() {
    const next = defaultFilter();
    setPage(0);
    setDraft(next);
    setFilter(next);
  }

  async function handleDownloadTemplate() {
    try {
      const blob = await downloadImportTemplate();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'import_template.xlsx';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      // 拦截器已统一 toast，这里只需结束 loading
    }
  }

  async function handleImport(file: File) {
    setUploading(true);
    try {
      const data = await uploadImportFile(file);
      setResult({ filename: file.name, data });
      toast.success(
        data.errors.length > 0
          ? `导入完成：入库 ${data.inserted} 行，跳过 ${data.errors.length} 行`
          : `导入完成：入库 ${data.inserted} 行`,
      );
      AFFECTED_QUERY_KEYS.forEach((key) => {
        void queryClient.invalidateQueries({ queryKey: key });
      });
    } catch {
      // 拦截器已统一 toast
    } finally {
      setUploading(false);
    }
    return false; // 阻止 antd 自动上传，走上面的手动流程
  }

  return (
    <div className="analytics-page">
      <div className="analytics-inner">
        <header className="analytics-head">
          <div>
            <div className="analytics-eyebrow">Data Import</div>
            <h1 className="analytics-title">数据导入</h1>
            <p className="analytics-subtitle">
              下载模板填入门店销售数据后上传，合法行入库、错误行跳过并回执行号原因
            </p>
          </div>
          <div className="analytics-tools">
            <Button
              className="analytics-btn analytics-btn-ghost"
              icon={<ArrowLeftOutlined />}
              onClick={() => navigate(ROUTE_PATH.analytics)}
            >
              返回看板
            </Button>
          </div>
        </header>

        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Card title="上传 Excel 文件" size="small">
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <Alert
                type="info"
                showIcon
                message="模板表头固定（第 1 行）：日期, 门店名称, 商品名称, 数量, 销售额, 成本"
                description="日期格式 yyyy-MM-dd，金额单位元；仅支持 .xlsx。同门店同商品同日期的重复行会作为错误行跳过。"
              />
              <Space>
                <Button
                  icon={<DownloadOutlined />}
                  onClick={() => void handleDownloadTemplate()}
                >
                  下载导入模板
                </Button>
                <Upload
                  accept=".xlsx"
                  multiple={false}
                  showUploadList={false}
                  disabled={uploading}
                  beforeUpload={(file) => handleImport(file)}
                >
                  <Button
                    type="primary"
                    icon={<UploadOutlined />}
                    loading={uploading}
                    disabled={uploading}
                  >
                    选择文件导入
                  </Button>
                </Upload>
              </Space>
              <Upload.Dragger
                accept=".xlsx"
                multiple={false}
                showUploadList={false}
                disabled={uploading}
                beforeUpload={(file) => handleImport(file)}
              >
                <p className="ant-upload-drag-icon">
                  <InboxOutlined />
                </p>
                <p className="ant-upload-text">点击或拖拽 .xlsx 文件到此处导入</p>
              </Upload.Dragger>
            </Space>
          </Card>

          {result && (
            <Card
              title={`导入回执：${result.filename}`}
              size="small"
              extra={
                <Space>
                  <Tag color="green">入库 {result.data.inserted} 行</Tag>
                  <Tag color={result.data.errors.length > 0 ? 'red' : 'default'}>
                    跳过 {result.data.errors.length} 行
                  </Tag>
                </Space>
              }
            >
              {result.data.errors.length === 0 ? (
                <Text type="success">全部行校验通过并入库。</Text>
              ) : (
                <Table
                  size="small"
                  rowKey={(row) => `${row.row}-${row.reason}`}
                  dataSource={result.data.errors}
                  pagination={false}
                  columns={[
                    { title: 'Excel 行号', dataIndex: 'row' },
                    { title: '错误原因', dataIndex: 'reason' },
                  ]}
                  scroll={{ x: 'max-content' }}
                />
              )}
            </Card>
          )}

          <Card title="导入历史" size="small">
            <Form layout="inline" className="admin-filter-form">
              <Form.Item label="文件名">
                <Input
                  className="admin-filter-keyword"
                  placeholder="文件名"
                  allowClear
                  value={draft.keyword}
                  onChange={(e) => setDraft({ ...draft, keyword: e.target.value })}
                  onPressEnter={applyFilter}
                />
              </Form.Item>
              <Form.Item label="导入时间">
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
            <Table<ImportBatch>
              rowKey="id"
              size="small"
              columns={HISTORY_COLUMNS}
              dataSource={historyQuery.data?.items ?? []}
              loading={historyQuery.isLoading}
              scroll={{ x: 'max-content' }}
              pagination={{
                current: page + 1,
                pageSize: HISTORY_PAGE_SIZE,
                total: historyQuery.data?.total ?? 0,
                showSizeChanger: false,
                onChange: (nextPage) => setPage(nextPage - 1),
              }}
            />
            {historyQuery.isError && !historyQuery.data && (
              <Result
                status="error"
                title="导入历史加载失败"
                extra={
                  <Button onClick={() => void historyQuery.refetch()}>重新加载</Button>
                }
              />
            )}
          </Card>
        </Space>
      </div>
    </div>
  );
}
