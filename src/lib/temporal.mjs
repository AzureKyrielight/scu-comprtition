/**
 * 时间视图模型：把「事实（series + editions）」变成「今天该显示成什么样」。
 * 这个模块是纯函数、同构的：构建时在 Node 跑，浏览器里也会跑同一份逻辑。
 * 原则：JSON 里只有官方事实；预计时间在这里算，不写回数据。
 */
import {
  addDays,
  daysInMonth,
  diffDays,
  pad2,
  parseISO,
} from './dates.mjs';

export const CATEGORY_LABELS = {
  cs: '计算机',
  electronic: '电子信息',
  interdisciplinary: '交叉学科',
};

export const LEVEL_LABELS = {
  school: '校级',
  provincial: '省级',
  national: '国家级',
  international: '国际级',
};

export const MILESTONE_TYPE_LABELS = {
  signup: '报名',
  material: '材料提交',
  prelim: '初赛',
  final: '决赛',
  result: '结果公示',
  other: '节点',
};

export const STATUS_LABELS = {
  upcoming: '即将开始',
  ongoing: '进行中',
  past: '已结束',
  cancelled: '已取消',
  postponed: '已延期',
  estimated: '预计',
  stale: '待更新',
  unknown: '待补充',
};

/**
 * 这一届的时间窗口（YYYY-MM-DD）。
 * day 精度：start ~ end（end 省略 = 单日）
 * month 精度：from 月 1 日 ~ to 月最后一天
 * year 精度：1 月 1 日 ~ 12 月 31 日
 */
export function editionWindow(edition) {
  const t = edition.temporal;
  if (!t) return null;
  if (t.precision === 'day') {
    return { start: t.start, end: t.end || t.start };
  }
  if (t.precision === 'month') {
    const from = t.from;
    const to = t.to || t.from;
    const [y, m] = to.split('-').map(Number);
    return {
      start: `${from}-01`,
      end: `${to}-${pad2(daysInMonth(y, m))}`,
    };
  }
  if (t.precision === 'year') {
    return { start: `${t.year}-01-01`, end: `${t.year}-12-31` };
  }
  return null;
}

/** 月份跨度：返回 [起始月, 结束月]；year 精度返回 null */
export function editionMonthSpan(edition) {
  const t = edition.temporal;
  if (!t) return null;
  if (t.precision === 'day') {
    const m = Number(t.start.slice(5, 7));
    const e = Number((t.end || t.start).slice(5, 7));
    return [Math.min(m, e), Math.max(m, e)];
  }
  if (t.precision === 'month') {
    const from = Number(t.from.slice(5, 7));
    const to = Number((t.to || t.from).slice(5, 7));
    return [Math.min(from, to), Math.max(from, to)];
  }
  return null;
}

/** 这一届当前处于什么阶段（今天的角度） */
export function editionPhase(edition, today) {
  if (edition.status === 'cancelled') return 'cancelled';
  if (edition.status === 'postponed') return 'postponed';
  const win = editionWindow(edition);
  if (!win) return 'unknown';
  if (today < win.start) return 'upcoming';
  if (today > win.end) return 'past';
  return 'ongoing';
}

/**
 * 最近一个「需要行动」的时间点。
 * 优先级：报名截止 > 报名开放 > 比赛开始 > 进行中。
 */
export function nextAction(edition, today) {
  if (edition.status === 'cancelled' || edition.status === 'postponed') return null;
  const win = editionWindow(edition);
  if (!win) return null;
  const signup = edition.signup || {};

  // 把所有“未来还会发生的时间点”放在一起，取最近的一个。
  // 这样报名截止、材料提交、初赛/决赛、比赛开始会按时间自然排序。
  const candidates = [];
  if (signup.end && signup.end >= today) {
    candidates.push({
      kind: 'signup-deadline',
      date: signup.end,
      days: diffDays(today, signup.end),
      label: '报名截止',
    });
  }
  if (signup.start && signup.start > today) {
    candidates.push({
      kind: 'signup-open',
      date: signup.start,
      days: diffDays(today, signup.start),
      label: '报名开始',
    });
  }
  for (const milestone of edition.milestones || []) {
    if (milestone.date && milestone.date >= today) {
      candidates.push({
        kind: 'milestone',
        date: milestone.date,
        days: diffDays(today, milestone.date),
        label: milestone.label,
        type: milestone.type || 'other',
      });
    }
  }
  if (win.start > today) {
    candidates.push({
      kind: 'start',
      date: win.start,
      days: diffDays(today, win.start),
      label: '比赛开始',
    });
  }
  if (candidates.length) {
    candidates.sort((a, b) => a.date.localeCompare(b.date));
    return candidates[0];
  }
  if (today >= win.start && today <= win.end) {
    return { kind: 'ongoing', date: win.end, days: diffDays(today, win.end), label: '比赛结束' };
  }
  return null;
}

/**
 * 这一届所有“未来还会发生”的时间点（报名、节点、比赛开始），按日期升序。
 * 详情页和日历用。
 */
export function upcomingDeadlines(edition, today) {
  if (edition.status === 'cancelled' || edition.status === 'postponed') return [];
  const win = editionWindow(edition);
  if (!win) return [];
  const list = [];
  const signup = edition.signup || {};
  if (signup.end) list.push({ kind: 'signup-deadline', label: '报名截止', date: signup.end, type: 'signup' });
  if (signup.start) list.push({ kind: 'signup-open', label: '报名开始', date: signup.start, type: 'signup' });
  for (const milestone of edition.milestones || []) {
    list.push({
      kind: 'milestone',
      label: milestone.label,
      date: milestone.date,
      type: milestone.type || 'other',
      note: milestone.note,
    });
  }
  list.push({ kind: 'start', label: '比赛开始', date: win.start, type: 'other' });
  list.push({ kind: 'end', label: '比赛结束', date: win.end, type: 'other' });
  return list
    .filter((item) => item.date && item.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** 取最近 n 届的月份跨度，做并集 */
function recentMonthSpan(editions, n = 3) {
  const spans = editions
    .slice()
    .sort((a, b) => b.year - a.year)
    .slice(0, n)
    .map(editionMonthSpan)
    .filter(Boolean);
  if (!spans.length) return null;
  const from = Math.min(...spans.map((s) => s[0]));
  const to = Math.max(...spans.map((s) => s[1]));
  return { from, to };
}

function medianGap(years) {
  const gaps = [];
  for (let i = 1; i < years.length; i += 1) {
    const gap = years[i] - years[i - 1];
    if (gap > 0) gaps.push(gap);
  }
  if (!gaps.length) return null;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

function hintInterval(series) {
  switch (series.cadenceHint) {
    case 'annual':
      return 1;
    case 'odd-year':
    case 'even-year':
    case 'biennial':
      return 2;
    default:
      return null;
  }
}

/**
 * 推算下一届（只到月，不造具体日期）。
 * 返回 null 表示「已有未来官方届次，不需要推算」。
 * 返回 { kind: 'unknown' } 表示「没有历史，无法推算」。
 */
export function projectNextEdition(series, editions, today) {
  const known = editions.filter(
    (e) => e.status !== 'cancelled' && editionWindow(e),
  );

  if (!known.length) {
    return { kind: 'unknown', basis: '暂无通过核实的往届记录' };
  }

  const hasFutureOfficial = known.some((e) => editionWindow(e).end >= today);
  if (hasFutureOfficial) return null;

  const years = [...new Set(known.map((e) => e.year))].sort((a, b) => a - b);
  const lastYear = years[years.length - 1];
  const interval = hintInterval(series) || medianGap(years) || 1;
  const span = recentMonthSpan(known);

  const windowEndFor = (year) => {
    if (span) return `${year}-${pad2(span.to)}-${pad2(daysInMonth(year, span.to))}`;
    return `${year}-12-31`;
  };

  let nextYear = lastYear + interval;
  let missed = 0;
  // 如果推算窗口已经过去，往后滚一个周期；missed 记录「明显缺记录的届数」
  while (windowEndFor(nextYear) < today && missed < 8) {
    nextYear += interval;
    missed += 1;
  }

  // 奇数年/偶数年提示时，校正奇偶
  if (series.cadenceHint === 'odd-year' && nextYear % 2 === 0) nextYear += 1;
  if (series.cadenceHint === 'even-year' && nextYear % 2 !== 0) nextYear += 1;

  if (missed >= 2) {
    return {
      kind: 'stale',
      lastYear,
      missed,
      basis: `最近一条记录是 ${lastYear} 年，时间线可能不完整，暂不做推算`,
    };
  }

  const basisParts = [];
  if (years.length === 1) {
    basisParts.push(`仅 ${lastYear} 一届记录`);
    if (series.cadenceHint) {
      basisParts.push(series.cadenceHint === 'odd-year' ? '按奇数年举办推算' : series.cadenceHint === 'even-year' ? '按偶数年举办推算' : series.cadenceHint === 'biennial' ? '按两年一届推算' : '按每年举办推算');
    } else {
      basisParts.push('暂按每年举办推算');
    }
  } else {
    basisParts.push(`据 ${years.join('、')} 届记录`);
    basisParts.push(interval === 1 ? '每年举办' : `约每 ${interval} 年举办`);
    if (span) basisParts.push(`通常在 ${span.from}—${span.to} 月`);
  }
  if (missed > 0) basisParts.push(`${nextYear - interval} 届信息尚未收录`);

  return {
    kind: 'estimated',
    year: nextYear,
    from: span ? `${nextYear}-${pad2(span.from)}` : null,
    to: span ? `${nextYear}-${pad2(span.to)}` : null,
    interval,
    missed,
    basis: basisParts.join('，'),
    computedAt: today,
  };
}

/** 同一系列是否有未来官方届次 */
export function hasFutureEdition(editions, today) {
  return editions.some((e) => editionWindow(e).end >= today);
}

/** 把 series + editions 组装成页面需要的模型 */
export function buildModel(bundle, today) {
  const seriesList = bundle.series || [];
  const editions = bundle.editions || [];
  const bySeries = new Map();
  for (const edition of editions) {
    if (!bySeries.has(edition.seriesId)) bySeries.set(edition.seriesId, []);
    bySeries.get(edition.seriesId).push(edition);
  }

  const items = [];
  const seriesViews = [];

  for (const series of seriesList) {
    const own = (bySeries.get(series.id) || [])
      .slice()
      .sort((a, b) => b.year - a.year);
    const detailed = own.map((edition) => ({
      ...edition,
      window: editionWindow(edition),
      phase: editionPhase(edition, today),
      action: nextAction(edition, today),
    }));
    const projection = projectNextEdition(series, own, today);

    seriesViews.push({ ...series, editions: detailed, projection });

    for (const edition of detailed) {
      items.push({
        type: 'edition',
        series,
        edition,
        phase: edition.phase,
        action: edition.action,
        sortKey: edition.window ? edition.window.start : `${edition.year}-12-31`,
      });
    }
    if (projection) {
      const sortKey =
        projection.kind === 'unknown'
          ? '9999-12-31'
          : projection.kind === 'stale'
            ? '9999-12-30'
            : projection.from
              ? `${projection.from}-01`
              : `${projection.year}-06-15`;
      items.push({
        type: 'projection',
        series,
        projection,
        sortKey,
      });
    }
  }

  const editionItems = items.filter((i) => i.type === 'edition');
  const stats = {
    signupOpen: editionItems.filter((i) => {
      const s = i.edition.signup;
      if (!s) return false;
      if (s.end) return s.end >= today && (!s.start || s.start <= today);
      return false;
    }).length,
    closingSoon: editionItems.filter((i) => {
      const s = i.edition.signup;
      return s && s.end && s.end >= today && diffDays(today, s.end) <= 7;
    }).length,
    ongoing: editionItems.filter((i) => i.phase === 'ongoing').length,
    upcoming30: editionItems.filter(
      (i) => i.phase === 'upcoming' && i.edition.window && diffDays(today, i.edition.window.start) <= 30,
    ).length,
  };

  return {
    today,
    series: seriesViews,
    items,
    stats,
    generatedAt: bundle.generatedAt || today,
    base: bundle.base || '/',
  };
}

/** 判断某条 item 是否命中筛选条件 */
export function matchesFilter(item, state = {}) {
  const { category = 'all', level = 'all', q = '' } = state;
  const series = item.series;
  if (category !== 'all' && series.category !== category) return false;
  if (level !== 'all' && series.level !== level) return false;
  if (q) {
    const needle = q.trim().toLowerCase();
    const haystack = [
      series.name,
      series.id,
      ...(series.aliases || []),
      ...(series.tags || []),
      series.organizer || '',
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

/** 找到某个系列在模型里的视图 */
export function findSeries(model, id) {
  return model.series.find((s) => s.id === id) || null;
}
