/**
 * 生成 iCalendar（.ics）订阅文件。
 * 只包含「事实」：具体日期的比赛、报名截止、里程碑；推算出来的预计时间不进日历。
 */
import { addDays } from './dates.mjs';

const TZ = 'Asia/Shanghai';

function escapeText(value) {
  return String(value ?? '')
    .replaceAll('\\', '\\\\')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toICALDate(iso) {
  return iso.replaceAll('-', '');
}

/** 按 RFC 5545 折行（每行不超过 73 字节） */
function foldLine(line) {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 73) return line;
  const out = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const len = encoder.encode(ch).length;
    if (bytes + len > 73) {
      out.push(current);
      current = ` ${ch}`;
      bytes = 1 + len;
    } else {
      current += ch;
      bytes += len;
    }
  }
  out.push(current);
  return out.join('\r\n');
}

function event({ uid, start, end, summary, description, url, status }) {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${escapeText(uid)}`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART;VALUE=DATE:${toICALDate(start)}`,
    `DTEND;VALUE=DATE:${toICALDate(addDays(end, 1))}`,
    `SUMMARY:${escapeText(summary)}`,
  ];
  if (description) lines.push(`DESCRIPTION:${escapeText(description)}`);
  if (url) lines.push(`URL:${url}`);
  lines.push(`STATUS:${status || 'CONFIRMED'}`);
  lines.push('END:VEVENT');
  return lines.map(foldLine).join('\r\n');
}

/**
 * 生成 iCalendar。
 * @param {{series: any[], editions: any[]}} bundle
 * @param {string} today YYYY-MM-DD
 * @param {{seriesId?: string|null}} options 传 seriesId 时只生成该系列的日历
 */
export function buildCalendar(bundle, today, { seriesId = null } = {}) {
  const seriesById = new Map(bundle.series.map((s) => [s.id, s]));
  const targetSeries = seriesId ? seriesById.get(seriesId) : null;
  const blocks = [];

  for (const edition of bundle.editions) {
    if (seriesId && edition.seriesId !== seriesId) continue;
    const series = seriesById.get(edition.seriesId);
    if (!series || !edition.temporal) continue;
    const t = edition.temporal;
    if (t.precision !== 'day') continue;

    const status = edition.status === 'cancelled' ? 'CANCELLED' : edition.status === 'postponed' ? 'TENTATIVE' : 'CONFIRMED';
    const title = `${series.name}${edition.label ? `（${edition.label}）` : ''}`;
    const details = [
      edition.summary || series.summary || '',
      series.organizer ? `主办：${series.organizer}` : '',
      '信息以官方通知为准。',
    ]
      .filter(Boolean)
      .join('\n');

    blocks.push(
      event({
        uid: `${series.id}-${edition.year}@scu-competitions`,
        start: t.start,
        end: t.end || t.start,
        summary: status === 'CANCELLED' ? `[已取消] ${title}` : title,
        description: details,
        url: series.officialUrl,
        status,
      }),
    );

    if (edition.signup?.end) {
      blocks.push(
        event({
          uid: `${series.id}-${edition.year}-signup@scu-competitions`,
          start: edition.signup.end,
          end: edition.signup.end,
          summary: `报名截止：${title}`,
          description: edition.signup.note || '报名截止日期，以官方通知为准。',
          url: series.officialUrl,
        }),
      );
    }

    for (const [index, milestone] of (edition.milestones || []).entries()) {
      blocks.push(
        event({
          uid: `${series.id}-${edition.year}-m${index}@scu-competitions`,
          start: milestone.date,
          end: milestone.date,
          summary: `${title} · ${milestone.label}`,
          description: details,
          url: series.officialUrl,
        }),
      );
    }
  }

  const header = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SCU Competitions//Competition Calendar//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${targetSeries ? `${targetSeries.name} 赛程` : '川大竞赛信息站'}`,
    `X-WR-TIMEZONE:${TZ}`,
    'X-WR-CALDESC:非官方整理，以官方通知为准。',
  ];

  return `${[...header, ...blocks, 'END:VCALENDAR'].join('\r\n')}\r\n`;
}
