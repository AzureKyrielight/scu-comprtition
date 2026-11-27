import type { APIRoute } from 'astro';
import { loadBundle } from '../../../lib/data.mjs';
import { todayInShanghai } from '../../../lib/dates.mjs';
import { buildCalendar } from '../../../lib/ics.mjs';

export function getStaticPaths() {
  const bundle = loadBundle();
  return bundle.series.map((series) => ({ params: { id: series.id } }));
}

export const GET: APIRoute = ({ params }) => {
  const bundle = loadBundle();
  const ics = buildCalendar(bundle, todayInShanghai(), { seriesId: params.id });
  return new Response(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
