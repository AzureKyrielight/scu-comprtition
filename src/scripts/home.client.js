/**
 * 首页客户端逻辑：
 * 1. 按访问者当天的日期重算时间轴（构建时 HTML 只是首屏兜底）。
 * 2. 把筛选状态同步到 URL（?category=cs&level=national&q=电赛），链接可分享。
 */
import { todayInShanghai } from '../lib/dates.mjs';
import { buildModel } from '../lib/temporal.mjs';
import { renderHome } from '../lib/render.mjs';

function readPayload() {
  const el = document.getElementById('timeline-data');
  if (!el) return null;
  try {
    return JSON.parse(el.textContent || '{}');
  } catch (error) {
    console.error('[timeline] 数据解析失败', error);
    return null;
  }
}

export function mountHome() {
  const payload = readPayload();
  const root = document.getElementById('timeline-root');
  if (!payload || !root) return;

  const categories = new Set(payload.series.map((series) => series.category));
  const levels = new Set(payload.series.map((series) => series.level));

  const state = { category: 'all', level: 'all', q: '' };
  const countEl = document.getElementById('result-count');
  const categoryButtons = Array.from(document.querySelectorAll('[data-filter="category"]'));
  const levelSelect = document.querySelector('[data-filter="level"]');
  const searchInput = document.querySelector('[data-filter="q"]');
  const resetButton = document.querySelector('[data-filter="reset"]');
  let lastToday = '';

  function readStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const category = params.get('category');
    const level = params.get('level');
    const q = params.get('q') || '';
    state.category = category && categories.has(category) ? category : 'all';
    state.level = level && levels.has(level) ? level : 'all';
    state.q = q;
  }

  function writeStateToUrl() {
    const params = new URLSearchParams();
    if (state.category !== 'all') params.set('category', state.category);
    if (state.level !== 'all') params.set('level', state.level);
    if (state.q.trim()) params.set('q', state.q.trim());
    const query = params.toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ''}`;
    window.history.replaceState(null, '', url);
  }

  function applyStateToUi() {
    for (const button of categoryButtons) {
      button.classList.toggle('is-active', (button.dataset.value || 'all') === state.category);
      button.setAttribute('aria-pressed', String((button.dataset.value || 'all') === state.category));
    }
    if (levelSelect) levelSelect.value = state.level;
    if (searchInput) searchInput.value = state.q;
  }

  function paint() {
    const today = todayInShanghai();
    lastToday = today;
    const model = buildModel(payload, today);
    root.innerHTML = renderHome(model, state);

    if (countEl) {
      const total = model.items.filter((item) => item.type === 'edition').length;
      const shown = root.querySelectorAll('.card').length;
      const filtered = state.category !== 'all' || state.level !== 'all' || state.q.trim() !== '';
      countEl.textContent = filtered
        ? `筛选结果 ${shown} 条（共 ${total} 届记录）`
        : `共 ${model.series.length} 个竞赛系列、${total} 届记录`;
    }
  }

  function update() {
    applyStateToUi();
    writeStateToUrl();
    paint();
  }

  // 类别按钮
  for (const button of categoryButtons) {
    button.addEventListener('click', () => {
      state.category = button.dataset.value || 'all';
      update();
    });
  }

  // 级别下拉
  levelSelect?.addEventListener('change', () => {
    state.level = levelSelect.value;
    update();
  });

  // 搜索（防抖）
  if (searchInput) {
    let timer = 0;
    searchInput.addEventListener('input', () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        state.q = searchInput.value;
        update();
      }, 120);
    });
  }

  // 重置
  resetButton?.addEventListener('click', () => {
    state.category = 'all';
    state.level = 'all';
    state.q = '';
    update();
  });

  readStateFromUrl();
  applyStateToUi();
  paint();

  // 跨天时自动刷新（每分钟检查一次，只有日期变了才重绘）
  window.setInterval(() => {
    if (todayInShanghai() !== lastToday) paint();
  }, 60 * 1000);
}
