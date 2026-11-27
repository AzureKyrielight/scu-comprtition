#!/usr/bin/env node
/**
 * 数据校验：结构（JSON Schema） + 跨文件业务规则。
 * 本地跑：npm run validate
 * CI 跑：npm run validate（prebuild 也会自动跑）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const seriesDir = path.join(root, 'src', 'content', 'series');
const editionsDir = path.join(root, 'src', 'content', 'editions');

const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function readDir(dir, label) {
  if (!fs.existsSync(dir)) {
    // Git 不跟踪空目录：数据被清空后，全新检出时目录可能不存在。
    // 这属于合法的“空数据”状态，不应该阻止构建。
    warn(`目录不存在（按空数据处理）：${path.relative(root, dir)}（${label}）`);
    return [];
  }
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => ({ file: path.join(dir, f), name: f }));
}

function formatAjvErrors(errorsList) {
  return errorsList
    .map((e) => `${e.instancePath || '(根)'} ${e.message}${e.params ? ` ${JSON.stringify(e.params)}` : ''}`)
    .join('；');
}

function todayInShanghai() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

// ---------- 1. 编译 schema ----------
const ajv = new Ajv2020({ allErrors: true, strict: false, allowUnionTypes: true });
addFormats(ajv);

const seriesSchema = readJSON(path.join(root, 'schemas', 'series.schema.json'));
const editionSchema = readJSON(path.join(root, 'schemas', 'edition.schema.json'));
const validateSeries = ajv.compile(seriesSchema);
const validateEdition = ajv.compile(editionSchema);

// ---------- 2. 系列 ----------
const seriesFiles = readDir(seriesDir, '系列');
const seriesIds = new Set();
const seriesById = new Map();

for (const { file, name } of seriesFiles) {
  let data;
  try {
    data = readJSON(file);
  } catch (e) {
    fail(`${name}：JSON 语法错误 —— ${e.message}`);
    continue;
  }
  if (!validateSeries(data)) {
    fail(`${name}：${formatAjvErrors(validateSeries.errors)}`);
    continue;
  }
  const expected = `${data.id}.json`;
  if (name !== expected) fail(`${name}：文件名应与 id 一致，应为 ${expected}`);
  if (seriesIds.has(data.id)) fail(`${name}：系列 id 重复（${data.id}）`);
  seriesIds.add(data.id);
  seriesById.set(data.id, data);
}

// ---------- 3. 届次 ----------
const editionFiles = readDir(editionsDir, '届次');
const editionKeys = new Set();
const editionsBySeries = new Map();

function yearOfTemporal(t) {
  if (t.precision === 'day') return Number(t.start.slice(0, 4));
  if (t.precision === 'month') return Number(t.from.slice(0, 4));
  return t.year;
}

function windowOf(t) {
  if (t.precision === 'day') {
    return { start: t.start, end: t.end || t.start };
  }
  if (t.precision === 'month') {
    const [fy, fm] = t.from.split('-').map(Number);
    const [ty, tm] = (t.to || t.from).split('-').map(Number);
    const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
    return {
      start: `${t.from}-01`,
      end: `${t.to || t.from}-${String(lastDay).padStart(2, '0')}`,
    };
  }
  return { start: `${t.year}-01-01`, end: `${t.year}-12-31` };
}

const today = todayInShanghai();

for (const { file, name } of editionFiles) {
  let data;
  try {
    data = readJSON(file);
  } catch (e) {
    fail(`${name}：JSON 语法错误 —— ${e.message}`);
    continue;
  }
  if (!validateEdition(data)) {
    fail(`${name}：${formatAjvErrors(validateEdition.errors)}`);
    continue;
  }

  const expected = `${data.seriesId}-${data.year}.json`;
  if (name !== expected) {
    fail(`${name}：文件名应为 ${expected}（<seriesId>-<year>.json）`);
  }

  if (!seriesById.has(data.seriesId)) {
    fail(`${name}：seriesId「${data.seriesId}」在 src/content/series 中不存在`);
  }

  const key = `${data.seriesId}-${data.year}`;
  if (editionKeys.has(key)) fail(`${name}：同一系列同一年重复（${key}）`);
  editionKeys.add(key);

  if (!editionsBySeries.has(data.seriesId)) editionsBySeries.set(data.seriesId, []);
  editionsBySeries.get(data.seriesId).push(data);

  const win = windowOf(data.temporal);

  // 届次年份要和 temporal 对得上（允许跨年赛程）
  const startYear = Number(win.start.slice(0, 4));
  const endYear = Number(win.end.slice(0, 4));
  if (!(data.year >= startYear && data.year <= endYear)) {
    fail(`${name}：year=${data.year} 与时间 ${win.start} ~ ${win.end} 不在同一年内`);
  }

  // 日期先后
  if (win.start > win.end) fail(`${name}：开始日期晚于结束日期`);
  if (data.signup) {
    const s = data.signup;
    if (s.start && s.end && s.start > s.end) fail(`${name}：报名开始晚于报名结束`);
    if (s.end && s.end > win.start) {
      warn(`${name}：报名截止（${s.end}）晚于比赛开始（${win.start}），确认是否符合实际`);
    }
  }
  if (data.milestones) {
    for (const m of data.milestones) {
      // 节点允许在比赛窗口之外（例如报名截止、结果公示），只在偏离太远时提醒
      const startGap = Math.abs((new Date(`${m.date}T00:00:00Z`) - new Date(`${win.start}T00:00:00Z`)) / 86400000);
      const endGap = Math.abs((new Date(`${m.date}T00:00:00Z`) - new Date(`${win.end}T00:00:00Z`)) / 86400000);
      if (Math.min(startGap, endGap) > 180) {
        warn(`${name}：节点「${m.label}」(${m.date}) 距离比赛时间超过 180 天，确认是否写错`);
      }
    }
  }

  // 来源日期
  for (const source of data.sources || []) {
    if (source.checkedAt > today) {
      fail(`${name}：来源核对日期 checkedAt=${source.checkedAt} 晚于今天（${today}）`);
    }
  }

  // 取消的届次也应有时间；延期的保留原时间
  if (data.status === 'cancelled' && !data.summary) {
    warn(`${name}：已取消的届次建议在 summary 里说明原因`);
  }
}

// ---------- 4. 系列层面的提醒 ----------
for (const [id, series] of seriesById) {
  const list = editionsBySeries.get(id) || [];
  if (!list.length) warn(`系列 ${id}（${series.name}）还没有任何届次记录`);
  const years = list.map((e) => e.year);
  if (years.length >= 2) {
    const sorted = [...new Set(years)].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i] - sorted[i - 1] > 3) {
        warn(`系列 ${id} 的年份不连续：${sorted[i - 1]} → ${sorted[i]}，可能有遗漏`);
      }
    }
  }
}

// ---------- 5. 输出 ----------
const editionCount = editionFiles.length;
const seriesCount = seriesFiles.length;

if (warnings.length) {
  console.log(`\n⚠ ${warnings.length} 条提醒：`);
  for (const w of warnings) console.log(`  - ${w}`);
}

if (errors.length) {
  console.error(`\n✖ 发现 ${errors.length} 个错误：`);
  for (const e of errors) console.error(`  - ${e}`);
  console.error('\n数据未通过校验，构建/合并被阻止。\n');
  process.exit(1);
}

console.log(`\n✔ 校验通过：${seriesCount} 个系列，${editionCount} 届记录。\n`);
