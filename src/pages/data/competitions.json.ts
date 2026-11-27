import type { APIRoute } from 'astro';
import { loadBundle } from '../../lib/data.mjs';
import { todayInShanghai } from '../../lib/dates.mjs';
import { SITE } from '../../config.mjs';

/**
 * 对外数据接口：给日历、小程序、脚本等消费。
 * 只输出原始事实（series + editions），推算由消费方按当天日期计算。
 */
export const GET: APIRoute = () => {
  const bundle = loadBundle();
  const payload = {
    site: SITE,
    generatedAt: todayInShanghai(),
    disclaimer: '非官方整理，信息以官方通知为准。',
    series: bundle.series,
    editions: bundle.editions,
  };
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=600',
    },
  });
};
