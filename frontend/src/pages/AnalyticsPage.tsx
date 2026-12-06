import {
  BarChartOutlined,
  MessageOutlined,
  ReloadOutlined,
  ThunderboltFilled,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Col, Result, Row, Segmented, Spin, Statistic, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import ReactECharts from 'echarts-for-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  fetchProductRanking,
  fetchRegionStats,
  fetchSalesSummary,
  fetchSalesTrend,
  fetchStoreRanking,
} from '@/api/analytics';
import { ROUTE_PATH } from '@/constants/route';
import type { ProductRankingItem } from '@/types/analytics';

const DAYS_OPTIONS = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 },
];

function compactNumber(value: number): string {
  if (Math.abs(value) >= 100_000_000) return `${(value / 100_000_000).toFixed(1)}亿`;
  if (Math.abs(value) >= 10_000) return `${(value / 10_000).toFixed(1)}万`;
  return value.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
}

function formatCurrency(value: number): string {
  return `¥${compactNumber(value)}`;
}

function GrowthBadge({ value }: { value: number | null }) {
  if (value === null) {
    return <span style={{ color: '#8c8c8c', fontSize: 12 }}>—</span>;
  }
  const positive = value >= 0;
  return (
    <span style={{ color: positive ? '#52c41a' : '#ff4d4f', fontSize: 12, fontWeight: 600 }}>
      {positive ? '↑' : '↓'} {Math.abs(value).toFixed(1)}%
    </span>
  );
}

export function AnalyticsPage() {
  const navigate = useNavigate();
  const [days, setDays] = useState(30);

  const summaryQuery = useQuery({
    queryKey: ['analytics', 'summary', days],
    queryFn: ({ signal }) => fetchSalesSummary(days, signal),
  });
  const trendQuery = useQuery({
    queryKey: ['analytics', 'trend', days],
    queryFn: ({ signal }) => fetchSalesTrend(days, signal),
  });
  const storesQuery = useQuery({
    queryKey: ['analytics', 'stores', days],
    queryFn: ({ signal }) => fetchStoreRanking(days, 10, signal),
  });
  const productsQuery = useQuery({
    queryKey: ['analytics', 'products', days],
    queryFn: ({ signal }) => fetchProductRanking(days, 10, signal),
  });
  const regionsQuery = useQuery({
    queryKey: ['analytics', 'regions', days],
    queryFn: ({ signal }) => fetchRegionStats(days, signal),
  });

  const summary = summaryQuery.data;
  const initialLoading =
    (summaryQuery.isLoading || trendQuery.isLoading) && !summaryQuery.data;
  const loadFailed = summaryQuery.isError && !summaryQuery.data;

  const trendOption = useMemo(() => {
    const points = trendQuery.data ?? [];
    return {
      tooltip: { trigger: 'axis' },
      legend: { data: ['销售额', '利润'], top: 0 },
      grid: { left: 56, right: 24, top: 40, bottom: 32 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((p) => p.date.slice(5)),
      },
      yAxis: {
        type: 'value',
        axisLabel: { formatter: (value: number) => compactNumber(value) },
      },
      series: [
        {
          name: '销售额',
          type: 'line',
          smooth: true,
          data: points.map((p) => p.salesAmount),
          areaStyle: { opacity: 0.15 },
          itemStyle: { color: '#1677ff' },
        },
        {
          name: '利润',
          type: 'line',
          smooth: true,
          data: points.map((p) => p.profit),
          itemStyle: { color: '#52c41a' },
        },
      ],
    };
  }, [trendQuery.data]);

  const regionOption = useMemo(() => {
    const items = regionsQuery.data ?? [];
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 64, right: 48, top: 16, bottom: 24 },
      xAxis: {
        type: 'value',
        axisLabel: { formatter: (value: number) => compactNumber(value) },
      },
      yAxis: { type: 'category', data: items.map((i) => i.region) },
      series: [
        {
          type: 'bar',
          data: items.map((i) => i.salesAmount),
          itemStyle: { color: '#722ed1', borderRadius: [0, 4, 4, 0] },
          label: { show: true, position: 'right', formatter: (p: { value: number }) => compactNumber(p.value) },
        },
      ],
    };
  }, [regionsQuery.data]);

  const storeOption = useMemo(() => {
    const items = storesQuery.data ?? [];
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 100, right: 48, top: 16, bottom: 24 },
      xAxis: {
        type: 'value',
        axisLabel: { formatter: (value: number) => compactNumber(value) },
      },
      yAxis: { type: 'category', data: items.map((i) => i.storeName).reverse() },
      series: [
        {
          type: 'bar',
          data: items.map((i) => i.salesAmount).reverse(),
          itemStyle: { color: '#1677ff', borderRadius: [0, 4, 4, 0] },
          label: { show: true, position: 'right', formatter: (p: { value: number }) => compactNumber(p.value) },
        },
      ],
    };
  }, [storesQuery.data]);

  const productColumns: ColumnsType<ProductRankingItem> = useMemo(
    () => [
      { title: '#', dataIndex: 'index', width: 48, render: (_v, _r, i) => i + 1 },
      { title: '商品', dataIndex: 'productName', ellipsis: true },
      { title: '分类', dataIndex: 'category', width: 96 },
      {
        title: '销量',
        dataIndex: 'salesQuantity',
        width: 96,
        align: 'right',
        render: (v: number) => v.toLocaleString('zh-CN'),
      },
      {
        title: '销售额',
        dataIndex: 'salesAmount',
        width: 120,
        align: 'right',
        render: (v: number) => formatCurrency(v),
      },
      {
        title: '利润',
        dataIndex: 'profit',
        width: 120,
        align: 'right',
        render: (v: number) => <span style={{ color: '#52c41a' }}>{formatCurrency(v)}</span>,
      },
    ],
    [],
  );

  function handleAiAnalyze() {
    const prompt = `请帮我分析最近 ${days} 天的经营数据：结合销售额、利润趋势、大区与门店排行、商品热销情况，指出当前存在的问题，并给出 3 条可执行的优化建议。`;
    navigate(`${ROUTE_PATH.root}?prompt=${encodeURIComponent(prompt)}`);
  }

  if (loadFailed) {
    return (
      <div style={{ minHeight: '100vh', background: '#f5f7fa', padding: 24 }}>
        <Result
          status="error"
          title="看板数据加载失败"
          subTitle="可能是登录已过期或暂无经营分析权限，请重新登录后重试。"
          extra={
            <Button
              type="primary"
              icon={<ReloadOutlined />}
              onClick={() => void summaryQuery.refetch()}
            >
              重新加载
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f5f7fa', padding: 24 }}>
      <Spin spinning={initialLoading} size="large">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: 20,
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 22 }}>
              <BarChartOutlined style={{ color: '#1677ff', marginRight: 8 }} />
              经营分析看板
            </h1>
            <p style={{ margin: '4px 0 0', color: '#8c8c8c', fontSize: 13 }}>
              基于门店销售数据的实时聚合，点击右上角让 AI 解读数据并给出行动建议
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Segmented
              options={DAYS_OPTIONS}
              value={days}
              onChange={(value) => setDays(value as number)}
            />
            <Button type="primary" icon={<MessageOutlined />} onClick={handleAiAnalyze}>
              用 AI 分析
            </Button>
            <Button icon={<ThunderboltFilled />} onClick={() => navigate(ROUTE_PATH.root)}>
              返回对话
            </Button>
          </div>
        </div>

        <Row gutter={[16, 16]} style={{ marginBottom: 4 }}>
          <Col xs={12} md={6}>
            <Card>
              <Statistic
                title="销售额"
                value={summary?.salesAmount ?? 0}
                formatter={(v) => formatCurrency(Number(v))}
              />
              <div style={{ marginTop: 4 }}>
                <GrowthBadge value={summary?.salesGrowth ?? null} />
                <span style={{ color: '#8c8c8c', fontSize: 12, marginLeft: 8 }}>
                  上期 {formatCurrency(summary?.prevSalesAmount ?? 0)}
                </span>
              </div>
            </Card>
          </Col>
          <Col xs={12} md={6}>
            <Card>
              <Statistic
                title="利润"
                value={summary?.profit ?? 0}
                formatter={(v) => formatCurrency(Number(v))}
                valueStyle={{ color: '#52c41a' }}
              />
              <div style={{ marginTop: 4 }}>
                <GrowthBadge value={summary?.profitGrowth ?? null} />
                <span style={{ color: '#8c8c8c', fontSize: 12, marginLeft: 8 }}>
                  上期 {formatCurrency(summary?.prevProfit ?? 0)}
                </span>
              </div>
            </Card>
          </Col>
          <Col xs={12} md={6}>
            <Card>
              <Statistic title="订单数" value={summary?.orderCount ?? 0} />
              <div style={{ marginTop: 4 }}>
                <GrowthBadge value={summary?.orderGrowth ?? null} />
                <span style={{ color: '#8c8c8c', fontSize: 12, marginLeft: 8 }}>
                  上期 {(summary?.prevOrderCount ?? 0).toLocaleString('zh-CN')}
                </span>
              </div>
            </Card>
          </Col>
          <Col xs={12} md={6}>
            <Card>
              <Statistic
                title="客单价"
                value={summary?.avgOrderValue ?? 0}
                formatter={(v) => `¥${Number(v).toFixed(2)}`}
              />
              <div style={{ marginTop: 4, color: '#8c8c8c', fontSize: 12 }}>
                动销门店 {summary?.storeCount ?? 0} · 商品 {summary?.productCount ?? 0}
              </div>
            </Card>
          </Col>
        </Row>

        <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
          <Col xs={24} lg={16}>
            <Card title="销售 / 利润趋势">
              <ReactECharts option={trendOption} style={{ height: 320 }} notMerge />
            </Card>
          </Col>
          <Col xs={24} lg={8}>
            <Card title="大区销售对比">
              <ReactECharts option={regionOption} style={{ height: 320 }} notMerge />
            </Card>
          </Col>
        </Row>

        <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
          <Col xs={24} lg={12}>
            <Card title="门店销售 TOP 10">
              <ReactECharts option={storeOption} style={{ height: 360 }} notMerge />
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card title="商品销售 TOP 10">
              <Table<ProductRankingItem>
                rowKey="productId"
                size="small"
                pagination={false}
                loading={productsQuery.isLoading}
                dataSource={productsQuery.data ?? []}
                columns={productColumns}
                locale={{ emptyText: '暂无数据' }}
              />
            </Card>
          </Col>
        </Row>
      </Spin>
    </div>
  );
}
