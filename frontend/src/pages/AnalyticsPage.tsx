import { ArrowLeftOutlined, MessageOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Result, Spin, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import ReactEChartsCore from 'echarts-for-react/lib/core';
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
import './analytics.css';

// 按需注册 ECharts 模块，避免整包引入（体积从 ~1MB 降至所需图表集合）
echarts.use([
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CanvasRenderer,
]);

const DAYS_OPTIONS = [
  { label: '7 天', value: 7 },
  { label: '30 天', value: 30 },
  { label: '90 天', value: 90 },
];

/** Ink & Copper 调色板（与 analytics.css 保持一致） */
const INK = '#101828';
const INK_SOFT = '#344054';
const COPPER = '#c2410c';
const TEAL = '#0f766e';
const MUTED = '#6b7280';
const AXIS_LINE = '#e3dfd6';
const SPLIT_LINE = '#f0ede6';

function compactNumber(value: number): string {
  if (Math.abs(value) >= 100_000_000) return `${(value / 100_000_000).toFixed(1)}亿`;
  if (Math.abs(value) >= 10_000) return `${(value / 10_000).toFixed(1)}万`;
  return value.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
}

function formatCurrency(value: number): string {
  return `¥${compactNumber(value)}`;
}

function Delta({ value }: { value: number | null }) {
  if (value === null) {
    return <span className="delta flat">—</span>;
  }
  const positive = value >= 0;
  return (
    <span className={`delta ${positive ? 'up' : 'down'}`}>
      {positive ? '↑' : '↓'} {Math.abs(value).toFixed(1)}%
    </span>
  );
}

/** KPI 迷你趋势线：纯 SVG，无需额外依赖 */
function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return <svg className="kpi-spark" />;
  const width = 120;
  const height = 34;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const points = data.map((value, index) => {
    const x = (index / (data.length - 1)) * width;
    const y = height - 3 - ((value - min) / span) * (height - 6);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  const path = `M ${points.join(' L ')}`;
  return (
    <svg
      className="kpi-spark"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface KpiCardProps {
  label: string;
  value: string;
  accent?: boolean;
  valuePositive?: boolean;
  growth?: number | null;
  prevText?: string;
  spark?: number[];
  sparkColor?: string;
  footnote?: string;
}

function KpiCard({
  label,
  value,
  accent,
  valuePositive,
  growth,
  prevText,
  spark,
  sparkColor,
  footnote,
}: KpiCardProps) {
  return (
    <div className={`kpi-card${accent ? ' is-accent' : ''}`}>
      <span className="kpi-label">{label}</span>
      <span className={`kpi-value${valuePositive ? ' is-positive' : ''}`}>{value}</span>
      <div className="kpi-meta">
        {growth !== undefined && <Delta value={growth ?? null} />}
        {prevText && <span>{prevText}</span>}
        {footnote && <span>{footnote}</span>}
      </div>
      {spark && sparkColor && <Sparkline data={spark} color={sparkColor} />}
    </div>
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
  const initialLoading = (summaryQuery.isLoading || trendQuery.isLoading) && !summaryQuery.data;
  const loadFailed = summaryQuery.isError && !summaryQuery.data;

  const salesSpark = useMemo(
    () => (trendQuery.data ?? []).map((point) => point.salesAmount),
    [trendQuery.data],
  );
  const profitSpark = useMemo(
    () => (trendQuery.data ?? []).map((point) => point.profit),
    [trendQuery.data],
  );
  const orderSpark = useMemo(
    () => (trendQuery.data ?? []).map((point) => point.orderCount),
    [trendQuery.data],
  );
  const avgSpark = useMemo(
    () =>
      (trendQuery.data ?? []).map((point) =>
        point.orderCount > 0 ? point.salesAmount / point.orderCount : 0,
      ),
    [trendQuery.data],
  );

  const activeIndex = DAYS_OPTIONS.findIndex((option) => option.value === days);
  const railPosition = 16.6667 + Math.max(activeIndex, 0) * 33.3333;

  const trendOption = useMemo(() => {
    const points = trendQuery.data ?? [];
    return {
      color: [INK, TEAL],
      tooltip: {
        trigger: 'axis',
        backgroundColor: INK,
        borderWidth: 0,
        padding: [8, 12],
        textStyle: { color: '#fff', fontSize: 11 },
        axisPointer: { lineStyle: { color: '#c9c4b9', type: 'dashed' } },
      },
      legend: {
        data: ['销售额', '利润'],
        top: 0,
        right: 0,
        icon: 'roundRect',
        itemWidth: 9,
        itemHeight: 9,
        itemGap: 16,
        textStyle: { color: MUTED, fontSize: 11 },
      },
      grid: { left: 6, right: 8, top: 34, bottom: 2, containLabel: true },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((point) => point.date.slice(5)),
        axisLine: { lineStyle: { color: AXIS_LINE } },
        axisTick: { show: false },
        axisLabel: { color: MUTED, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: SPLIT_LINE } },
        axisLabel: { color: MUTED, fontSize: 10, formatter: (value: number) => compactNumber(value) },
      },
      series: [
        {
          name: '销售额',
          type: 'line',
          smooth: 0.35,
          symbol: 'none',
          lineStyle: { width: 2.2, color: INK },
          itemStyle: { color: INK },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(16, 24, 40, 0.14)' },
                { offset: 1, color: 'rgba(16, 24, 40, 0)' },
              ],
            },
          },
          data: points.map((point) => point.salesAmount),
        },
        {
          name: '利润',
          type: 'line',
          smooth: 0.35,
          symbol: 'none',
          lineStyle: { width: 2, color: TEAL },
          itemStyle: { color: TEAL },
          data: points.map((point) => point.profit),
        },
      ],
    };
  }, [trendQuery.data]);

  const regionOption = useMemo(() => {
    const items = regionsQuery.data ?? [];
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: INK,
        borderWidth: 0,
        padding: [8, 12],
        textStyle: { color: '#fff', fontSize: 11 },
      },
      grid: { left: 6, right: 6, top: 16, bottom: 2, containLabel: true },
      xAxis: {
        type: 'category',
        data: items.map((item) => item.region),
        axisLine: { lineStyle: { color: AXIS_LINE } },
        axisTick: { show: false },
        axisLabel: { color: MUTED, fontSize: 10, interval: 0 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: SPLIT_LINE } },
        axisLabel: { color: MUTED, fontSize: 10, formatter: (value: number) => compactNumber(value) },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 34,
          data: items.map((item) => item.salesAmount),
          itemStyle: { color: INK_SOFT, borderRadius: [3, 3, 0, 0] },
        },
      ],
    };
  }, [regionsQuery.data]);

  const storeOption = useMemo(() => {
    const items = [...(storesQuery.data ?? [])].reverse();
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: INK,
        borderWidth: 0,
        padding: [8, 12],
        textStyle: { color: '#fff', fontSize: 11 },
      },
      grid: { left: 6, right: 46, top: 6, bottom: 2, containLabel: true },
      xAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: SPLIT_LINE } },
        axisLabel: { color: MUTED, fontSize: 10, formatter: (value: number) => compactNumber(value) },
      },
      yAxis: {
        type: 'category',
        data: items.map((item) => item.storeName),
        axisLine: { lineStyle: { color: AXIS_LINE } },
        axisTick: { show: false },
        axisLabel: { color: INK_SOFT, fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 16,
          data: items.map((item) => item.salesAmount),
          itemStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 1,
              y2: 0,
              colorStops: [
                { offset: 0, color: '#1b2637' },
                { offset: 1, color: '#48566b' },
              ],
            },
            borderRadius: [0, 3, 3, 0],
          },
          label: {
            show: true,
            position: 'right',
            color: MUTED,
            fontSize: 10,
            formatter: (params: { value: number }) => compactNumber(params.value),
          },
        },
      ],
    };
  }, [storesQuery.data]);

  const productColumns: ColumnsType<ProductRankingItem> = useMemo(
    () => [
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
        render: (value: number) => <span className="num">{value.toLocaleString('zh-CN')}</span>,
      },
      {
        title: '销售额',
        dataIndex: 'salesAmount',
        width: 110,
        align: 'right',
        render: (value: number) => <span className="num">{formatCurrency(value)}</span>,
      },
      {
        title: '利润',
        dataIndex: 'profit',
        width: 110,
        align: 'right',
        render: (value: number) => (
          <span className="num num-profit">{formatCurrency(value)}</span>
        ),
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
      <div className="analytics-page">
        <div className="analytics-error">
          <Result
            status="error"
            title="看板数据加载失败"
            subTitle="可能是登录已过期或暂无经营分析权限，请重新登录后重试。"
            extra={
              <Button
                type="primary"
                className="analytics-btn analytics-btn-primary"
                onClick={() => void summaryQuery.refetch()}
              >
                重新加载
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="analytics-page">
      <div className="analytics-inner">
        <Spin spinning={initialLoading} size="large">
          <header className="analytics-head">
            <div>
              <div className="analytics-eyebrow">Business Overview</div>
              <h1 className="analytics-title">经营分析</h1>
              <p className="analytics-subtitle">
                基于门店销售数据的实时聚合 · 切换时间刻度查看同比区间，或交给 AI 解读并给出行动建议
              </p>
            </div>
            <div className="analytics-tools">
              <div className="time-rail" role="tablist" aria-label="时间范围">
                <span className="time-rail-track" />
                <span className="time-rail-fill" style={{ width: `${railPosition}%` }} />
                {DAYS_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="tab"
                    aria-selected={days === option.value}
                    className={`time-rail-tick${days === option.value ? ' is-active' : ''}`}
                    onClick={() => setDays(option.value)}
                  >
                    <span className="time-rail-dot" />
                    <span className="time-rail-label">{option.label}</span>
                  </button>
                ))}
              </div>
              <Button
                type="primary"
                className="analytics-btn analytics-btn-primary"
                icon={<MessageOutlined />}
                onClick={handleAiAnalyze}
              >
                用 AI 分析
              </Button>
              <Button
                className="analytics-btn analytics-btn-ghost"
                icon={<ArrowLeftOutlined />}
                onClick={() => navigate(ROUTE_PATH.root)}
              >
                返回对话
              </Button>
            </div>
          </header>

          <section className="kpi-grid">
            <KpiCard
              label="销售额"
              accent
              value={formatCurrency(summary?.salesAmount ?? 0)}
              growth={summary?.salesGrowth ?? null}
              prevText={`上期 ${formatCurrency(summary?.prevSalesAmount ?? 0)}`}
              spark={salesSpark}
              sparkColor={COPPER}
            />
            <KpiCard
              label="利润"
              valuePositive
              value={formatCurrency(summary?.profit ?? 0)}
              growth={summary?.profitGrowth ?? null}
              prevText={`上期 ${formatCurrency(summary?.prevProfit ?? 0)}`}
              spark={profitSpark}
              sparkColor={TEAL}
            />
            <KpiCard
              label="订单数"
              value={(summary?.orderCount ?? 0).toLocaleString('zh-CN')}
              growth={summary?.orderGrowth ?? null}
              prevText={`上期 ${(summary?.prevOrderCount ?? 0).toLocaleString('zh-CN')}`}
              spark={orderSpark}
              sparkColor="#667085"
            />
            <KpiCard
              label="客单价"
              value={`¥${(summary?.avgOrderValue ?? 0).toFixed(2)}`}
              footnote={`动销门店 ${summary?.storeCount ?? 0} · 商品 ${summary?.productCount ?? 0}`}
              spark={avgSpark}
              sparkColor="#8b95a5"
            />
          </section>

          <section className="chart-grid-main">
            <div className="panel">
              <div className="panel-head">
                <span className="panel-title">销售 / 利润趋势</span>
                <span className="panel-hint">近 {days} 天 · 日粒度</span>
              </div>
              <ReactEChartsCore echarts={echarts} option={trendOption} style={{ height: 318 }} notMerge />
            </div>
            <div className="panel">
              <div className="panel-head">
                <span className="panel-title">大区销售对比</span>
                <span className="panel-hint">销售额</span>
              </div>
              <ReactEChartsCore echarts={echarts} option={regionOption} style={{ height: 318 }} notMerge />
            </div>
          </section>

          <section className="chart-grid-sub">
            <div className="panel">
              <div className="panel-head">
                <span className="panel-title">门店 TOP 10</span>
                <span className="panel-hint">按销售额</span>
              </div>
              <ReactEChartsCore echarts={echarts} option={storeOption} style={{ height: 356 }} notMerge />
            </div>
            <div className="panel">
              <div className="panel-head">
                <span className="panel-title">商品 TOP 10</span>
                <span className="panel-hint">销量 / 销售额 / 利润</span>
              </div>
              <Table<ProductRankingItem>
                className="analytics-table"
                rowKey="productId"
                size="small"
                pagination={false}
                loading={productsQuery.isLoading}
                dataSource={productsQuery.data ?? []}
                columns={productColumns}
                locale={{ emptyText: '暂无数据' }}
              />
            </div>
          </section>
        </Spin>
      </div>
    </div>
  );
}
