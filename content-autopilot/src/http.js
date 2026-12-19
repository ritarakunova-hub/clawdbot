/**
 * Сетевые помощники: таймауты, безопасные ошибки, редактирование секретов.
 * Никаких бесконечных retry: повторяются только явно безопасные операции
 * (например, getUpdates в polling), отправка сообщений/публикаций — один раз.
 */

const DEFAULT_TIMEOUT_MS = 15000;
const TELEGRAM_TOKEN_RE = /bot\d{5,}:[A-Za-z0-9_-]{20,}/gi;
const SECRET_QUERY_RE = /([?&](?:access_token|token|secret|key|api_key)=)[^&\s]+/gi;
const BEARER_RE = /(Bearer\s+)[A-Za-z0-9._~+/-]+/gi;

function redactSecrets(value) {
  return String(value == null ? '' : value)
    .replace(TELEGRAM_TOKEN_RE, 'bot<redacted>')
    .replace(SECRET_QUERY_RE, '$1<redacted>')
    .replace(/\b(access_token|token|secret|key|api_key)=([^\s&]+)/gi, '$1=<redacted>')
    .replace(BEARER_RE, '$1<redacted>');
}

class SafeHttpError extends Error {
  constructor(message, code = 'HTTP_REQUEST_FAILED', causeName = '') {
    super(redactSecrets(message));
    this.name = 'SafeHttpError';
    this.code = code;
    this.causeName = causeName;
  }
}

function timeoutSignal(timeoutMs, externalSignal) {
  const signals = [];
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    signals.push(AbortSignal.timeout(timeoutMs));
  }
  if (externalSignal) signals.push(externalSignal);
  if (signals.length === 0) return undefined;
  if (signals.length === 1) return signals[0];
  if (typeof AbortSignal.any === 'function') return AbortSignal.any(signals);
  return externalSignal;
}

/**
 * fetch с обязательным таймаутом. URL никогда не попадает в текст ошибки,
 * потому что в нём могут быть токены Telegram/VK.
 */
async function fetchWithTimeout(url, options = {}, {
  timeoutMs = DEFAULT_TIMEOUT_MS,
  label = 'HTTP request',
  fetchImpl = globalThis.fetch,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new SafeHttpError(label + ': fetch is not available', 'HTTP_UNAVAILABLE');
  }
  const signal = timeoutSignal(timeoutMs, options.signal);
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new SafeHttpError(label + ' timed out after ' + timeoutMs + 'ms', 'HTTP_TIMEOUT', 'TimeoutError'));
    }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
  });
  try {
    return await Promise.race([fetchImpl(url, { ...options, signal }), timeoutPromise]);
  } catch (error) {
    if (error instanceof SafeHttpError) throw error;
    const timedOut = error && (error.name === 'TimeoutError' || error.name === 'AbortError' || error.code === 'ABORT_ERR');
    const causeName = error && error.name ? String(error.name) : 'network error';
    const message = timedOut
      ? label + ' timed out after ' + timeoutMs + 'ms'
      : label + ' request failed (' + causeName + ')';
    throw new SafeHttpError(message, timedOut ? 'HTTP_TIMEOUT' : 'HTTP_REQUEST_FAILED', causeName);
  } finally {
    clearTimeout(timer);
  }
}

/** JSON-ответ; ошибка парсинга не содержит тело ответа и токены. */
async function readJson(response, label = 'HTTP response') {
  try {
    return await response.json();
  } catch (error) {
    throw new SafeHttpError(label + ' returned invalid JSON', 'HTTP_INVALID_JSON');
  }
}

/** Безопасный текст ошибки для логов/уведомлений владельцу. */
function safeErrorText(error, fallback = 'Неизвестная ошибка') {
  const raw = error && error.message ? error.message : fallback;
  return redactSecrets(raw).slice(0, 500);
}

function isAbortLike(error) {
  return Boolean(error && (error.name === 'AbortError' || error.name === 'TimeoutError' || error.code === 'ABORT_ERR'));
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
      return;
    }
    const timer = setTimeout(() => {
      if (signal && signal.removeEventListener) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
    }
    if (signal && signal.addEventListener) signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Повтор только для безопасных (идемпотентных) операций. По умолчанию 3 попытки
 * с экспоненциальной задержкой; каждая попытка ограничена таймаутом fetch выше.
 */
async function retrySafe(operation, {
  attempts = 3,
  baseDelayMs = 500,
  maxDelayMs = 5000,
  signal,
  onRetry = () => {},
} = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      if (attempt >= attempts || isAbortLike(error) || (error && error.code === 'HTTP_TIMEOUT' && attempts === 1)) throw error;
      const delay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      onRetry({ attempt, delay, error });
      await sleep(delay, signal);
    }
  }
  throw lastError;
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  SafeHttpError,
  redactSecrets,
  fetchWithTimeout,
  readJson,
  safeErrorText,
  retrySafe,
  sleep,
  isAbortLike,
};
