import { ArrowLeftOutlined, MessageOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Result, Spin } from 'antd';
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
import './analytics/index.css';
import { KpiCard } from './analytics/AnalyticsKpi';
import { buildRegionOption, buildStoreOption, buildTrendOption } from './analytics/chartOptions';
import { DAYS_OPTIONS, formatCurrency } from './analytics/format';
import { ProductRankingTable } from './analytics/ProductRankingTable';

// 按需注册 ECharts 模块，避免整包引入（体积从 ~1MB 降至所需图表集合）
echarts.use([
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CanvasRenderer,
]);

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

  const trendOption = useMemo(() => buildTrendOption(trendQuery.data ?? []), [trendQuery.data]);
  const regionOption = useMemo(() => buildRegionOption(regionsQuery.data ?? []), [regionsQuery.data]);
  const storeOption = useMemo(() => buildStoreOption(storesQuery.data ?? []), [storesQuery.data]);

  function handleAiAnalyze() {
    const prompt = `请帮我分析最近 ${days} 天的经营数据：结合销售额、利润趋势、大区与门店排行、商品热销情况，指出当前存在的问题，并给出 3 条可执行的优化建议。`;
    // 直接落到对话路由：/ 会重定向到 /chat，经中转会丢掉 prompt 查询参数
    navigate(`${ROUTE_PATH.chat}?prompt=${encodeURIComponent(prompt)}`);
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
                onClick={() => navigate(ROUTE_PATH.chat)}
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
              sparkColor="#c2410c"
            />
            <KpiCard
              label="利润"
              valuePositive
              value={formatCurrency(summary?.profit ?? 0)}
              growth={summary?.profitGrowth ?? null}
              prevText={`上期 ${formatCurrency(summary?.prevProfit ?? 0)}`}
              spark={profitSpark}
              sparkColor="#0f766e"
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
            <div className="analytics-panel">
              <div className="analytics-panel-head">
                <span className="analytics-panel-title">销售 / 利润趋势</span>
                <span className="analytics-panel-hint">近 {days} 天 · 日粒度</span>
              </div>
              <ReactEChartsCore echarts={echarts} option={trendOption} style={{ height: 318 }} notMerge />
            </div>
            <div className="analytics-panel">
              <div className="analytics-panel-head">
                <span className="analytics-panel-title">大区销售对比</span>
                <span className="analytics-panel-hint">销售额</span>
              </div>
              <ReactEChartsCore echarts={echarts} option={regionOption} style={{ height: 318 }} notMerge />
            </div>
          </section>

          <section className="chart-grid-sub">
            <div className="analytics-panel">
              <div className="analytics-panel-head">
                <span className="analytics-panel-title">门店 TOP 10</span>
                <span className="analytics-panel-hint">按销售额</span>
              </div>
              <ReactEChartsCore echarts={echarts} option={storeOption} style={{ height: 356 }} notMerge />
            </div>
            <div className="analytics-panel">
              <div className="analytics-panel-head">
                <span className="analytics-panel-title">商品 TOP 10</span>
                <span className="analytics-panel-hint">销量 / 销售额 / 利润</span>
              </div>
              <ProductRankingTable
                data={productsQuery.data ?? []}
                loading={productsQuery.isLoading}
              />
            </div>
          </section>
        </Spin>
      </div>
    </div>
  );
}
