// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ToolCallTrace, type ToolCallEntry } from '../ToolCallTrace';

const ENTRIES: ToolCallEntry[] = [
  { name: 'get_sales_summary', status: 'start', error: null },
  { name: 'get_sales_summary', status: 'done', error: null },
  { name: 'query_shop_info', status: 'start', error: null },
];

const ERROR_ENTRIES: ToolCallEntry[] = [
  { name: 'get_sales_summary', status: 'start', error: null },
  { name: 'get_sales_summary', status: 'done', error: '下游服务超时' },
];

describe('ToolCallTrace', () => {
  it('同一 name 的 start/done 合并为一行，摘要显示合并后数量', () => {
    render(<ToolCallTrace entries={ENTRIES} />);
    fireEvent.click(screen.getByRole('button', { name: /2 个工具调用/ }));
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('get_sales_summary');
    expect(rows[1]).toHaveTextContent('query_shop_info');
    // done 最终态覆盖 start 进行态
    expect(screen.getByLabelText('完成')).toBeInTheDocument();
    expect(screen.getByLabelText('执行中')).toBeInTheDocument();
  });

  it('error 显示失败状态与错误文案', () => {
    render(<ToolCallTrace entries={ERROR_ENTRIES} />);
    fireEvent.click(screen.getByRole('button', { name: /1 个工具调用/ }));
    expect(screen.getByLabelText('失败')).toBeInTheDocument();
    expect(screen.getByText('下游服务超时')).toBeInTheDocument();
  });

  it('默认折叠为摘要，点击展开/收起明细', () => {
    render(<ToolCallTrace entries={ENTRIES} />);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    const toggle = screen.getByRole('button');
    fireEvent.click(toggle);
    expect(screen.getByRole('list')).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
