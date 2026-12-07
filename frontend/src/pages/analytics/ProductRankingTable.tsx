import { Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ProductRankingItem } from '@/types/analytics';
import { formatCurrency } from './format';

const columns: ColumnsType<ProductRankingItem> = [
  {
    title: '#',
    dataIndex: 'index',
    width: 40,
    render: (_value, _record, index) => <span className="rank-num">{index + 1}</span>,
  },
  { title: '商品', dataIndex: 'productName', ellipsis: true },
  {
    title: '分类',
    dataIndex: 'category',
    width: 92,
    render: (value: string) => <span style={{ color: '#6b7280' }}>{value}</span>,
  },
  {
    title: '销量',
    dataIndex: 'salesQuantity',
    width: 88,
    align: 'right',
    render: (value: number) => (
      <span className="analytics-num">{value.toLocaleString('zh-CN')}</span>
    ),
  },
  {
    title: '销售额',
    dataIndex: 'salesAmount',
    width: 110,
    align: 'right',
    render: (value: number) => <span className="analytics-num">{formatCurrency(value)}</span>,
  },
  {
    title: '利润',
    dataIndex: 'profit',
    width: 110,
    align: 'right',
    render: (value: number) => (
      <span className="analytics-num analytics-num-profit">{formatCurrency(value)}</span>
    ),
  },
];

interface ProductRankingTableProps {
  data: ProductRankingItem[];
  loading: boolean;
}

export function ProductRankingTable({ data, loading }: ProductRankingTableProps) {
  return (
    <Table<ProductRankingItem>
      className="analytics-table"
      rowKey="productId"
      size="small"
      pagination={false}
      loading={loading}
      dataSource={data}
      columns={columns}
      locale={{ emptyText: '暂无数据' }}
    />
  );
}
