import type { Element, ElementContent, Root, RootContent, Text } from 'hast';

/**
 * 流式回答文字渐显（rehype 插件，仅流式期间挂到 ReactMarkdown）。
 *
 * 只包装「文档序最后一个、且不在 pre 内」的 text 节点——即正在流式到达的尾部：
 * - 尾部新到达的字符挂载新节点，触发 CSS 渐显动画（见 styles/markdown.css）；
 * - 已展示的更早段落保持单一 text 节点，不再逐字拆 span，
 *   大幅减少流式期间每次增量的 DOM 与 React diff 成本（滚动卡顿的主因之一）；
 * - pre（代码块）完全不包装：rehype-highlight 随内容增长会回溯重新分词，
 *   旧字符的 span 会因结构变化被重挂载，若带渐显动画就会反复重放（pre 闪烁）；
 *   不加动画 class 后重挂载渲染相同字符，视觉上不可见；
 * - 生成结束后组件停用本插件，恢复普通 Markdown 渲染，无额外节点。
 */
export function rehypeStreamFade(): (tree: Root) => void {
  return (tree) => {
    const tail = findTailText(tree);
    if (!tail) return;

    const { parent, index, node } = tail;
    const chars = Array.from(node.value);
    // 配置阈值，按需调
    const MAX_FADE_TAIL = 40;
    // 全是空白直接跳过
    const isAllWhitespace = chars.every(c => /\s/.test(c));
    if (chars.length === 0 || chars.length > MAX_FADE_TAIL || isAllWhitespace) {
      return;
    }

    const children = parent.children as Array<RootContent | ElementContent>;
    children.splice(index, 1, ...chars.map(fadeChar));
  };
}

interface TailText {
  parent: Root | Element;
  index: number;
  node: Text;
}

/**
 * 找文档序最后一个 text 节点；若它位于 pre 内（正在流式输出代码块）则返回 null。
 * pre 之前的旧文本不是「正在到达的尾部」，同样不包装。
 */
function findTailText(tree: Root): TailText | null {
  let found: TailText | null = null;
  let foundInPre = false;

  function walk(node: Root | Element, inPre: boolean): void {
    const children = node.children as Array<RootContent | ElementContent>;
    for (let i = 0; i < children.length; i += 1) {
      const child = children[i];
      if (child.type === 'text') {
        found = { parent: node, index: i, node: child };
        foundInPre = inPre;
      } else if (child.type === 'element') {
        walk(child, inPre || child.tagName === 'pre');
      }
    }
  }

  walk(tree, false);
  if (!found || foundInPre) return null;
  return found;
}

function fadeChar(char: string): Element {
  return {
    type: 'element',
    tagName: 'span',
    properties: { className: ['stream-fade'] },
    children: [{ type: 'text', value: char }],
  };
}
