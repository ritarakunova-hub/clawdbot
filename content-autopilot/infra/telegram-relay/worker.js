/**
 * TAINA edge worker: Telegram relay + обезличенная аналитика сайта.
 *
 * Telegram: пропускает только /bot<BOT_TOKEN>/... к api.telegram.org.
 * Аналитика: POST /track {event, path} и защищённый GET /stats?key=...
 * Персональные данные, IP и cookies не сохраняются — только счётчики.
 */
const ALLOWED_EVENTS = new Set([
  'page_view',
  'telegram_click',
  'vk_click',
  'checklist_open',
  'sample_open',
  'process_map_open',
  'portfolio_open',
  'founder_open',
  'calculator_open',
]);

function moscowDate() {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': env.SITE_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
  };
}

function json(data, status, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...corsHeaders(env) },
  });
}

function cleanPath(value) {
  try {
    const path = new URL(String(value || '/'), 'https://taina.local').pathname;
    return path.slice(0, 120) || '/';
  } catch {
    return '/';
  }
}

async function increment(kv, key) {
  const current = Number.parseInt((await kv.get(key)) || '0', 10) || 0;
  await kv.put(key, String(current + 1), { expirationTtl: 60 * 60 * 24 * 120 });
}

async function handleTrack(request, env) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(env) });
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405, env);
  if (!env.ANALYTICS) return json({ error: 'analytics not configured' }, 503, env);

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: 'bad json' }, 400, env);
  }
  const event = String(payload?.event || '');
  if (!ALLOWED_EVENTS.has(event)) return json({ error: 'unknown event' }, 400, env);
  const path = cleanPath(payload?.path);
  const date = moscowDate();

  try {
    await Promise.all([
      increment(env.ANALYTICS, `d:${date}:e:${event}`),
      increment(env.ANALYTICS, `d:${date}:t`),
      ...(event === 'page_view' ? [increment(env.ANALYTICS, `d:${date}:p:${path}`)] : []),
    ]);
  } catch {
    return json({ error: 'storage unavailable' }, 503, env);
  }
  return new Response(null, { status: 204, headers: corsHeaders(env) });
}

async function handleStats(request, env) {
  if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, env);
  if (!env.STATS_KEY || request.headers.get('x-stats-key') !== env.STATS_KEY) {
    return new Response('not found', { status: 404 });
  }
  if (!env.ANALYTICS) return json({ error: 'analytics not configured' }, 503, env);

  const url = new URL(request.url);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('date') || '')
    ? url.searchParams.get('date')
    : moscowDate();
  const result = { date, events: {}, pages: {}, total: 0 };
  let cursor;
  do {
    const page = await env.ANALYTICS.list({ prefix: `d:${date}:`, cursor });
    for (const key of page.keys) {
      const value = Number.parseInt((await env.ANALYTICS.get(key.name)) || '0', 10) || 0;
      if (key.name === `d:${date}:t`) result.total = value;
      else if (key.name.startsWith(`d:${date}:e:`)) result.events[key.name.slice(`d:${date}:e:`.length)] = value;
      else result.pages[key.name.slice(`d:${date}:p:`.length)] = value;
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return json(result, 200, env);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/track') return handleTrack(request, env);
    if (url.pathname === '/stats') return handleStats(request, env);

    const token = env.BOT_TOKEN || '';
    if (!token) return new Response('relay not configured', { status: 503 });

    const prefix = '/bot' + token + '/';
    if (!url.pathname.startsWith(prefix)) {
      return new Response('not found', { status: 404 });
    }
    if (!['GET', 'POST'].includes(request.method)) {
      return new Response('method not allowed', { status: 405 });
    }

    const target = 'https://api.telegram.org' + url.pathname + url.search;
    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('cf-connecting-ip');
    headers.delete('x-forwarded-for');

    try {
      const response = await fetch(target, {
        method: request.method,
        headers,
        body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
        redirect: 'manual',
      });
      return new Response(response.body, {
        status: response.status,
        headers: response.headers,
      });
    } catch (error) {
      return new Response('telegram unreachable', { status: 502 });
    }
  },
};
