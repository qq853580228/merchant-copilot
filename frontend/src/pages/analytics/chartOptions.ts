import type { RegionItem, StoreRankingItem, TrendPoint } from '@/types/analytics';
import { compactNumber } from './format';

/** Ink & Copper 调色板（与 analytics 样式保持一致） */
const INK = '#101828';
const INK_SOFT = '#344054';
const TEAL = '#0f766e';
const MUTED = '#6b7280';
const AXIS_LINE = '#e3dfd6';
const SPLIT_LINE = '#f0ede6';

export function buildTrendOption(points: TrendPoint[]) {
  return {
    color: [INK, TEAL],
    tooltip: {
      trigger: 'axis',
      backgroundColor: INK,
      borderWidth: 0,
      padding: [8, 12],
      textStyle: { color: '#fff', fontSize: 12 },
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
      textStyle: { color: MUTED, fontSize: 12 },
    },
    // boundaryGap:false 时末位日期标签以右边缘为中心，右侧需留出半标签宽度避免被裁切
    grid: { left: 6, right: 24, top: 34, bottom: 2, containLabel: true },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: points.map((point) => point.date.slice(5)),
      axisLine: { lineStyle: { color: AXIS_LINE } },
      axisTick: { show: false },
      axisLabel: { color: MUTED, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: SPLIT_LINE } },
      axisLabel: { color: MUTED, fontSize: 11, formatter: (value: number) => compactNumber(value) },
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
}

export function buildRegionOption(items: RegionItem[]) {
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: INK,
      borderWidth: 0,
      padding: [8, 12],
      textStyle: { color: '#fff', fontSize: 12 },
    },
    grid: { left: 6, right: 6, top: 16, bottom: 2, containLabel: true },
    xAxis: {
      type: 'category',
      data: items.map((item) => item.region),
      axisLine: { lineStyle: { color: AXIS_LINE } },
      axisTick: { show: false },
      axisLabel: { color: MUTED, fontSize: 11, interval: 0 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: SPLIT_LINE } },
      axisLabel: { color: MUTED, fontSize: 11, formatter: (value: number) => compactNumber(value) },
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
}

export function buildStoreOption(ranking: StoreRankingItem[]) {
  const items = [...ranking].reverse();
  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: INK,
      borderWidth: 0,
      padding: [8, 12],
      textStyle: { color: '#fff', fontSize: 12 },
    },
    grid: { left: 6, right: 46, top: 6, bottom: 2, containLabel: true },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: SPLIT_LINE } },
      axisLabel: {
        color: MUTED,
        fontSize: 11,
        formatter: (value: number) => compactNumber(value),
        hideOverlap: true,
      },
    },
    yAxis: {
      type: 'category',
      data: items.map((item) => item.storeName),
      axisLine: { lineStyle: { color: AXIS_LINE } },
      axisTick: { show: false },
      axisLabel: { color: INK_SOFT, fontSize: 12 },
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
          fontSize: 11,
          formatter: (params: { value: number }) => compactNumber(params.value),
        },
      },
    ],
  };
}
