export type Trend = 'up' | 'down' | 'flat';

export interface MetricItem {
  label: string;
  value: string | number;
  delta?: string;
  trend?: Trend;
  hint?: string;
}

export interface MetricPayload {
  type: 'metric';
  title?: string;
  items: MetricItem[];
}

export interface TablePayload {
  type: 'table';
  title?: string;
  columns: string[];
  rows: (string | number)[][];
}

export interface ChartPayload {
  type: 'chart';
  title?: string;
  unit?: string;
  data: { label: string; value: number }[];
}

export interface ChecklistPayload {
  type: 'checklist';
  title?: string;
  items: { text: string; checked: boolean; hint?: string }[];
}

export type GenerativeUiPayload = MetricPayload | TablePayload | ChartPayload | ChecklistPayload;

const MAX_ITEMS = 8;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function readScalar(value: unknown): string | number | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return undefined;
}

function parseMetricItem(value: unknown): MetricItem | null {
  const item = asRecord(value);
  if (!item) return null;
  const label = readText(item.label);
  const metricValue = readScalar(item.value);
  if (!label || metricValue === undefined) return null;
  const trend =
    item.trend === 'up' || item.trend === 'down' || item.trend === 'flat' ? item.trend : undefined;
  return {
    label,
    value: metricValue,
    delta: readText(item.delta),
    trend,
    hint: readText(item.hint),
  };
}

function parsePayload(raw: unknown): GenerativeUiPayload | null {
  const data = asRecord(raw);
  if (!data) return null;
  const title = readText(data.title);

  switch (data.type) {
    case 'metric': {
      if (!Array.isArray(data.items)) return null;
      const items = data.items.map(parseMetricItem);
      if (items.some((item) => item === null)) return null;
      const valid = (items as MetricItem[]).slice(0, MAX_ITEMS);
      return valid.length ? { type: 'metric', title, items: valid } : null;
    }
    case 'table': {
      if (!Array.isArray(data.columns) || !Array.isArray(data.rows)) return null;
      const columns = data.columns.map(readText);
      if (!columns.length || columns.some((column) => !column)) return null;
      const rows = data.rows.map((row) => {
        if (!Array.isArray(row)) return null;
        return row.map((cell) => {
          const scalar = readScalar(cell);
          if (scalar !== undefined) return scalar;
          return typeof cell === 'boolean' ? String(cell) : '';
        });
      });
      if (rows.some((row) => row === null)) return null;
      return {
        type: 'table',
        title,
        columns: columns as string[],
        rows: (rows as (string | number)[][]).slice(0, MAX_ITEMS),
      };
    }
    case 'chart': {
      if (!Array.isArray(data.data)) return null;
      const points = data.data.map((point) => {
        const entry = asRecord(point);
        const label = readText(entry?.label);
        const value = entry?.value;
        if (!label || typeof value !== 'number' || !Number.isFinite(value)) return null;
        return { label, value };
      });
      if (points.some((point) => point === null)) return null;
      const valid = (points as { label: string; value: number }[]).slice(0, MAX_ITEMS);
      return valid.length ? { type: 'chart', title, unit: readText(data.unit), data: valid } : null;
    }
    case 'checklist': {
      if (!Array.isArray(data.items)) return null;
      const items = data.items.map((item) => {
        const entry = asRecord(item);
        const text = readText(entry?.text);
        if (!text) return null;
        return { text, checked: entry?.checked === true, hint: readText(entry?.hint) };
      });
      if (items.some((item) => item === null)) return null;
      const valid = (items as ChecklistPayload['items']).slice(0, MAX_ITEMS);
      return valid.length ? { type: 'checklist', title, items: valid } : null;
    }
    default:
      return null;
  }
}

export function parseGenerativeUi(source: string): GenerativeUiPayload | null {
  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch {
    return null;
  }
  return parsePayload(raw);
}
