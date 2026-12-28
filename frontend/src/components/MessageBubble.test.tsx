// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MessageBubble } from './MessageBubble';
import type { Message } from '@/types';
import { formatMessageTime } from '@/utils/util';

const base = {
  id: 'm1',
  createdAt: Date.now(),
} as const;

function msg(overrides: Partial<Message>): Message {
  return { ...base, ...overrides } as Message;
}

describe('<MessageBubble />', () => {
  it('渲染用户消息内容', () => {
    render(
      <MessageBubble
        message={msg({ role: 'user', content: '本月利润为什么下滑？', status: 'done' })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('本月利润为什么下滑？')).toBeInTheDocument();
  });

  it('渲染助手消息的 Markdown 内容', () => {
    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '# 经营摘要\n\n利润环比下降 8%', status: 'done' })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByRole('heading', { name: '经营摘要' })).toBeInTheDocument();
    expect(screen.getByText(/利润环比下降 8%/)).toBeInTheDocument();
  });

  it('重新生成后优先展示本次生成时间', () => {
    const createdAt = '2020-01-02T03:04:05.000Z';
    const regeneratedAt = '2021-02-03T04:05:06.000Z';
    const { container } = render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '新的回答',
          status: 'done',
          createdAt,
          regeneratedAt,
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );

    expect(container.querySelector('time')).toHaveTextContent(formatMessageTime(regeneratedAt));
    expect(container.querySelector('time')).not.toHaveTextContent(formatMessageTime(createdAt));
  });

  it('有 RAG 引用时渲染参考来源，无引用时不渲染', () => {
    const { unmount } = render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '利润下滑主要来自华东区。',
          status: 'done',
          references: [
            {
              documentId: 1,
              sourcePath: 'docs/q2-report.pdf',
              chunkIndex: 3,
              content: '华东区二季度利润环比下降 12%',
              score: 0.87,
            },
          ],
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('参考来源')).toBeInTheDocument();
    expect(screen.getByText(/docs\/q2-report\.pdf#片段3/)).toBeInTheDocument();
    expect(screen.getByText('华东区二季度利润环比下降 12%')).toBeInTheDocument();
    unmount();

    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '利润下滑主要来自华东区。', status: 'done' })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText('参考来源')).not.toBeInTheDocument();
  });

  it('正文出现才折叠思考面板，正文首字到达即折叠参考来源', () => {
    const references = [
      {
        documentId: 1,
        sourcePath: 'docs/q2-report.pdf',
        chunkIndex: 3,
        content: '华东区二季度利润环比下降 12%',
        score: 0.87,
      },
    ];
    const props = { canRegenerate: false, onRetry: vi.fn(), onRegenerate: vi.fn() };
    const { rerender } = render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '',
          status: 'streaming',
          reasoning: '先核对数据口径',
          references,
        })}
        streamPhase="thinking"
        {...props}
      />,
    );
    expect((screen.getByLabelText('参考来源') as HTMLDetailsElement).open).toBe(true);
    expect((document.querySelector('.reasoning-panel') as HTMLDetailsElement).open).toBe(true);

    // 思考未结束（waiting-body 等工具）：思考面板不折；正文未到，参考来源仍展开
    rerender(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '',
          status: 'streaming',
          reasoning: '先核对数据口径',
          references,
        })}
        streamPhase="waiting-body"
        {...props}
      />,
    );
    expect((document.querySelector('.reasoning-panel') as HTMLDetailsElement).open).toBe(true);
    expect((screen.getByLabelText('参考来源') as HTMLDetailsElement).open).toBe(true);

    // reasoning_end 到达（answering）：正文未到不折叠（避免工具轮后重开闪烁），参考来源仍展开
    rerender(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '',
          status: 'streaming',
          reasoning: '先核对数据口径',
          references,
        })}
        streamPhase="answering"
        {...props}
      />,
    );
    expect((document.querySelector('.reasoning-panel') as HTMLDetailsElement).open).toBe(true);
    expect((screen.getByLabelText('参考来源') as HTMLDetailsElement).open).toBe(true);

    // 工具轮后新一轮思考（phase 回 thinking）：面板保持展开，无折叠-重开闪烁
    rerender(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '',
          status: 'streaming',
          reasoning: '先核对数据口径，再拉取工具结果',
          references,
        })}
        streamPhase="thinking"
        {...props}
      />,
    );
    expect((document.querySelector('.reasoning-panel') as HTMLDetailsElement).open).toBe(true);

    // 正文首字到达：参考来源即折，不等 done；正文已出后思考卡保持折叠不回跳
    rerender(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '利润下滑来自华东区。',
          status: 'streaming',
          reasoning: '先核对数据口径',
          references,
        })}
        streamPhase="answering"
        {...props}
      />,
    );
    expect((screen.getByLabelText('参考来源') as HTMLDetailsElement).open).toBe(false);
    expect((document.querySelector('.reasoning-panel') as HTMLDetailsElement).open).toBe(false);
  });

  it('面板标题随流式阶段切换：正文输出已完成，第二轮思考在途回到正在思考', () => {
    const props = { canRegenerate: false, onRetry: vi.fn(), onRegenerate: vi.fn() };
    const { rerender } = render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '利润下滑来自华东区。',
          status: 'streaming',
          reasoning: '先核对数据口径',
        })}
        streamPhase="answering"
        {...props}
      />,
    );
    // 第一轮 reasoning_end 后正文输出：标题已完成，无流光
    expect(screen.getByText('已完成')).toBeInTheDocument();
    expect(
      (document.querySelector('.reasoning-panel summary em') as HTMLElement).className,
    ).not.toContain('thinking-sweep');

    // 第二轮 reasoning 增量在途：折叠卡标题回到正在思考，恢复流光
    rerender(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '利润下滑来自华东区。',
          status: 'streaming',
          reasoning: '先核对数据口径，再拉取工具结果',
        })}
        streamPhase="answering"
        streamReasoningActive
        {...props}
      />,
    );
    expect(screen.getByText('正在思考')).toBeInTheDocument();
    expect(
      (document.querySelector('.reasoning-panel summary em') as HTMLElement).className,
    ).toContain('thinking-sweep');
  });

  it('用户手动切换参考来源后，自动折叠不再接管', () => {
    const references = [
      {
        documentId: 1,
        sourcePath: 'docs/q2-report.pdf',
        chunkIndex: 3,
        content: '华东区二季度利润环比下降 12%',
        score: 0.87,
      },
    ];
    const props = { canRegenerate: false, onRetry: vi.fn(), onRegenerate: vi.fn() };
    const { rerender } = render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '', status: 'streaming', references })}
        {...props}
      />,
    );
    expect((screen.getByLabelText('参考来源') as HTMLDetailsElement).open).toBe(true);

    // 正文首字到达自动折叠
    rerender(
      <MessageBubble
        message={msg({ role: 'assistant', content: '正文开始', status: 'streaming', references })}
        {...props}
      />,
    );
    const folded = screen.getByLabelText('参考来源') as HTMLDetailsElement;
    expect(folded.open).toBe(false);

    // 用户手动点开（接管），正文继续增长不再被自动折叠
    fireEvent.click(folded.querySelector('summary')!);
    rerender(
      <MessageBubble
        message={msg({ role: 'assistant', content: '正文开始且继续增长', status: 'streaming', references })}
        {...props}
      />,
    );
    expect((screen.getByLabelText('参考来源') as HTMLDetailsElement).open).toBe(true);
  });

  it('助手 footer 提供点赞点踩，更多菜单含删除与举报', async () => {
    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '利润下滑主要来自华东区。', status: 'done' })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('点赞')).toBeInTheDocument();
    expect(screen.getByLabelText('点踩')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('更多操作'));
    expect(await screen.findByText('删除')).toBeInTheDocument();
    expect(await screen.findByText('反馈与举报')).toBeInTheDocument();
    // 删除不再直接外露，收进「更多」
    expect(screen.queryByLabelText('删除这条对话')).not.toBeInTheDocument();
  });

  it('report-only footer 仅展示举报入口', () => {
    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '利润下滑主要来自华东区。', status: 'done' })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
        footerMode="report-only"
        reportCategories={['有害/不安全', '其他']}
      />,
    );
    expect(screen.getByLabelText('举报这条消息')).toBeInTheDocument();
    expect(screen.queryByLabelText('点赞')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('更多操作')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('删除这条对话')).not.toBeInTheDocument();
  });

  it('渲染中文标点紧邻的加粗标记', () => {
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '**下一步：**先确定一个经营目标',
          status: 'done',
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('下一步：').tagName).toBe('STRONG');
  });

  it('将 ui 代码块渲染为结构化卡片', () => {
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content:
            '```ui\n{"type":"metric","title":"本周概览","items":[{"label":"成交额","value":"¥12,480"}]}\n```',
          status: 'done',
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('本周概览')).toBeInTheDocument();
    expect(screen.getByText('¥12,480')).toBeInTheDocument();
    expect(screen.getByText('指标')).toBeInTheDocument();
  });

  it('ui 代码块 JSON 非法时回退展示原文', () => {
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '```ui\n{"type":"metric",\n```',
          status: 'done',
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('结构化卡片暂时无法解析，以下为原始内容')).toBeInTheDocument();
  });

  it('展示推理过程与用户图片附件', () => {
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '结论',
          status: 'done',
          reasoning: '先核对数据口径，再给出建议。',
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    // 面板标题为动态标签：已完成 / 已思考 Xs / 正在思考
    expect(screen.getByText('已完成')).toBeInTheDocument();
    expect(screen.getByText('先核对数据口径，再给出建议。')).toBeInTheDocument();

    render(
      <MessageBubble
        message={msg({
          role: 'user',
          content: '看下这张截图',
          status: 'done',
          attachments: [
            {
              id: 'a1',
              url: '/api/uploads/a1',
              name: 'sales.png',
              contentType: 'image/png',
              size: 1024,
            },
          ],
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByAltText('sales.png')).toBeInTheDocument();
  });

  it('丢弃正文占位：正文前任何阶段都不渲染 thinking-state', () => {
    const { rerender } = render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '', status: 'streaming' })}
        streamPhase={null}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText('助手正在思考')).not.toBeInTheDocument();

    // 占位已丢弃：思考/等工具/正文加载各阶段正文卡一律不渲染（由思考面板与工具轨迹填充）
    for (const phase of ['thinking', 'waiting-body', 'answering'] as const) {
      rerender(
        <MessageBubble
          message={msg({ role: 'assistant', content: '', status: 'streaming' })}
          streamPhase={phase}
          canRegenerate={false}
          onRetry={vi.fn()}
          onRegenerate={vi.fn()}
        />,
      );
      expect(screen.queryByLabelText('助手正在思考')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('助手正在生成回答')).not.toBeInTheDocument();
    }
  });

  it('正文前加载交互：流式无正文时思考面板先展示正在分析问题', () => {
    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '', status: 'streaming', reasoning: null })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('正在分析问题…')).toBeInTheDocument();
    // 未开始思考的加载窗口用中性文案：不思考模型不再自称「正在思考」后闪消
    expect(screen.getByText('正在分析')).toBeInTheDocument();
    expect(screen.queryByText('正在思考')).not.toBeInTheDocument();
  });

  it('空白正文增量不当作正文已到：不渲染正文卡，思考面板保留为加载交互', () => {
    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '\n\n', status: 'streaming', reasoning: null })}
        streamPhase="thinking"
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    // 正文卡仍不渲染（trim 后为空），但面板不能因此消失，否则等待窗口只剩空壳气泡
    expect(document.querySelector('.assistant-content')).toBeNull();
    expect(screen.getByText('正在分析问题…')).toBeInTheDocument();
    expect(screen.getByText('正在分析')).toBeInTheDocument();
  });

  it('空白正文不折叠思考面板，多轮思考/工具窗口保持加载交互', () => {
    const props = { canRegenerate: false, onRetry: vi.fn(), onRegenerate: vi.fn() };
    const { rerender } = render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '',
          status: 'streaming',
          reasoning: '先核对数据口径',
        })}
        streamPhase="thinking"
        {...props}
      />,
    );
    expect((document.querySelector('.reasoning-panel') as HTMLDetailsElement).open).toBe(true);

    // 第一轮思考结束，模型只吐了 "\n\n"：正文并未真正成文，面板不折叠
    rerender(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '\n\n',
          status: 'streaming',
          reasoning: '先核对数据口径',
        })}
        streamPhase="answering"
        {...props}
      />,
    );
    expect((document.querySelector('.reasoning-panel') as HTMLDetailsElement).open).toBe(true);
    expect(screen.getByText('已完成')).toBeInTheDocument();

    // 工具轮后第二轮思考：阶段回 thinking，面板保持展开并回到「正在思考」
    rerender(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '\n\n',
          status: 'streaming',
          reasoning: '先核对数据口径，再看工具结果',
        })}
        streamPhase="thinking"
        streamReasoningActive
        {...props}
      />,
    );
    expect((document.querySelector('.reasoning-panel') as HTMLDetailsElement).open).toBe(true);
    expect(screen.getByText('正在思考')).toBeInTheDocument();

    // 正文真正开始输出：面板折叠、正文卡出现
    rerender(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '\n\n最终结论',
          status: 'streaming',
          reasoning: '先核对数据口径',
        })}
        streamPhase="answering"
        {...props}
      />,
    );
    expect((document.querySelector('.reasoning-panel') as HTMLDetailsElement).open).toBe(false);
    expect(document.querySelector('.assistant-content')).not.toBeNull();
  });

  it('停止后无真实思考内容（reasoning 空串）不保留思考面板', () => {
    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '', status: 'stopped', reasoning: '' })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    // 占位空串不再算作有思考内容：停止后不闪「已完成」，面板随流式结束直接卸载
    expect(screen.queryByText('已完成')).not.toBeInTheDocument();
    expect(screen.queryByText('正在分析问题…')).not.toBeInTheDocument();
  });

  it('未生成正文就停止的助手消息，更多菜单仍可删除', async () => {
    const onDelete = vi.fn();
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '',
          status: 'stopped',
          reasoning: '',
          durationMs: 1200,
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getByLabelText('更多操作'));
    fireEvent.click(await screen.findByText('删除'));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('流式期间渐显只作用于尾部段落，代码块内不生成渐显字符', () => {
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '结论：\n```js\nconst x = 1;\n```\n后续说明文字',
          status: 'streaming',
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    // pre 内不做渐显包装：rehype-highlight 随流式增长会回溯重新分词，
    // 旧字符 span 被重挂载时若带动画就会反复重放（pre 闪烁）
    expect(document.querySelectorAll('pre .stream-fade')).toHaveLength(0);
    // 尾部段落仍逐字渐显
    expect(document.querySelectorAll('.markdown-body .stream-fade').length).toBeGreaterThan(0);
  });

  it('流式增长时已渲染的渐显字符不被重挂载（动画不重放）', () => {
    const content1 = '本月利润下滑，主要原因是华东区库存周转放慢，';
    const props = { canRegenerate: false, onRetry: vi.fn(), onRegenerate: vi.fn() };
    const { rerender } = render(
      <MessageBubble message={msg({ role: 'assistant', content: content1, status: 'streaming' })} {...props} />,
    );
    const spansBefore = Array.from(document.querySelectorAll('.markdown-body .stream-fade'));
    expect(spansBefore.length).toBeGreaterThan(0);

    rerender(
      <MessageBubble
        message={msg({ role: 'assistant', content: content1 + '建议先清理滞销 SKU。', status: 'streaming' })}
        {...props}
      />,
    );
    const disconnected = spansBefore.filter((span) => !document.contains(span));
    expect(disconnected).toHaveLength(0);
  });

  it('流式收到尚未成形的列表标记时不把上一段渲染成标题', () => {
    const props = { canRegenerate: false, onRetry: vi.fn(), onRegenerate: vi.fn() };
    const { rerender } = render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '本月利润下滑原因：\n-', status: 'streaming' })}
        {...props}
      />,
    );
    // 段落后面刚收到一个 "-" 时，Markdown 会把上一段当 setext 标题解析（16px/650），
    // 等列表内容到齐再弹回正文样式，慢速流式下整段会闪一下
    expect(document.querySelector('.markdown-body h1, .markdown-body h2')).toBeNull();
    expect(document.querySelector('.markdown-body p')).toHaveTextContent('本月利润下滑原因：');

    rerender(
      <MessageBubble
        message={msg({ role: 'assistant', content: '本月利润下滑原因：\n- 库存周转放慢', status: 'streaming' })}
        {...props}
      />,
    );
    expect(document.querySelector('.markdown-body li')).toHaveTextContent('库存周转放慢');
  });

  it('失败态展示重试按钮并触发 onRetry', () => {
    const onRetry = vi.fn();
    const message = msg({ role: 'assistant', content: '', status: 'error' });
    render(
      <MessageBubble
        message={message}
        error={{ message: '生成失败，请重试', retryable: true }}
        canRegenerate={false}
        onRetry={onRetry}
        onRegenerate={vi.fn()}
      />,
    );
    const retryBtn = screen.getByRole('button', { name: /重试/ });
    fireEvent.click(retryBtn);
    expect(onRetry).toHaveBeenCalledWith(message);
  });

  it('失败且无内容时不渲染空白助手气泡，仅展示错误与重试', () => {
    const onRetry = vi.fn();
    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '', status: 'error' })}
        error={{ message: '生成失败，请重试', retryable: true }}
        canRegenerate={false}
        onRetry={onRetry}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('生成失败，请重试')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /重试/ })).toBeInTheDocument();
    // 不再渲染空白气泡的头像与标题
    expect(screen.queryByText('掌柜')).not.toBeInTheDocument();
  });

  it('失败但有内容时仍渲染助手气泡正文', () => {
    render(
      <MessageBubble
        message={msg({ role: 'assistant', content: '已返回部分内容', status: 'error' })}
        error={{ message: '生成中断', retryable: true }}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('掌柜')).toBeInTheDocument();
    expect(screen.getByText('已返回部分内容')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /重试/ })).toBeInTheDocument();
  });

  it('刷新后无内存失败信息时展示落库的错误文案', () => {
    render(
      <MessageBubble
        message={msg({
          role: 'assistant',
          content: '',
          status: 'error',
          errorMessage: 'AI 服务暂时不可用，请稍后重试',
        })}
        canRegenerate={false}
        onRetry={vi.fn()}
        onRegenerate={vi.fn()}
      />,
    );
    expect(screen.getByText('AI 服务暂时不可用，请稍后重试')).toBeInTheDocument();
    expect(screen.queryByText('这次回答没有完成，请重试。')).not.toBeInTheDocument();
  });

  it('canRegenerate 时展示「重新生成」按钮', () => {
    const onRegenerate = vi.fn();
    const message = msg({ role: 'assistant', content: '回答', status: 'done' });
    render(
      <MessageBubble
        message={message}
        canRegenerate
        onRetry={vi.fn()}
        onRegenerate={onRegenerate}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /重新生成/ }));
    expect(onRegenerate).toHaveBeenCalledWith(message);
  });
});
