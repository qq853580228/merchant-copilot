import type { ComponentProps } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkCjkFriendly from 'remark-cjk-friendly';
import remarkGfm from 'remark-gfm';

/** 全站统一的基础解析插件：GFM 表格/删除线 + 中文友好断行 */
const defaultRemarkPlugins = [remarkGfm, remarkCjkFriendly];

type MarkdownProps = Omit<ComponentProps<typeof ReactMarkdown>, 'remarkPlugins'> & {
  /** 需要额外插件时整组替换，不传则使用默认组 */
  remarkPlugins?: ComponentProps<typeof ReactMarkdown>['remarkPlugins'];
};

/** 通用 Markdown 渲染：固化基础插件，rehype 插件与自定义组件按需透传 */
export function Markdown({ remarkPlugins = defaultRemarkPlugins, ...rest }: MarkdownProps) {
  return <ReactMarkdown remarkPlugins={remarkPlugins} {...rest} />;
}
