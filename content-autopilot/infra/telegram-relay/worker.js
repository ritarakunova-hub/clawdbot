/**
 * TAINA Telegram relay — Cloudflare Worker.
 *
 * Пропускает только пути /bot<BOT_TOKEN>/... к api.telegram.org.
 * Токен хранится секретом Worker (BOT_TOKEN), а не в коде.
 * Наружу не проксирует ничего, кроме Telegram Bot API.
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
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
