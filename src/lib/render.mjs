/**
 * 把时间视图模型渲染成 HTML 字符串。
 * 这里既被 Astro 构建时调用（生成首屏 HTML），也被浏览器脚本调用（按访问者的“今天”重绘），
 * 两边用同一份逻辑，避免“构建时状态”和“实际状态”不一致。
 */
import {
  countdownText,
  formatDate,
  formatDateRange,
  formatMonthRange,
  googleCalendarUrl,
} from './dates.mjs';
import {
  CATEGORY_LABELS,
  LEVEL_LABELS,
  STATUS_LABELS,
  matchesFilter,
} from './temporal.mjs';

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function seriesHref(model, id) {
  return `${model.base}series/${encodeURIComponent(id)}/`;
}

function levelChip(series) {
  return `<span class="chip">${escapeHtml(LEVEL_LABELS[series.level] || series.level)}</span>`;
}

function categoryChip(series) {
  return `<span class="chip">${escapeHtml(CATEGORY_LABELS[series.category] || series.category)}</span>`;
}

/** 这一届的日期文案（事实部分） */
export function editionDateText(edition) {
  const t = edition.temporal;
  if (!t) return '日期待定';
  if (t.precision === 'day') {
    const text = formatDateRange(t.start, t.end);
    return `官方：${text}${t.note ? ` · ${t.note}` : ''}`;
  }
  if (t.precision === 'month') {
    return `官方：${formatMonthRange(t.from, t.to || t.from)}${t.note ? ` · ${t.note}` : ''}`;
  }
  if (t.precision === 'year') {
    return `官方：${t.year} 年${t.note ? ` · ${t.note}` : ''}`;
  }
  return '日期待定';
}

export function signupText(edition, today) {
  const s = edition.signup;
  if (!s) return '';
  if (s.end && s.end < today) return `报名已于 ${formatDate(s.end)} 截止`;
  if (s.start && s.start > today) return `报名 ${formatDate(s.start)} 开始`;
  if (s.end) return `报名截止 ${formatDate(s.end)}`;
  if (s.start) return `报名从 ${formatDate(s.start)} 开始`;
  return '';
}

function actionText(item, today) {
  const { action } = item;
  if (!action) return '';
  switch (action.kind) {
    case 'signup-deadline':
      return `报名截止 ${formatDate(action.date)} · ${countdownText(today, action.date)}`;
    case 'signup-open':
      return `报名 ${formatDate(action.date)} 开始 · ${countdownText(today, action.date)}`;
    case 'signup-ongoing':
      return `报名进行中${action.date ? `，${formatDate(action.date)} 截止` : ''}`;
    case 'start':
      return `${action.label || '比赛开始'} ${formatDate(action.date)} · ${countdownText(today, action.date)}`;
    case 'milestone':
      return `${action.label} ${formatDate(action.date)} · ${countdownText(today, action.date)}`;
    case 'ongoing':
      return `进行中 · ${formatDate(action.date)} 结束`;
    default:
      return '';
  }
}

function calendarLink(series, edition, today) {
  if (edition.temporal.precision !== 'day') return '';
  const win = edition.window;
  if (!win || win.end < today) return '';
  const title = `${series.name}${edition.label ? `（${edition.label}）` : ''}`;
  const url = googleCalendarUrl({
    title,
    start: win.start,
    end: win.end,
    details: edition.summary || series.summary || '',
    url: series.officialUrl || '',
  });
  return `<a class="link-muted" href="${escapeHtml(url)}" target="_blank" rel="noopener">加入日历</a>`;
}

function renderEditionCard(item, model) {
  const { series, edition, phase, action } = item;
  const today = model.today;
  const status = STATUS_LABELS[phase] || phase;
  const statusClass = ['upcoming', 'ongoing', 'past', 'cancelled', 'postponed'].includes(phase)
    ? phase
    : 'past';
  const dateText = editionDateText(edition);
  const summary = edition.summary || series.summary || '';
  const signup = signupText(edition, today);
  const actionLine = actionText(item, today);
  const calendar = calendarLink(series, edition, today);
  const year = edition.label || `${edition.year} 年`;

  return `
<article class="card card-${statusClass}" data-series="${escapeHtml(series.id)}">
  <div class="card-flags">
    <span class="badge badge-${statusClass}">${escapeHtml(status)}</span>
    ${levelChip(series)}
    ${categoryChip(series)}
  </div>
  <h3 class="card-title">
    <a href="${seriesHref(model, series.id)}">${escapeHtml(series.name)}</a>
    <span class="card-year">${escapeHtml(year)}</span>
  </h3>
  <p class="card-date">${escapeHtml(dateText)}</p>
  ${actionLine ? `<p class="card-action"><span class="dot"></span>${escapeHtml(actionLine)}</p>` : ''}
  ${signup && !actionLine.includes('报名') ? `<p class="card-signup">${escapeHtml(signup)}</p>` : ''}
  ${summary ? `<p class="card-summary">${escapeHtml(summary)}</p>` : ''}
  <div class="card-foot">
    <a class="link-muted" href="${seriesHref(model, series.id)}">历届与来源 →</a>
    ${calendar}
  </div>
</article>`.trim();
}

function renderProjectionCard(item, model) {
  const { series, projection } = item;
  const today = model.today;
  const estimated = projection.kind === 'estimated';
  let dateText;
  if (estimated) {
    dateText = projection.from
      ? `预计 ${formatMonthRange(projection.from, projection.to || projection.from)}`
      : `预计 ${projection.year} 年`;
    if (projection.missed > 0) {
      dateText += `（${projection.year - projection.interval} 届信息待补充）`;
    }
  } else if (projection.kind === 'stale') {
    dateText = `最近记录 ${projection.lastYear} 年`;
  } else {
    dateText = '日期未定';
  }

  const status = estimated ? '预计' : projection.kind === 'stale' ? '待更新' : '待补充';

  return `
<article class="card card-estimated" data-series="${escapeHtml(series.id)}">
  <div class="card-flags">
    <span class="badge badge-estimated">${status}</span>
    ${levelChip(series)}
    ${categoryChip(series)}
  </div>
  <h3 class="card-title">
    <a href="${seriesHref(model, series.id)}">${escapeHtml(series.name)}</a>
  </h3>
  <p class="card-date">${escapeHtml(dateText)}</p>
  <p class="card-basis">${escapeHtml(projection.basis || '')}${estimated ? ' · 非官方' : ''}</p>
  <div class="card-foot">
    <a class="link-muted" href="${seriesHref(model, series.id)}">历史记录 →</a>
    <span class="link-muted">推算于 ${escapeHtml(projection.computedAt || today)}</span>
  </div>
</article>`.trim();
}

function section(title, hint, inner, extraClass = '') {
  return `
<section class="block ${extraClass}">
  <div class="block-head">
    <h2>${escapeHtml(title)}</h2>
    ${hint ? `<span class="block-hint">${escapeHtml(hint)}</span>` : ''}
  </div>
  ${inner}
</section>`.trim();
}

function cards(items, render, model) {
  if (!items.length) return '';
  return `<div class="cards">${items.map((item) => render(item, model)).join('\n')}</div>`;
}

function computeStats(editions, today) {
  const signupOpen = editions.filter((i) => {
    const s = i.edition.signup;
    return s && s.end && s.end >= today && (!s.start || s.start <= today);
  }).length;
  const closingSoon = editions.filter((i) => {
    const s = i.edition.signup;
    if (!s || !s.end) return false;
    const days = (new Date(`${s.end}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000;
    return s.end >= today && days <= 7;
  }).length;
  const ongoing = editions.filter((i) => i.phase === 'ongoing').length;
  const near = editions.filter((i) => {
    if (i.phase !== 'upcoming') return false;
    const start = i.edition.window.start;
    const days = (new Date(`${start}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000;
    return days <= 30;
  }).length;
  return { signupOpen, closingSoon, ongoing, near };
}

/**
 * 首页内容。state = { category, level, q }
 */
export function renderHome(model, state = {}) {
  const today = model.today;
  const all = model.items.filter((item) => matchesFilter(item, state));
  const editions = all.filter((i) => i.type === 'edition');
  const projections = all.filter((i) => i.type === 'projection');

  const stats = computeStats(editions, today);

  const now = editions
    .filter((i) => {
      if (i.phase === 'ongoing') return true;
      if (i.phase !== 'upcoming' || !i.action) return false;
      return i.action.days >= 0 && i.action.days <= 30;
    })
    .sort((a, b) => {
      const da = a.action?.date || a.edition.window?.start || '';
      const db = b.action?.date || b.edition.window?.start || '';
      return da.localeCompare(db);
    });

  const nowIds = new Set(now.map((i) => `${i.edition.seriesId}-${i.edition.year}`));

  const upcoming = editions
    .filter(
      (i) =>
        i.phase === 'upcoming' &&
        !nowIds.has(`${i.edition.seriesId}-${i.edition.year}`),
    )
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const estimated = projections
    .filter((i) => i.projection.kind === 'estimated')
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const pending = projections
    .filter((i) => i.projection.kind !== 'estimated')
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const past = editions
    .filter((i) => ['past', 'cancelled', 'postponed'].includes(i.phase))
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  const isEmpty =
    !now.length && !upcoming.length && !estimated.length && !pending.length && !past.length;

  const statsHtml = `
<section class="stats" aria-label="概览">
  <div class="stat"><strong>${stats.signupOpen}</strong><span>正在报名</span></div>
  <div class="stat${stats.closingSoon ? ' stat-hot' : ''}"><strong>${stats.closingSoon}</strong><span>7 天内截止</span></div>
  <div class="stat"><strong>${stats.ongoing}</strong><span>进行中</span></div>
  <div class="stat"><strong>${stats.near}</strong><span>30 天内开始</span></div>
</section>`.trim();

  if (isEmpty) {
    const hasData = model.series.length > 0 && model.items.length > 0;
    return `${statsHtml}
<div class="empty-state">
  <p class="empty-title">${hasData ? '没有匹配的竞赛' : '还没有收录竞赛'}</p>
  <p class="empty">${
    hasData
      ? '换个关键词或筛选条件试试；也可以把你知道的竞赛信息提交上来。'
      : '数据还在收集中。先提交一个竞赛系列和它的一届记录，页面就会自动出现。'
  }</p>
  <p><a class="btn btn-primary" href="${model.base}submit/">提交一条竞赛信息</a></p>
</div>`;
  }

  const nowHtml = now.length
    ? section('现在可以关注', '未来 30 天内的报名与开赛', cards(now, renderEditionCard, model), 'block-now')
    : '';

  const upcomingHtml = upcoming.length
    ? section('接下来', '已公布的官方时间', cards(upcoming, renderEditionCard, model), 'block-upcoming')
    : '';

  const emptyFutureNotice =
    !now.length && !upcoming.length
      ? '<p class="empty notice">近期没有已公布的官方安排。下面是按往届规律推算的预计档期（非官方），可用于提前准备。</p>'
      : '';

  const estimatedHtml = estimated.length
    ? section(
        '预计档期',
        '按往届规律推算，非官方，仅供提前准备',
        cards(estimated, renderProjectionCard, model),
        'block-estimated',
      )
    : pending.length
      ? ''
      : section(
          '预计档期',
          '按往届规律推算，非官方，仅供提前准备',
          '<p class="empty">暂无可推算的下一届信息。</p>',
          'block-estimated',
        );

  const pendingHtml = pending.length
    ? section('日期未定', '有历史记录，但下一届时间还无法推算', cards(pending, renderProjectionCard, model), 'block-pending')
    : '';

  const pastHtml = past.length
    ? `<details class="past">
  <summary>往期记录（${past.length}）</summary>
  <div class="past-body">${cards(past, renderEditionCard, model)}</div>
</details>`
    : '';

  return [statsHtml, emptyFutureNotice, nowHtml, upcomingHtml, estimatedHtml, pendingHtml, pastHtml]
    .filter(Boolean)
    .join('\n');
}

/** 详情页：下一届（官方或预计）卡片 */
export function renderNextCard(seriesView, model) {
  const today = model.today;
  const future = seriesView.editions
    .filter((e) => e.window && e.window.end >= today && e.status !== 'cancelled')
    .sort((a, b) => a.window.start.localeCompare(b.window.start));
  if (future.length) {
    const edition = future[0];
    return renderEditionCard(
      {
        type: 'edition',
        series: seriesView,
        edition,
        phase: edition.phase,
        action: edition.action,
        sortKey: edition.window.start,
      },
      model,
    );
  }
  if (seriesView.projection) {
    return renderProjectionCard(
      {
        type: 'projection',
        series: seriesView,
        projection: seriesView.projection,
      },
      model,
    );
  }
  return '<p class="empty">暂无下一届信息。</p>';
}

/** 详情页：历届记录表格 */
export function renderEditionTable(seriesView, model) {
  if (!seriesView.editions.length) {
    return '<p class="empty">还没有通过核实的届次记录。欢迎提交第一条。</p>';
  }
  const rows = seriesView.editions
    .map((edition) => {
      const date = editionDateText(edition).replace(/^官方：/, '');
      const signup = edition.signup
        ? [edition.signup.start ? formatDate(edition.signup.start) : '', edition.signup.end ? formatDate(edition.signup.end) : '']
            .filter(Boolean)
            .join(' — ')
        : '';
      const links = (edition.links || [])
        .map(
          (l) =>
            `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.label)}</a>`,
        )
        .join(' · ');
      const sources = (edition.sources || [])
        .map(
          (s) =>
            `<a class="source" href="${escapeHtml(s.url)}" target="_blank" rel="noopener" title="核对于 ${escapeHtml(s.checkedAt)}">${escapeHtml(s.title || '来源')}</a>`,
        )
        .join(' · ');
      const milestones = (edition.milestones || []).length
        ? edition.milestones
            .map(
              (m) =>
                `<span class="milestone">${escapeHtml(m.label)}<span class="muted"> ${escapeHtml(formatDate(m.date))}</span></span>`,
            )
            .join('<br>')
        : '<span class="muted">—</span>';
      return `<tr>
  <td><strong>${edition.year}</strong><br><span class="muted">${escapeHtml(edition.label || '')}</span></td>
  <td>${escapeHtml(date)}</td>
  <td>${signup ? escapeHtml(signup) : '<span class="muted">—</span>'}</td>
  <td>${milestones}</td>
  <td>${links || '<span class="muted">—</span>'}</td>
  <td>${sources}</td>
</tr>`;
    })
    .join('\n');

  return `<div class="table-wrap">
<table class="edition-table">
  <thead>
    <tr><th>届次</th><th>时间</th><th>报名</th><th>关键时间</th><th>链接</th><th>来源</th></tr>
  </thead>
  <tbody>
${rows}
  </tbody>
</table>
</div>`;
}
