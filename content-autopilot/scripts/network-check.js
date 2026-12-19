#!/usr/bin/env node
/**
 * Диагностика сети из среды запуска. Без токенов и без публикаций.
 * Важно: VPN на компьютере владельца не влияет на сервер — запускать там,
 * где реально работает сервис (или в контейнере/на хосте).
 */
const dns = require('node:dns').promises;
const { fetchWithTimeout, safeErrorText } = require('../src/http');

const targets = [
  { name: 'Telegram Bot API', host: 'api.telegram.org', url: 'https://api.telegram.org/' },
  { name: 'VK API', host: 'api.vk.com', url: 'https://api.vk.com/method/users.get?version=5.199' },
  { name: 'GitHub API', host: 'api.github.com', url: 'https://api.github.com/' },
];

async function checkTarget(target) {
  const result = { name: target.name, host: target.host, dns: 'FAIL', http: 'FAIL', ms: null, error: null };
  try {
    const addresses = await dns.lookup(target.host, { all: true });
    result.dns = addresses.map((item) => item.address).join(', ');
  } catch (error) {
    result.error = 'DNS: ' + safeErrorText(error);
    return result;
  }
  const started = Date.now();
  try {
    const response = await fetchWithTimeout(target.url, {
      method: 'GET',
      headers: { 'User-Agent': 'TAINA-SMM-network-check/1.0' },
    }, { timeoutMs: 10000, label: target.name });
    result.ms = Date.now() - started;
    result.http = 'HTTP ' + response.status;
  } catch (error) {
    result.ms = Date.now() - started;
    result.error = safeErrorText(error);
  }
  return result;
}

async function main() {
  console.log('TAINA SMM network diagnostics');
  console.log('Node: ' + process.version);
  console.log('Platform: ' + process.platform);
  console.log('Proxy env: ' + ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY']
    .map((name) => name + '=' + (process.env[name] ? '<set>' : '<unset>')).join(' '));
  console.log('');

  const results = [];
  for (const target of targets) {
    // последовательно, чтобы не путать таймауты
    // eslint-disable-next-line no-await-in-loop
    results.push(await checkTarget(target));
  }

  for (const result of results) {
    console.log(result.name + ' (' + result.host + ')');
    console.log('  DNS:  ' + result.dns);
    console.log('  HTTP: ' + result.http + (result.ms != null ? ' (' + result.ms + ' ms)' : ''));
    if (result.error) console.log('  Note: ' + result.error);
  }
  console.log('');
  console.log('Вывод: если DNS/HTTPS до Telegram не работает в среде запуска, публикация и callback не будут работать, даже если на компьютере включён VPN. Проверяйте сеть на сервере/в контейнере; при необходимости настройте proxy (HTTP_PROXY/HTTPS_PROXY + NODE_USE_ENV_PROXY=1) и перезапустите сервис.');
  const tg = results.find((item) => item.host === 'api.telegram.org');
  if (tg && tg.http === 'FAIL') {
    console.error('ВНИМАНИЕ: Telegram Bot API недоступен из этой среды.');
    process.exitCode = 2;
  }
}

main().catch((error) => {
  console.error('network-check failed:', safeErrorText(error));
  process.exitCode = 1;
});
