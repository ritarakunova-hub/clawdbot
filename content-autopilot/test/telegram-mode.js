const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 4300 + Math.floor(Math.random() * 300);

function waitFor(url, timeoutMs = 10000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const response = await fetch(url);
        if (response.status) return resolve(response);
      } catch {}
      if (Date.now() - started > timeoutMs) return reject(new Error('server did not start'));
      setTimeout(tick, 150);
    };
    tick();
  });
}

(async () => {
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(PORT),
      TELEGRAM_MODE: 'polling',
      TELEGRAM_WEBHOOK_SECRET: 'test-secret',
      TELEGRAM_BOT_TOKEN: '000:test',
      INTERNAL_API_SECRET: 'internal',
      ENABLE_CRON: 'false',
      ENABLE_AUTOPOST: 'false',
      TELEGRAM_API_BASE: 'http://127.0.0.1:9',
    },
    stdio: ['ignore', 'ignore', 'ignore'],
  });

  try {
    await waitFor('http://127.0.0.1:' + PORT + '/health');
    const response = await fetch('http://127.0.0.1:' + PORT + '/telegram/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': 'test-secret' },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 409, 'в polling режиме webhook отключён');
    console.log('OK: TELEGRAM_MODE=polling отключает webhook (409)');

    const health = await fetch('http://127.0.0.1:' + PORT + '/health/telegram');
    const healthBody = await health.json();
    assert.equal(health.status, 503, 'недоступный Telegram даёт 503');
    assert.equal(healthBody.ok, false);
    assert.ok(!JSON.stringify(healthBody).includes('000:test'), 'токен не утекает в диагностику');
    console.log('OK: /health/telegram не раскрывает токен и сообщает недоступность');
  } finally {
    child.kill();
    await new Promise((resolve) => child.once('exit', resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
