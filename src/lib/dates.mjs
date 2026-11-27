/**
 * 日期工具：全部使用「YYYY-MM-DD」字符串 + UTC 计算，避开时区歧义。
 * 页面上的「今天」统一按 Asia/Shanghai 计算。
 */

const TZ = 'Asia/Shanghai';
const DAY_MS = 86400000;

/** 返回北京时间下的今天，格式 YYYY-MM-DD */
export function todayInShanghai(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** 'YYYY-MM-DD' -> UTC 零点 Date（只用于加减天数/比较） */
export function parseISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISO(date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

/** to - from，单位天 */
export function diffDays(fromISO, toISOStr) {
  return Math.round((parseISO(toISOStr) - parseISO(fromISO)) / DAY_MS);
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

export function formatMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${y}年${m}月`;
}

/** 日期范围，跨月/跨年自动省略重复部分 */
export function formatDateRange(start, end) {
  const e = end || start;
  if (e === start) return formatDate(start);
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = e.split('-').map(Number);
  if (sy === ey && sm === em) return `${sy}年${sm}月${sd}日—${ed}日`;
  if (sy === ey) return `${sy}年${sm}月${sd}日—${em}月${ed}日`;
  return `${formatDate(start)}—${formatDate(e)}`;
}

/** 月份范围（YYYY-MM） */
export function formatMonthRange(from, to) {
  const t = to || from;
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = t.split('-').map(Number);
  if (fy === ty && fm === tm) return `${fy}年${fm}月`;
  if (fy === ty) return `${fy}年${fm}—${tm}月`;
  return `${fy}年${fm}月—${ty}年${tm}月`;
}

/** 倒计时文案（都是北京时间的日期） */
export function countdownText(today, target) {
  const days = diffDays(today, target);
  if (days === 0) return '就是今天';
  if (days === 1) return '明天';
  if (days > 1) return `还有 ${days} 天`;
  if (days === -1) return '昨天';
  return `${Math.abs(days)} 天前`;
}

/**
 * 生成 Google 日历「添加事件」链接（全天事件）。
 * 结束日期按 Google 的约定是「不含」的，所以传 end + 1 天。
 */
export function googleCalendarUrl({ title, start, end, details = '', url = '' }) {
  const endExclusive = addDays(end || start, 1);
  const dates = `${start.replaceAll('-', '')}/${endExclusive.replaceAll('-', '')}`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates,
    details: details || '信息以官方通知为准。',
  });
  if (url) params.set('sprop', `website:${url}`);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** 把构建日期格式化成 2026-11-27 */
export function formatBuildDate(date = new Date()) {
  return todayInShanghai(date);
}
