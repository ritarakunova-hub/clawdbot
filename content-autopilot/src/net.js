/**
 * Единая точка сетевых запросов с таймаутом.
 *
 * Прокси задаётся на сервере через стандартные переменные окружения
 * (HTTP_PROXY/HTTPS_PROXY/NO_PROXY). Для Node.js 24 включите встроенную
 * поддержку: NODE_USE_ENV_PROXY=1. Секреты прокси в логи не попадают.
 */
const DEFAULT_TIMEOUT_MS = Number(process.env.NETWORK_TIMEOUT_MS || 20000);

function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (options.signal) return fetch(url, options);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}

function isTimeout(error) {
  return Boolean(error && (error.name === 'AbortError' || error.name === 'TimeoutError'));
}

function safeNetworkReason(error) {
  if (isTimeout(error)) return 'timeout';
  if (error && error.code) return String(error.code);
  return (error && error.name) || 'network error';
}

module.exports = { fetchWithTimeout, isTimeout, safeNetworkReason, DEFAULT_TIMEOUT_MS };
