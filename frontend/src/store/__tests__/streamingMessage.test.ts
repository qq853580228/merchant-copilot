import { afterEach, describe, expect, it } from 'vitest';
import {
  appendStreamingContent,
  deleteStreamingContent,
  getStreamingContent,
  markReasoningEnded,
  markStreamingWaiting,
} from '@/store/streamingMessage';

const ID = 'm1';

afterEach(() => {
  deleteStreamingContent(ID);
});

describe('streamingMessage store 阶段切换', () => {
  it('只有空白正文增量时，工具调用仍切 waiting-body', () => {
    appendStreamingContent(ID, { reasoning: '先看数据' });
    markReasoningEnded(ID);
    appendStreamingContent(ID, { content: '\n\n' });

    markStreamingWaiting(ID);

    // 空白增量不算正文已到：否则阶段卡死在 answering，工具轮期间加载态消失
    expect(getStreamingContent(ID)?.phase).toBe('waiting-body');
  });

  it('空白正文之后的第二轮思考回切 thinking', () => {
    appendStreamingContent(ID, { reasoning: '先看数据' });
    markReasoningEnded(ID);
    appendStreamingContent(ID, { content: '\n\n' });
    expect(getStreamingContent(ID)?.phase).toBe('answering');

    appendStreamingContent(ID, { reasoning: '工具结果再核对一下' });

    expect(getStreamingContent(ID)?.phase).toBe('thinking');
    expect(getStreamingContent(ID)?.reasoningActive).toBe(true);
  });

  it('正文已真正输出后，追加的思考不再回切 thinking', () => {
    appendStreamingContent(ID, { reasoning: '先看数据' });
    markReasoningEnded(ID);
    appendStreamingContent(ID, { content: '利润下滑来自华东区。' });

    appendStreamingContent(ID, { reasoning: '再补一句结论' });

    // 正文已出：阶段保持 answering，仅 reasoningActive 标记第二轮思考在途
    expect(getStreamingContent(ID)?.phase).toBe('answering');
    expect(getStreamingContent(ID)?.reasoningActive).toBe(true);
  });
});
