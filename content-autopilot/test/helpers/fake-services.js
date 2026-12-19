/**
 * Локальные фейковые Telegram Bot API и VK API для HTTP-level E2E.
 * Это НЕ production-интеграция: сеть наружу не ходит, токены фейковые.
 * Нужны, чтобы проверить реальные HTTP-запросы приложения, порядок callback,
 * состояние и восстановление после рестарта.
 */
const http = require('node:http');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function startFakeServices() {
  const calls = [];
  const pendingUpdates = [];
  const state = { webhookUrl: '', vkFail: false, nextMessageId: 1000, nextPostId: 500 };
  let delayMs = 0;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const raw = await readBody(req);
    let parsed = {};
    try { parsed = raw ? JSON.parse(raw) : {}; } catch { parsed = {}; }
    const entry = {
      at: Date.now(),
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      body: parsed,
      rawLength: raw.length,
    };
    calls.push(entry);

    const json = (payload, status = 200) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    };

    // Telegram: /tg/bot<token>/<method>
    let tgMatch = /^\/tg\/bot[^/]+\/([A-Za-z0-9_]+)$/.exec(url.pathname);
    if (tgMatch) {
      const method = tgMatch[1];
      entry.methodName = method;
      if (method === 'getWebhookInfo') {
        return json({ ok: true, result: { url: state.webhookUrl } });
      }
      if (method === 'deleteWebhook') {
        state.webhookUrl = '';
        return json({ ok: true, result: true });
      }
      if (method === 'getUpdates') {
        if (!pendingUpdates.length) await sleep(250);
        const batch = pendingUpdates.splice(0, 20);
        return json({ ok: true, result: batch });
      }
      if (method === 'getMe') return json({ ok: true, result: { id: 900001, is_bot: true, username: 'e2e_bot' } });
      if (method === 'answerCallbackQuery') return json({ ok: true, result: true });
      if (method === 'editMessageText' || method === 'editMessageReplyMarkup' || method === 'editMessageCaption') {
        return json({ ok: true, result: { message_id: parsed.message_id || 1 } });
      }
      if (method === 'sendMessage' || method === 'sendPhoto' || method === 'sendMediaGroup') {
        if (delayMs) await sleep(delayMs);
        const id = state.nextMessageId++;
        entry.messageId = id;
        if (method === 'sendMediaGroup') return json({ ok: true, result: [{ message_id: id }] });
        return json({ ok: true, result: { message_id: id } });
      }
      return json({ ok: true, result: {} });
    }

    // VK: /vk/<method>
    let vkMatch = /^\/vk\/([A-Za-z0-9_.]+)$/.exec(url.pathname);
    if (vkMatch) {
      const method = vkMatch[1];
      entry.methodName = method;
      if (method === 'photos.getWallUploadServer') {
        return json({ response: { upload_url: 'http://127.0.0.1:' + server.address().port + '/vk-upload' } });
      }
      if (method === 'wall.post') {
        if (state.vkFail) return json({ error: { error_code: 10, error_msg: 'VK is temporarily unavailable' } });
        return json({ response: { post_id: state.nextPostId++ } });
      }
      return json({ response: {} });
    }
    if (url.pathname === '/vk-upload') {
      return json({ server: 1, photo: '[]', hash: 'e2e' });
    }

    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return {
    url: 'http://127.0.0.1:' + port,
    calls,
    pushUpdate(update) { pendingUpdates.push(update); },
    setDelay(ms) { delayMs = ms; },
    setVkFail(value) { state.vkFail = Boolean(value); },
    setWebhookUrl(value) { state.webhookUrl = value || ''; },
    resetCalls() { calls.length = 0; },
    async close() { await new Promise((resolve) => server.close(resolve)); },
  };
}

module.exports = { startFakeServices, sleep };
