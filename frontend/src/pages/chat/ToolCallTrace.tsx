import { useState } from 'react';

export type ToolCallEntry = {
  name: string;
  status: 'start' | 'done';
  error: string | null;
};

interface ToolCallTraceProps {
  entries: ToolCallEntry[];
}

/** 同一 name 的 start/done 合并为一行：后到的最终态覆盖进行态，error 取最近的非空值 */
function mergeByName(entries: ToolCallEntry[]): ToolCallEntry[] {
  const merged = new Map<string, ToolCallEntry>();
  for (const entry of entries) {
    const prev = merged.get(entry.name);
    merged.set(
      entry.name,
      prev ? { ...prev, status: entry.status, error: entry.error ?? prev.error } : entry,
    );
  }
  return Array.from(merged.values());
}

export function ToolCallTrace({ entries }: ToolCallTraceProps) {
  const [expanded, setExpanded] = useState(false);
  const merged = mergeByName(entries);
  if (merged.length === 0) return null;

  return (
    <div className="tool-call-trace">
      <button
        type="button"
        className="tool-call-trace-summary"
        onClick={() => setExpanded((value) => !value)}
      >
        🔧 {merged.length} 个工具调用
      </button>
      {expanded && (
        <ul className="tool-call-trace-list">
          {merged.map((item) => (
            <li key={item.name} className="tool-call-trace-item">
              <span className="tool-call-trace-name">{item.name}</span>
              {item.error != null ? (
                <>
                  <span className="tool-call-trace-status is-error" aria-label="失败">
                    ✗
                  </span>
                  <span className="tool-call-trace-error">{item.error}</span>
                </>
              ) : item.status === 'start' ? (
                <span className="tool-call-trace-status is-running" aria-label="执行中" />
              ) : (
                <span className="tool-call-trace-status is-done" aria-label="完成">
                  ✓
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
