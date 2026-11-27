import test from 'node:test';
import assert from 'node:assert/strict';

import { todayInShanghai, addDays, formatDateRange, googleCalendarUrl } from '../src/lib/dates.mjs';
import {
  buildModel,
  editionPhase,
  editionWindow,
  nextAction,
  projectNextEdition,
} from '../src/lib/temporal.mjs';
import { renderHome } from '../src/lib/render.mjs';
import { buildCalendar } from '../src/lib/ics.mjs';

const TODAY = '2026-11-27';

function day(start, end) {
  return { precision: 'day', start, end };
}

function edition(partial = {}) {
  return {
    seriesId: 'nuedc',
    year: 2025,
    temporal: day('2025-07-30', '2025-08-02'),
    status: 'scheduled',
    sources: [{ url: 'https://example.com', checkedAt: '2026-11-27' }],
    ...partial,
  };
}

test('todayInShanghai 使用北京时间', () => {
  // UTC 2026-11-27 16:30 = 北京 2026-11-28 00:30
  assert.equal(todayInShanghai(new Date('2026-11-27T16:30:00Z')), '2026-11-28');
  assert.equal(todayInShanghai(new Date('2026-11-27T10:00:00Z')), '2026-11-27');
});

test('addDays / formatDateRange', () => {
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(formatDateRange('2027-08-06', '2027-08-09'), '2027年8月6日—9日');
  assert.equal(formatDateRange('2027-07-30', '2027-08-02'), '2027年7月30日—8月2日');
  assert.equal(formatDateRange('2027-12-30', '2028-01-02'), '2027年12月30日—2028年1月2日');
});

test('editionWindow 支持三种精度', () => {
  assert.deepEqual(editionWindow({ temporal: day('2027-08-06', '2027-08-09') }), {
    start: '2027-08-06',
    end: '2027-08-09',
  });
  assert.deepEqual(editionWindow({ temporal: { precision: 'month', from: '2027-04', to: '2027-06' } }), {
    start: '2027-04-01',
    end: '2027-06-30',
  });
  assert.deepEqual(editionWindow({ temporal: { precision: 'year', year: 2027 } }), {
    start: '2027-01-01',
    end: '2027-12-31',
  });
});

test('editionPhase 与 nextAction', () => {
  const e = edition();
  assert.equal(editionPhase(e, '2025-07-30'), 'ongoing');
  assert.equal(editionPhase(e, '2025-01-01'), 'upcoming');
  assert.equal(editionPhase(e, '2026-11-27'), 'past');
  assert.equal(editionPhase({ ...e, status: 'cancelled' }, '2025-07-30'), 'cancelled');

  const withSignup = edition({
    temporal: day('2027-08-06', '2027-08-09'),
    signup: { start: '2026-11-01', end: '2027-06-10' },
  });
  const action = nextAction(withSignup, TODAY);
  assert.equal(action.kind, 'signup-deadline');
  assert.equal(action.date, '2027-06-10');

  const signupOpen = edition({
    temporal: day('2027-08-06', '2027-08-09'),
    signup: { start: '2027-03-01' },
  });
  assert.equal(nextAction(signupOpen, TODAY).kind, 'signup-open');

  const started = edition({ temporal: day('2027-01-10', '2027-01-12') });
  assert.equal(nextAction(started, TODAY).kind, 'start');

  const ongoing = edition({ temporal: day('2026-11-20', '2026-12-10') });
  assert.equal(nextAction(ongoing, TODAY).kind, 'ongoing');
});

test('nextAction：关键时间参与排序，取最近的一个', () => {
  const e = edition({
    temporal: day('2027-08-06', '2027-08-09'),
    signup: { end: '2027-06-10' },
    milestones: [
      { label: '材料提交', type: 'material', date: '2027-05-01' },
      { label: '决赛', type: 'final', date: '2027-08-07' },
    ],
  });
  const action = nextAction(e, TODAY);
  assert.equal(action.kind, 'milestone');
  assert.equal(action.label, '材料提交');
  assert.equal(action.date, '2027-05-01');
});

test('推算：奇数年赛事推到 2027', () => {
  const series = { id: 'nuedc', cadenceHint: 'odd-year' };
  const p = projectNextEdition(series, [edition()], TODAY);
  assert.equal(p.kind, 'estimated');
  assert.equal(p.year, 2027);
  assert.equal(p.from, '2027-07');
  assert.equal(p.to, '2027-08');
  assert.equal(p.missed, 0);
});

test('推算：已有未来官方届次时不再推算', () => {
  const series = { id: 'nuedc', cadenceHint: 'odd-year' };
  const future = edition({ year: 2027, temporal: day('2027-07-28', '2027-08-01') });
  assert.equal(projectNextEdition(series, [edition(), future], TODAY), null);
});

test('推算：年度赛事缺一届时滚到下一届并提示', () => {
  const series = { id: 'annual', cadenceHint: 'annual' };
  const last = edition({ year: 2025, temporal: day('2025-10-01', '2025-10-03') });
  const p = projectNextEdition(series, [last], TODAY);
  assert.equal(p.kind, 'estimated');
  assert.equal(p.year, 2027);
  assert.equal(p.missed, 1);
  assert.match(p.basis, /2026 届信息尚未收录/);
});

test('推算：太久没有记录时标记为待更新', () => {
  const series = { id: 'old', cadenceHint: 'annual' };
  const editions = [
    edition({ year: 2018, temporal: day('2018-10-01', '2018-10-02') }),
    edition({ year: 2019, temporal: day('2019-10-01', '2019-10-02') }),
  ];
  const p = projectNextEdition(series, editions, TODAY);
  assert.equal(p.kind, 'stale');
  assert.match(p.basis, /2019/);
});

test('推算：没有历史时返回 unknown', () => {
  assert.equal(projectNextEdition({ id: 'x' }, [], TODAY).kind, 'unknown');
});

test('buildModel：没有任何届次的系列也会显示为待补充', () => {
  const bundle = {
    base: '/repo/',
    series: [{ id: 'new', name: '新收录竞赛', category: 'cs', level: 'school' }],
    editions: [],
  };
  const model = buildModel(bundle, TODAY);
  assert.ok(model.items.some((i) => i.type === 'projection' && i.projection.kind === 'unknown'));
  assert.match(renderHome(model), /待补充/);
});

test('buildModel：统计与筛选', () => {
  const bundle = {
    base: '/repo/',
    series: [
      { id: 'nuedc', name: '全国大学生电子设计竞赛', aliases: ['电赛'], category: 'electronic', level: 'national', cadenceHint: 'odd-year' },
      { id: 'cumcm', name: '全国大学生数学建模竞赛', category: 'interdisciplinary', level: 'national', cadenceHint: 'annual' },
    ],
    editions: [
      edition({
        seriesId: 'cumcm',
        year: 2027,
        temporal: day('2027-09-09', '2027-09-12'),
        signup: { start: '2027-05-01', end: '2027-06-01' },
      }),
      edition(),
    ],
  };
  const model = buildModel(bundle, TODAY);
  assert.equal(model.series.length, 2);
  assert.ok(model.items.some((i) => i.type === 'edition' && i.series.id === 'cumcm'));
  assert.ok(model.items.some((i) => i.type === 'projection' && i.series.id === 'nuedc'));
  // cumcm 的报名还没开始（2027-05），所以不计入“正在报名”
  assert.equal(model.stats.signupOpen, 0);

  const html = renderHome(model, { q: '电赛' });
  assert.match(html, /全国大学生电子设计竞赛/);
  assert.ok(!html.includes('全国大学生数学建模竞赛'));
});

test('单系列日历只包含该系列的事件，且日历名正确', () => {
  const bundle = {
    series: [
      { id: 'a', name: '竞赛 A', category: 'cs', level: 'school' },
      { id: 'b', name: '竞赛 B', category: 'cs', level: 'school' },
    ],
    editions: [
      edition({ seriesId: 'a', year: 2027, temporal: day('2027-06-01', '2027-06-02') }),
      edition({ seriesId: 'b', year: 2027, temporal: day('2027-07-01', '2027-07-02') }),
    ],
  };
  const ics = buildCalendar(bundle, TODAY, { seriesId: 'a' });
  assert.match(ics, /UID:a-2027@scu-competitions/);
  assert.ok(!ics.includes('UID:b-2027@scu-competitions'));
  assert.match(ics, /X-WR-CALNAME:竞赛 A 赛程/);
});

test('空数据时展示引导文案', () => {
  const html = renderHome(buildModel({ base: '/repo/', series: [], editions: [] }, TODAY));
  assert.match(html, /还没有收录竞赛/);
  assert.match(html, /提交一条竞赛信息/);
});

test('renderHome 会转义 HTML', () => {
  const bundle = {
    base: '/repo/',
    series: [
      { id: 'x', name: '<script>alert(1)</script>', category: 'cs', level: 'school' },
    ],
    editions: [edition({ seriesId: 'x', year: 2027, temporal: day('2027-01-01', '2027-01-02') })],
  };
  const html = renderHome(buildModel(bundle, TODAY));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.match(html, /&lt;script&gt;/);
});

test('googleCalendarUrl 使用不含结束日的 end', () => {
  const url = googleCalendarUrl({
    title: '测试',
    start: '2027-08-06',
    end: '2027-08-09',
  });
  assert.match(url, /dates=20270806%2F20270810/);
});
