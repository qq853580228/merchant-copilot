import rehypeHighlight from 'rehype-highlight';
import { GenerativeUi } from '@/components/GenerativeUi';
import { Markdown } from '@/components/Markdown';
import { readUiBlock } from '@/components/MessageBubble/helpers';
import { rehypeStreamFade } from '@/utils/streamFade';

interface AssistantContentProps {
  content: string;
  isStreaming: boolean;
}

const rehypePluginsNormal = [rehypeHighlight];

/** 结尾「整行只有标记符」的未完成行，如 "\n-"、"\n--"、"\n=" */
const TRAILING_MARKER_LINE = /\r?\n {0,3}[-=*+]{1,}[ \t]*$/;

/**
 * 流式期间扣住结尾只写了标记符的一行：段落后面刚收到一个 "-" 时，
 * Markdown 会把上一段当成 setext 标题解析，整段已渲染正文临时变成 h2（加粗变大），
 * 等列表内容到齐再弹回正文样式，视觉上就是闪一下。
 */
function holdBackMarkerLine(content: string): string {
  return content.replace(TRAILING_MARKER_LINE, '');
}

/** 助手正文：Markdown 渲染（ui 代码块 → 生成式 UI） */
export function AssistantContent({ content, isStreaming }: AssistantContentProps) {
  const rehypePlugins = isStreaming
    ? [rehypeHighlight, rehypeStreamFade]
    : rehypePluginsNormal;
  // 无正文或仅有空白字符（部分模型会先返回换行 delta）时不渲染正文卡，
  // 否则会画出没有内容的空气泡；正文前阶段由思考面板与工具轨迹填充
  if (!content?.trim()) return null;
  const rendered = isStreaming ? holdBackMarkerLine(content) : content;
  return (
    <div className="assistant-content">
      <div className="markdown-body">
        <Markdown
          rehypePlugins={rehypePlugins}
          components={{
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
                return <GenerativeUi source={uiSource} streaming={isStreaming} />;
              }
              return <pre className="markdown-pre">{children}</pre>;
            },
          }}
        >
          {rendered}
        </Markdown>
      </div>
    </div>
  );
}
