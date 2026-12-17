import {
  parseGenerativeUi,
  type ChartPayload,
  type ChecklistPayload,
  type GenerativeUiPayload,
  type MetricPayload,
  type TablePayload,
} from '@/utils/generativeUi';

const TYPE_LABELS: Record<GenerativeUiPayload['type'], string> = {
  metric: '指标',
  table: '数据表',
  chart: '图表',
  checklist: '清单',
};

function formatValue(value: string | number): string {
  return typeof value === 'number' ? value.toLocaleString('zh-CN') : value;
}

function CardHeader({ type, title }: { type: GenerativeUiPayload['type']; title?: string }) {
  return (
    <header className="ui-card-head">
      <span className="ui-card-badge">{TYPE_LABELS[type]}</span>
      {title && <h4>{title}</h4>}
    </header>
  );
}

function MetricCard({ payload }: { payload: MetricPayload }) {
  return (
    <section className="ui-card" aria-label={payload.title || '指标卡片'}>
      <CardHeader type="metric" title={payload.title} />
      <div className="ui-metric-grid">
        {payload.items.map((item, index) => (
          <div className="ui-metric" key={`${item.label}-${index}`}>
            <span className="ui-metric-label">{item.label}</span>
            <strong className="ui-metric-value">{formatValue(item.value)}</strong>
            {item.delta && (
              <span className={`ui-metric-delta ${item.trend ? `is-${item.trend}` : ''}`}>
                {item.delta}
              </span>
            )}
            {item.hint && <span className="ui-metric-hint">{item.hint}</span>}
          </div>
        ))}
      </div>
    </section>
  );
}

function TableCard({ payload }: { payload: TablePayload }) {
  return (
    <section className="ui-card" aria-label={payload.title || '数据表'}>
      <CardHeader type="table" title={payload.title} />
      <div className="markdown-table-wrap ui-table-wrap">
        <table>
          <thead>
            <tr>
              {payload.columns.map((column, index) => (
                <th key={`${column}-${index}`}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {payload.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {payload.columns.map((_, cellIndex) => (
                  <td key={cellIndex}>{formatValue(row[cellIndex] ?? '')}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ChartCard({ payload }: { payload: ChartPayload }) {
  const max = Math.max(...payload.data.map((point) => point.value), 0);
  const scale = max > 0 ? max : 1;

  return (
    <section className="ui-card" aria-label={payload.title || '图表'}>
      <CardHeader type="chart" title={payload.title} />
      <div className="ui-bars" role="img" aria-label={payload.title || '柱状图'}>
        {payload.data.map((point, index) => {
          const width = point.value <= 0 ? 0 : Math.max((point.value / scale) * 100, 4);
          return (
            <div className="ui-bar-row" key={`${point.label}-${index}`}>
              <span className="ui-bar-label" title={point.label}>
                {point.label}
              </span>
              <span className="ui-bar-track">
                <span className="ui-bar-fill" style={{ width: `${width}%` }} />
              </span>
              <span className="ui-bar-value">
                {formatValue(point.value)}
                {payload.unit && <em>{payload.unit}</em>}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ChecklistCard({ payload }: { payload: ChecklistPayload }) {
  return (
    <section className="ui-card" aria-label={payload.title || '行动清单'}>
      <CardHeader type="checklist" title={payload.title} />
      <ul className="ui-checklist">
        {payload.items.map((item, index) => (
          <li key={`${item.text}-${index}`} className={item.checked ? 'is-checked' : ''}>
            <span className="ui-check" aria-hidden="true">
              {item.checked ? '✓' : ''}
            </span>
            <span className="ui-checklist-body">
              <span className="ui-checklist-text">{item.text}</span>
              {item.hint && <em className="ui-checklist-hint">{item.hint}</em>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GenerativeUi({ source, streaming }: { source: string; streaming?: boolean }) {
  const payload = parseGenerativeUi(source);
  console.log('GenerativeUi');
  
  if (!payload) {
    if (streaming) {
      return (
        <div className="ui-block ui-block-loading" aria-live="polite">
          <span className="ui-block-dot" aria-hidden="true" />
          正在生成结构化卡片…
        </div>
      );
    }
    return (
      <div className="ui-block ui-block-fallback" role="note">
        <span className="ui-block-note">结构化卡片暂时无法解析，以下为原始内容</span>
        <pre>
          <code>{source}</code>
        </pre>
      </div>
    );
  }

  switch (payload.type) {
    case 'metric':
      return <MetricCard payload={payload} />;
    case 'table':
      return <TableCard payload={payload} />;
    case 'chart':
      return <ChartCard payload={payload} />;
    case 'checklist':
      return <ChecklistCard payload={payload} />;
  }
}
