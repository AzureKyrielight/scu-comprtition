/**
 * /submit 页面：把表单变成符合 schema 的 JSON，并生成 GitHub「预填新建文件」链接。
 * 全程在浏览器里完成，不需要后端。
 */
import { todayInShanghai } from '../lib/dates.mjs';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function val(id) {
  return (document.getElementById(id)?.value || '').trim();
}

function selectedPrecision() {
  return document.querySelector('input[name="precision"]:checked')?.value || 'day';
}

function isValidHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function showError(message) {
  const el = document.getElementById('form-error');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
}

function hideError() {
  const el = document.getElementById('form-error');
  if (el) el.hidden = true;
}

export function mountSubmit() {
  const dataEl = document.getElementById('submit-data');
  const form = document.getElementById('submit-form');
  if (!dataEl || !form) return;

  let payload;
  try {
    payload = JSON.parse(dataEl.textContent || '{}');
  } catch (error) {
    console.error('[submit] 数据解析失败', error);
    return;
  }

  const existingKeys = new Set(payload.existingKeys || []);
  const resultEl = document.getElementById('result');
  const previewEl = document.getElementById('json-preview');
  const githubLink = document.getElementById('github-link');
  const filePathEl = document.getElementById('file-path');
  const copyBtn = document.getElementById('copy-btn');
  const yearInput = document.getElementById('year');
  const seriesSelect = document.getElementById('series');

  // 从详情页带过来 ?series=<id> 时自动选中
  const presetSeries = new URLSearchParams(window.location.search).get('series');
  if (presetSeries && payload.series.some((item) => item.id === presetSeries)) {
    seriesSelect.value = presetSeries;
  }

  // 选择系列后，自动填下一个合理年份
  seriesSelect?.addEventListener('change', () => {
    const series = payload.series.find((item) => item.id === seriesSelect.value);
    if (series && !yearInput.value) {
      const now = Number(todayInShanghai().slice(0, 4));
      yearInput.value = String(Math.max(series.latestYear ? series.latestYear + 1 : now, now));
    }
  });

  // 切换时间精度
  function syncPanels() {
    const precision = selectedPrecision();
    for (const el of document.querySelectorAll('[data-panel]')) {
      el.hidden = el.dataset.panel !== precision;
    }
  }
  for (const radio of document.querySelectorAll('input[name="precision"]')) {
    radio.addEventListener('change', syncPanels);
  }
  syncPanels();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    hideError();

    const errors = [];
    const seriesId = val('series');
    const year = Number(val('year'));
    const precision = selectedPrecision();
    const today = todayInShanghai();

    if (!seriesId) errors.push('请选择竞赛系列（新竞赛请先按模板新增系列文件）');
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      errors.push('届次年份需要是 2000–2100 之间的整数');
    }

    const temporal = { precision };
    if (precision === 'day') {
      const start = val('start');
      const end = val('end');
      if (!start) errors.push('请填写开始日期');
      if (start && end && end < start) errors.push('结束日期不能早于开始日期');
      if (start) temporal.start = start;
      if (end) temporal.end = end;
    } else if (precision === 'month') {
      const from = val('from');
      const to = val('to');
      if (!from) errors.push('请填写起始月（YYYY-MM）');
      if (from && !MONTH_RE.test(from)) errors.push('起始月格式应为 YYYY-MM');
      if (to && !MONTH_RE.test(to)) errors.push('结束月格式应为 YYYY-MM');
      if (from && to && to < from) errors.push('结束月不能早于起始月');
      if (from) temporal.from = from;
      if (to) temporal.to = to;
    } else {
      temporal.year = year;
    }

    const temporalNote = val('temporal-note');
    if (temporalNote) temporal.note = temporalNote;

    if (year && precision === 'day' && temporal.start) {
      const startYear = Number(temporal.start.slice(0, 4));
      const endYear = temporal.end ? Number(temporal.end.slice(0, 4)) : startYear;
      if (year < startYear || year > endYear) {
        errors.push('届次年份应与比赛时间在同一年内（跨年赛事除外）');
      }
    }

    const signup = {};
    const signupStart = val('signup-start');
    const signupEnd = val('signup-end');
    const signupNote = val('signup-note');
    if (signupStart && signupEnd && signupStart > signupEnd) {
      errors.push('报名开始不能晚于报名截止');
    }
    if (signupStart) signup.start = signupStart;
    if (signupEnd) signup.end = signupEnd;
    if (signupNote) signup.note = signupNote;

    const sourceUrl = val('source-url');
    if (!sourceUrl) {
      errors.push('来源链接是必填项：没有来源的日期不应该出现在页面上');
    } else if (!isValidHttpUrl(sourceUrl)) {
      errors.push('来源链接需要是完整的 http(s) 网址');
    }
    const officialUrl = val('official-url');
    if (officialUrl && !isValidHttpUrl(officialUrl)) {
      errors.push('官方链接需要是完整的 http(s) 网址');
    }

    const key = `${seriesId}-${year}`;
    if (seriesId && Number.isInteger(year) && existingKeys.has(key)) {
      errors.push(`这一届（${key}）已经存在。如果是更新已有信息，请直接编辑对应文件，而不是新增。`);
    }

    if (errors.length) {
      showError(errors.join('；'));
      return;
    }

    const edition = {
      $schema: payload.schemaPath || '../../../schemas/edition.schema.json',
      seriesId,
      year,
    };
    const label = val('label');
    if (label) edition.label = label;
    edition.temporal = temporal;
    if (Object.keys(signup).length) edition.signup = signup;
    edition.status = 'scheduled';
    if (officialUrl) edition.links = [{ label: '官方链接', url: officialUrl }];
    const title = val('source-title');
    edition.sources = [
      {
        url: sourceUrl,
        ...(title ? { title } : {}),
        checkedAt: today,
      },
    ];
    const summary = val('summary');
    if (summary) edition.summary = summary;

    const json = JSON.stringify(edition, null, 2);
    const fileName = `${seriesId}-${year}.json`;
    const dir = 'src/content/editions';
    const githubUrl = `${payload.github.newBase}/${dir}?filename=${encodeURIComponent(
      fileName,
    )}&value=${encodeURIComponent(json)}`;

    previewEl.textContent = json;
    filePathEl.textContent = `将创建文件：${dir}/${fileName}（分支：main）`;
    githubLink.href = githubUrl;
    resultEl.hidden = false;
    copyBtn.disabled = false;
    copyBtn.dataset.json = json;
    resultEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  copyBtn?.addEventListener('click', async () => {
    const text = copyBtn.dataset.json || previewEl?.textContent || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = '已复制 ✓';
      window.setTimeout(() => {
        copyBtn.textContent = '复制 JSON';
      }, 1600);
    } catch {
      showError('复制失败，请手动选中下面的 JSON 复制。');
    }
  });
}
