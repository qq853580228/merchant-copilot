import dayjs from 'dayjs';
import { DATE_TIME_FORMAT, YEAR_MONTH_DAY } from '@/constants/util';

/** 本地日期 YYYY-MM-DD，offsetDays 为相对今天的天数（负数向前，0 为今天） */
export function offsetDate(offsetDays: number): string {
  return dayjs().add(offsetDays, 'day').format(YEAR_MONTH_DAY);
}

/** 消息时间：今天/昨天 → 今天 14:30；今年 → 12月25日 14:30；跨年 → 2024年12月25日 14:30 */
export function formatMessageTime(value: string | number | Date): string {
  const time = dayjs(value);
  if (!time.isValid()) return '';

  const now = dayjs();
  const dayOffset = now.startOf('day').diff(time.startOf('day'), 'day');
  if (dayOffset === 0) return `今天 ${time.format('HH:mm')}`;
  if (dayOffset === 1) return `昨天 ${time.format('HH:mm')}`;
  if (time.year() === now.year()) return time.format('M月D日 HH:mm');
  return time.format('YYYY年M月D日 HH:mm');
}

export function dateTimeFormat(value: string | number | Date = DATE_TIME_FORMAT): string {
  return dayjs(value).format(DATE_TIME_FORMAT);
}