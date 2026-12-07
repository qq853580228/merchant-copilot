function Delta({ value }: { value: number | null }) {
  if (value === null) {
    return <span className="analytics-delta is-flat">—</span>;
  }
  const positive = value >= 0;
  return (
    <span className={`analytics-delta ${positive ? 'is-up' : 'is-down'}`}>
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

export function KpiCard({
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
