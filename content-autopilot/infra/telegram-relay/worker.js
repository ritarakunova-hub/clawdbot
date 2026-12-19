/**
 * TAINA edge worker: Telegram relay + обезличенная аналитика сайта.
 *
 * Telegram: пропускает только /bot<BOT_TOKEN>/... к api.telegram.org.
 * Аналитика: POST /track {event, path} и защищённый GET /stats?key=...
 * Персональные данные, IP и cookies не сохраняются — только счётчики.
 */
import { SCHEDULE } from './publish-schedule.js';
import { handleWebhook, handleInbox, handleUpload, handleUploadJson, handleUploadChunk } from './bot-webhook.js';

const CHANNEL_ID = '-1002326087522';
const OWNER_ID = '435736535';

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
  'goal_guide_open',
  'guide_download',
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

async function tg(env, method, payload) {
  if (!env.BOT_TOKEN) return { ok: false, error: 'no token' };
  try {
    const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await response.json();
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

function moscowHour() {
  return new Date(Date.now() + 3 * 60 * 60 * 1000).getUTCHours();
}

async function notifyOwner(env, text) {
  return tg(env, 'sendMessage', { chat_id: OWNER_ID, text });
}

async function publishPost(env, post) {
  const media = post.media.map((url, index) => ({
    type: 'photo',
    media: url,
    ...(index === 0 ? { caption: post.caption } : {}),
  }));
  return tg(env, 'sendMediaGroup', { chat_id: CHANNEL_ID, media });
}

async function handleScheduled(env) {
  if (!env.BOT_TOKEN || !env.ANALYTICS) return;
  if (await env.ANALYTICS.get('pub:paused')) return; // пауза до согласования
  const hour = moscowHour();
  if (hour < 9 || hour >= 21) return; // ночью не публикуем
  const now = Date.now();
  for (const post of SCHEDULE) {
    const due = Date.parse(post.publishAt);
    if (now < due) continue;
    const doneKey = `pub:done:${post.id}`;
    if (await env.ANALYTICS.get(doneKey)) continue;
    const missedKey = `pub:missed:${post.id}`;
    if (now - due > 6 * 60 * 60 * 1000) {
      if (!(await env.ANALYTICS.get(missedKey))) {
        await env.ANALYTICS.put(missedKey, new Date().toISOString());
        await notifyOwner(env, `Пост ${post.id} (${post.label}) пропущен: окно публикации прошло. Открой /schedule и реши, публиковать вручную или перенести.`);
      }
      continue;
    }
    const result = await publishPost(env, post);
    if (result && result.ok) {
      const messageId = result.result?.[0]?.message_id;
      await env.ANALYTICS.put(doneKey, new Date().toISOString());
      await env.ANALYTICS.put(`pub:msg:${post.id}`, String(messageId || ''));
      await notifyOwner(env, `Опубликован пост ${post.id} (${post.label}). Message ID: ${messageId || '—'}.`);
    } else {
      const alertKey = `pub:alert:${post.id}`;
      if (!(await env.ANALYTICS.get(alertKey))) {
        await env.ANALYTICS.put(alertKey, '1', { expirationTtl: 60 * 60 });
        await notifyOwner(env, `Не удалось опубликовать ${post.id} (${post.label}): ${JSON.stringify(result).slice(0, 240)}. Повторю через 5 минут.`);
      }
    }
  }
}

async function handleSchedule(request, env) {
  if (!env.STATS_KEY || request.headers.get('x-stats-key') !== env.STATS_KEY) {
    return new Response('not found', { status: 404 });
  }
  if (!env.ANALYTICS) return json({ error: 'analytics not configured' }, 503, env);
  const url = new URL(request.url);
  if (url.searchParams.get('pause') === '1') await env.ANALYTICS.put('pub:paused', new Date().toISOString());
  if (url.searchParams.get('resume') === '1') await env.ANALYTICS.delete('pub:paused');
  if (url.searchParams.get('imagecheck')) {
    const urlToCheck = url.searchParams.get('imagecheck');
    try {
      const r = await fetch(urlToCheck, { method: 'GET' });
      return json({ url: urlToCheck, status: r.status, type: r.headers.get('content-type'), bytes: (await r.arrayBuffer()).byteLength }, 200, env);
    } catch (error) {
      return json({ url: urlToCheck, error: String(error) }, 200, env);
    }
  }
  const now = Date.now();
  const items = [];
  for (const post of SCHEDULE) {
    items.push({
      id: post.id,
      label: post.label,
      publishAt: post.publishAt,
      dueInMinutes: Math.round((Date.parse(post.publishAt) - now) / 60000),
      done: Boolean(await env.ANALYTICS.get(`pub:done:${post.id}`)),
      messageId: (await env.ANALYTICS.get(`pub:msg:${post.id}`)) || null,
      missed: (await env.ANALYTICS.get(`pub:missed:${post.id}`)) || null,
      error: (await env.ANALYTICS.get(`pub:alert:${post.id}`)) || null,
    });
  }
  return json({ now: new Date(now).toISOString(), moscowHour: moscowHour(), paused: Boolean(await env.ANALYTICS.get('pub:paused')), items }, 200, env);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/track') return handleTrack(request, env);
    if (url.pathname === '/stats') return handleStats(request, env);
    if (url.pathname === '/schedule') return handleSchedule(request, env);
    if (url.pathname === '/tg/webhook') return handleWebhook(request, env);
    if (url.pathname === '/inbox') return handleInbox(request, env);
    if (url.pathname === '/upload') return handleUpload(request, env);
    if (url.pathname === '/upload-json') return handleUploadJson(request, env);
    if (url.pathname === '/upload-chunk') return handleUploadChunk(request, env);

    const token = env.BOT_TOKEN || '';
    if (!token) return new Response('relay not configured', { status: 503 });

    // Скачивание файлов Telegram (фото/документы) для бота — только по токену бота.
    const filePrefix = '/file/bot' + token + '/';
    if (url.pathname.startsWith(filePrefix) && request.method === 'GET') {
      try {
        const response = await fetch('https://api.telegram.org' + url.pathname, { method: 'GET' });
        return new Response(response.body, { status: response.status, headers: response.headers });
      } catch (error) {
        return new Response('telegram unreachable', { status: 502 });
      }
    }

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
      // Буферизуем тело: иначе multipart-загрузка документов через fetch-стрим
      // обрывается на Telegram (HTTP 000). JSON работает так же.
      const body = request.method === 'POST' ? await request.arrayBuffer() : undefined;
      const response = await fetch(target, {
        method: request.method,
        headers,
        body,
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

  async scheduled(event, env, ctx) {
    ctx.waitUntil(handleScheduled(env));
  },
};
