import rehypeHighlight from 'rehype-highlight';
import { memo, useRef, type ComponentProps } from 'react';
import { GenerativeUi } from '@/components/GenerativeUi';
import { Markdown } from '@/components/Markdown';
import { readUiBlock } from '@/components/MessageBubble/helpers';
import { rehypeStreamFade } from '@/utils/streamFade';

interface AssistantContentProps {
  content: string;
  isStreaming: boolean;
}

const rehypePluginsNormal = [rehypeHighlight];
const rehypePluginsStreaming = [rehypeHighlight, rehypeStreamFade];

/** 结尾「整行只有标记符」的未完成行，如 "\n-"、"\n--"、"\n=" */
const TRAILING_MARKER_LINE = /\r?\n {0,3}[-=*+]{1,}[ \t]*$/;

/** 代码围栏起始行：``` 或 ~~~（至多 3 个前导空格） */
const FENCE_LINE = /^ {0,3}(`{3,}|~{3,})/;
/**
 * 延续上一块构造的行：列表项、有序列表、引用、表格行、缩进续行。
 * 空行后的这类行不能当作新的可独立区块切开，否则列表/表格会被拆成两段解析。
 */
const CONTINUATION_LINE = /^ {0,3}(?:[-*+]|\d{1,9}[.)]|>|\|| {4,}|\t)/;

/**
 * 流式期间扣住结尾只写了标记符的一行：段落后面刚收到一个 "-" 时，
 * Markdown 会把上一段当成 setext 标题解析，整段已渲染正文临时变成 h2（加粗变大），
 * 等列表内容到齐再弹回正文样式，视觉上就是闪一下。
 */
function holdBackMarkerLine(content: string): string {
  return content.replace(TRAILING_MARKER_LINE, '');
}

/**
 * 把流式正文切成可独立解析的区块：在空行处切分，代码围栏内的空行不切，
 * 列表/表格/引用/缩进等延续块也不切，保证切出来的每一块单独解析与整体解析结果一致。
 */
function splitStreamBlocks(content: string): string[] {
  const lines = content.split('\n');
  const offsets: number[] = [0];
  for (let index = 0; index < lines.length - 1; index += 1) {
    offsets.push(offsets[index] + lines[index].length + 1);
  }

  const starts: number[] = [0];
  let fenceChar = '';
  let fenceLength = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = FENCE_LINE.exec(line);
    if (fence) {
      const marker = fence[1][0];
      if (!fenceChar) {
        fenceChar = marker;
        fenceLength = fence[1].length;
      } else if (marker === fenceChar && fence[1].length >= fenceLength) {
        fenceChar = '';
        fenceLength = 0;
      }
      continue;
    }
    if (fenceChar || line.trim()) continue;

    let next = index + 1;
    while (next < lines.length && !lines[next].trim()) next += 1;
    // 结尾的空行：最后一块还在增长，保持不切
    if (next >= lines.length) break;
    if (CONTINUATION_LINE.test(lines[next])) continue;
    starts.push(offsets[next]);
  }

  const blocks: string[] = [];
  for (let index = 0; index < starts.length; index += 1) {
    const end = index + 1 < starts.length ? starts[index + 1] : content.length;
    blocks.push(content.slice(starts[index], end));
  }
  return blocks;
}

type MarkdownComponents = NonNullable<ComponentProps<typeof Markdown>['components']>;

/** 按「是否流式」构建块级渲染器：两个变体各自恒定，避免每次渲染重建对象 */
function createComponents(streaming: boolean): MarkdownComponents {
  return {
    a: ({ href, children }) => (
      <a href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    ),
    table: ({ children }) => (
      <div className="markdown-table-wrap">
        <table>{children}</table>
      </div>
    ),
    pre: ({ children }) => {
      const uiSource = readUiBlock(children);
      if (uiSource !== null) {
        return <GenerativeUi source={uiSource} streaming={streaming} />;
      }
      return <pre className="markdown-pre">{children}</pre>;
    },
  };
}

const componentsFinal = createComponents(false);
const componentsStreaming = createComponents(true);

interface MarkdownBodyProps {
  content: string;
  streaming: boolean;
}

/**
 * 单个正文区块：内容与流式态不变时跳过重解析。
 * 流式增量只会改动最后一块，已定稿区块保持原样；
 * 勾选模式切换、弹窗开关、生成状态轮询等整页重提交也不会再重解析正文。
 */
const MarkdownBody = memo(function MarkdownBody({ content, streaming }: MarkdownBodyProps) {
  return (
    <Markdown
      rehypePlugins={streaming ? rehypePluginsStreaming : rehypePluginsNormal}
      components={streaming ? componentsStreaming : componentsFinal}
    >
      {content}
    </Markdown>
  );
});

/** 助手正文：Markdown 渲染（ui 代码块 → 生成式 UI） */
export function AssistantContent({ content, isStreaming }: AssistantContentProps) {
  /** 一旦以流式进入就保持分块结构，避免收尾时整段重建 DOM（图表/表格会闪一下） */
  const blockModeRef = useRef(isStreaming);
  if (isStreaming) blockModeRef.current = true;

  // 无正文或仅有空白字符（部分模型会先返回换行 delta）时不渲染正文卡，
  // 否则会画出没有内容的空气泡；正文前阶段由思考面板与工具轨迹填充
  if (!content?.trim()) return null;

  const blocks = blockModeRef.current ? splitStreamBlocks(content) : [content];
  const lastIndex = blocks.length - 1;
  return (
    <div className="assistant-content">
      <div className="markdown-body">
        {blocks.map((block, index) => (
          <MarkdownBody
            key={`block-${index}`}
            content={isStreaming && index === lastIndex ? holdBackMarkerLine(block) : block}
            streaming={isStreaming}
          />
        ))}
      </div>
    </div>
  );
}
