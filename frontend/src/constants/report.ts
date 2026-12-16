/** 举报分类：主应用用完整列表，分享页（外部访客）用精简列表 */

export const REPORT_TARGET = {
  MESSAGE: 'MESSAGE',
  CONVERSATION: 'CONVERSATION',
} as const;

export type ReportTargetType = (typeof REPORT_TARGET)[keyof typeof REPORT_TARGET];

/** 主应用：AI 回答 / 消息 / 整段对话的反馈与举报 */
export const REPORT_CATEGORIES = [
  '有害/不安全',
  '色情低俗',
  '谩骂攻击',
  '违法犯罪',
  '隐私相关',
  '信息虚假',
  '侵犯我的著作权、名誉权等',
  '其他',
] as const;

/** 分享页：访客举报精简分类 */
export const SHARE_REPORT_CATEGORIES = [
  '有害/不安全',
  '色情低俗',
  '谩骂攻击',
  '违法犯罪',
  '其他',
] as const;
