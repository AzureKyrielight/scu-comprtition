import type { APIRoute } from 'astro';
import { loadBundle } from '../lib/data.mjs';
import { todayInShanghai } from '../lib/dates.mjs';
import { buildCalendar } from '../lib/ics.mjs';

export const GET: APIRoute = () => {
  const bundle = loadBundle();
  const ics = buildCalendar(bundle, todayInShanghai());
  return new Response(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
