const { fetchWithTimeout, readJson, safeErrorText, sleep } = require('./http');

function apiBase(env) {
  return String(env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
}

async function telegramGet(token, method, params, fetchImpl, env, timeoutMs = 30000) {
  const query = new URLSearchParams(params || {});
  const url = apiBase(env) + '/bot' + token + '/' + method + (query.toString() ? '?' + query.toString() : '');
  let response;
  try {
    response = await fetchWithTimeout(url, { method: 'GET' }, {
      timeoutMs,
      label: 'Telegram ' + method,
      fetchImpl,
    });
  } catch (error) {
    const wrapped = new Error('Telegram ' + method + ': ' + (error.code === 'HTTP_TIMEOUT' ? 'timed out' : 'network error'));
    wrapped.code = error.code;
    throw wrapped;
  }
  let data;
  try {
    data = await readJson(response, 'Telegram ' + method);
  } catch (error) {
    throw new Error('Telegram ' + method + ': ' + error.message);
  }
  if (!data || data.ok !== true) {
    const description = data && data.description ? data.description : 'unknown error';
    const wrapped = new Error('Telegram ' + method + ': ' + description);
    wrapped.telegramDescription = description;
    throw wrapped;
  }
  return data;
}

/**
 * Polling-режим для окружения, где входящий webhook недоступен.
 * Правила:
 * - НЕ удаляем чужой/действующий webhook молча: если он настроен, polling
 *   не стартует без явного TELEGRAM_POLLING_ALLOW_DELETE_WEBHOOK=true;
 * - getUpdates — безопасная операция, поэтому ограниченный retry с backoff;
 * - callback'и обрабатываются по одному, offset сохраняется в памяти;
 * - токен и URL не пишутся в логи.
 */
async function startTelegramPolling({
  env = process.env,
  fetchImpl = globalThis.fetch,
  onCallback = async () => {},
  logger = console,
  signal,
} = {}) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    logger.error('[telegram] polling: TELEGRAM_BOT_TOKEN is not configured');
    return { started: false, reason: 'missing_token' };
  }

  try {
    const info = await telegramGet(token, 'getWebhookInfo', {}, fetchImpl, env, 15000);
    const webhookUrl = info.result && info.result.url ? String(info.result.url) : '';
    if (webhookUrl) {
      if (env.TELEGRAM_POLLING_ALLOW_DELETE_WEBHOOK !== 'true') {
        logger.error('[telegram] polling refused: webhook is configured for this bot. Polling and webhook must not run together; set TELEGRAM_POLLING_ALLOW_DELETE_WEBHOOK=true only after explicit owner approval.');
        return { started: false, reason: 'webhook_active' };
      }
      logger.warn('[telegram] polling: deleting existing webhook because TELEGRAM_POLLING_ALLOW_DELETE_WEBHOOK=true');
      try {
        await telegramGet(token, 'deleteWebhook', { drop_pending_updates: 'false' }, fetchImpl, env, 15000);
      } catch (error) {
        logger.error('[telegram] polling: could not delete webhook:', safeErrorText(error));
        return { started: false, reason: 'delete_webhook_failed' };
      }
    }
  } catch (error) {
    // Сетевая недоступность на старте не должна молча включать polling поверх webhook.
    logger.error('[telegram] polling: could not verify webhook state:', safeErrorText(error));
    return { started: false, reason: 'webhook_check_failed' };
  }

  const controller = new AbortController();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  let offset = 0;
  let stopped = false;
  let backoffMs = 500;
  const stop = () => {
    stopped = true;
    controller.abort();
  };

  logger.log('[telegram] polling mode enabled (webhook is not used)');

  (async () => {
    while (!stopped) {
      try {
        const params = { timeout: '20', allowed_updates: JSON.stringify(['callback_query']) };
        if (offset) params.offset = String(offset);
        const data = await telegramGet(token, 'getUpdates', params, fetchImpl, env, 30000);
        backoffMs = 500;
        for (const update of data.result || []) {
          offset = update.update_id + 1;
          if (update.callback_query) {
            try {
              await onCallback(update.callback_query);
            } catch (error) {
              logger.error('[telegram] polling: callback handling failed:', safeErrorText(error));
            }
          }
        }
      } catch (error) {
        if (stopped || error.code === 'HTTP_TIMEOUT') {
          if (stopped) break;
        }
        const description = error.telegramDescription || safeErrorText(error);
        logger.error('[telegram] poll failed:', description.slice(0, 200));
        if (/webhook/i.test(description)) {
          logger.error('[telegram] polling stopped: Telegram reports an active webhook/conflict.');
          break;
        }
        try {
          await sleep(backoffMs, controller.signal);
        } catch {
          break;
        }
        backoffMs = Math.min(10000, backoffMs * 2);
      }
    }
  })().catch((error) => {
    if (!stopped) logger.error('[telegram] polling loop stopped unexpectedly:', safeErrorText(error));
  });

  return { started: true, mode: 'polling', stop };
}

module.exports = { startTelegramPolling };
