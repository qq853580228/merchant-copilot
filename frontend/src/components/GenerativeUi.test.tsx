// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { parseGenerativeUi } from '@/utils/generativeUi';
import { GenerativeUi } from './GenerativeUi';

describe('parseGenerativeUi', () => {
  it('解析指标卡并忽略非法 trend', () => {
    const payload = parseGenerativeUi(
      JSON.stringify({
        type: 'metric',
        title: '概览',
        items: [{ label: '成交额', value: 12480, delta: '+8%', trend: 'unknown' }],
      }),
    );
    expect(payload).toMatchObject({
      type: 'metric',
      title: '概览',
      items: [{ label: '成交额', value: 12480, delta: '+8%' }],
    });
  });

  it('拒绝缺少必填字段的结构', () => {
    expect(parseGenerativeUi('{"type":"metric","items":[]}')).toBeNull();
    expect(parseGenerativeUi('{"type":"chart","data":[{"label":"周一","value":"高"}]}')).toBeNull();
    expect(parseGenerativeUi('not json')).toBeNull();
  });

  it('限制最多渲染 8 条数据', () => {
    const data = Array.from({ length: 12 }, (_, index) => ({ label: `第${index}天`, value: index }));
    const payload = parseGenerativeUi(JSON.stringify({ type: 'chart', data }));
    expect(payload?.type).toBe('chart');
    if (payload?.type === 'chart') expect(payload.data).toHaveLength(8);
  });
});

describe('<GenerativeUi />', () => {
  it('渲染数据表', () => {
    render(
      <GenerativeUi
        source={JSON.stringify({
          type: 'table',
          title: '渠道表现',
          columns: ['渠道', '转化率'],
          rows: [['自然搜索', '3.1%']],
        })}
      />,
    );
    expect(screen.getByText('渠道表现')).toBeInTheDocument();
    expect(screen.getByText('自然搜索')).toBeInTheDocument();
    expect(screen.getByText('3.1%')).toBeInTheDocument();
  });

  it('渲染柱状图并带单位', () => {
    render(
      <GenerativeUi
        source={JSON.stringify({
          type: 'chart',
          title: '近 3 天订单',
          unit: '单',
          data: [
            { label: '周一', value: 128 },
            { label: '周二', value: 152 },
          ],
        })}
      />,
    );
    expect(screen.getByRole('img', { name: '近 3 天订单' })).toBeInTheDocument();
    expect(screen.getByText('128')).toBeInTheDocument();
    expect(screen.getAllByText('单')).toHaveLength(2);
  });

  it('渲染行动清单并区分完成状态', () => {
    const { container } = render(
      <GenerativeUi
        source={JSON.stringify({
          type: 'checklist',
          title: '今日待办',
          items: [
            { text: '检查主图点击率', checked: false, hint: '优先处理高曝光商品' },
            { text: '汇总差评原因', checked: true },
          ],
        })}
      />,
    );
    expect(screen.getByText('检查主图点击率')).toBeInTheDocument();
    expect(container.querySelectorAll('.ui-checklist li.is-checked')).toHaveLength(1);
  });

  it('流式中解析失败展示生成占位，结束后回退原文', () => {
    const { rerender } = render(<GenerativeUi source={'{"type":'} streaming />);
    expect(screen.getByText('正在生成结构化卡片…')).toBeInTheDocument();
    rerender(<GenerativeUi source={'{"type":'} />);
    expect(screen.getByText('结构化卡片暂时无法解析，以下为原始内容')).toBeInTheDocument();
  });
});
