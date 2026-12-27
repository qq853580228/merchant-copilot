/**
 * 全局 CSS 命名约束：
 * 1. 类名统一 kebab-case；
 * 2. 必须使用下方白名单中已登记的模块前缀，如 chat-message、analytics-panel；
 * 3. 不使用裸类名（panel、topbar、welcome 等），避免跨页面样式污染；
 * 4. 新增模块时，把模块前缀补充到白名单里。
 */
export default {
  rules: {
    'selector-class-pattern': [
      '^(app|chat|conversation|composer|sidebar|welcome|suggestion|message|messages|context|specialist|markdown|ui|analytics|login|attachment|user|assistant|footnote|new-chat|generating|keyboard|hint|character|virtual|reasoning|regenerate|thinking|stream|model|status|stopped|time|kpi|chart|rank|num|has|is|share|ant|hljs|bubble|rag|feedback|tool|report|notice)-[a-z0-9-]+$|^anticon$',
      {
        message: '类名必须使用已登记的模块前缀，如 chat-message、analytics-panel；新增模块请先登记前缀',
      },
    ],
  },
};
