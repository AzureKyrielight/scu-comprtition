/**
 * 首页客户端逻辑：按访问者当天的日期重算时间轴。
 * 构建时生成的 HTML 只是首屏兜底；这里会用同一套 buildModel/renderHome 重绘。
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

  const state = { category: 'all', level: 'all', q: '' };
  const countEl = document.getElementById('result-count');
  let lastToday = '';

  function paint() {
    const today = todayInShanghai();
    lastToday = today;
    const model = buildModel(payload, today);
    root.innerHTML = renderHome(model, state);

    if (countEl) {
      const total = model.items.filter((item) => item.type === 'edition').length;
      const shown = root.querySelectorAll('.card').length;
      const filtered =
        state.category !== 'all' || state.level !== 'all' || state.q.trim() !== '';
      countEl.textContent = filtered
        ? `筛选结果 ${shown} 条（共 ${total} 届记录）`
        : `共 ${model.series.length} 个竞赛系列、${total} 届记录`;
    }
  }

  // 类别按钮
  const categoryButtons = Array.from(
    document.querySelectorAll('[data-filter="category"]'),
  );
  for (const button of categoryButtons) {
    button.addEventListener('click', () => {
      state.category = button.dataset.value || 'all';
      for (const other of categoryButtons) {
        other.classList.toggle('is-active', other === button);
      }
      paint();
    });
  }

  // 级别下拉
  const levelSelect = document.querySelector('[data-filter="level"]');
  if (levelSelect) {
    levelSelect.addEventListener('change', () => {
      state.level = levelSelect.value;
      paint();
    });
  }

  // 搜索（防抖）
  const searchInput = document.querySelector('[data-filter="q"]');
  if (searchInput) {
    let timer = 0;
    searchInput.addEventListener('input', () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        state.q = searchInput.value;
        paint();
      }, 120);
    });
  }

  paint();

  // 跨天时自动刷新（每分钟检查一次，只有日期变了才重绘）
  window.setInterval(() => {
    if (todayInShanghai() !== lastToday) paint();
  }, 60 * 1000);
}
