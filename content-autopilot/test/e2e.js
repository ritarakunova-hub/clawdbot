/**
 * HTTP-level E2E для content-autopilot.
 *
 * Реальные Telegram/VK API не вызываются: приложение общается с локальными
 * фейковыми HTTP-сервисами через TELEGRAM_API_BASE / VK_API_BASE.
 * Это проверяет HTTP-слой, callback-порядок, идемпотентность, состояние и
 * восстановление, но НЕ заменяет production-проверку с реальными токенами.
 */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { startFakeServices, sleep } = require('./helpers/fake-services');

const appDir = path.resolve(__dirname, '..');
const OWNER = '123456789';
const APPROVER = '987654321';
const WEBHOOK_SECRET = 'e2e-webhook-secret';
const INTERNAL_SECRET = 'e2e-internal-secret';
const TOKEN = 'e2e-telegram-token';
const VK_GROUP = '9001';

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function todayMoscow() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(new Date());
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

async function waitFor(description, check, timeoutMs = 8000, intervalMs = 60) {
  const started = Date.now();
  let last;
  while (Date.now() - started < timeoutMs) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    await sleep(intervalMs);
  }
  throw new Error('waitFor timeout: ' + description + (last ? ' (' + last.message + ')' : ''));
}

async function startApp(overrides) {
  const port = await freePort();
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    USERPROFILE: process.env.USERPROFILE,
    LANG: process.env.LANG,
    SystemRoot: process.env.SystemRoot,
    COMSPEC: process.env.COMSPEC,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    NODE_ENV: 'test',
    PORT: String(port),
    TIMEZONE: 'Europe/Moscow',
    CRON_SCHEDULE: '0 0 1 1 *',
    ENABLE_CRON: 'false',
    TELEGRAM_POLLING: 'false',
    TELEGRAM_POLLING_ALLOW_DELETE_WEBHOOK: 'false',
    ENABLE_AUTOPOST: 'false',
    AUTOPOST_DRY_RUN: 'false',
    AUTOPOST_REQUIRE_APPROVAL: 'true',
    AUTOPOST_INTERVAL_MS: '60000',
    TELEGRAM_BOT_TOKEN: TOKEN,
    TELEGRAM_CHAT_ID: OWNER,
    TELEGRAM_APPROVER_ID: APPROVER,
    TELEGRAM_WEBHOOK_SECRET: WEBHOOK_SECRET,
    TELEGRAM_CHANNEL_ID: '@e2e_channel',
    INTERNAL_API_SECRET: INTERNAL_SECRET,
    VK_TOKEN: 'e2e-vk-group-token',
    VK_USER_TOKEN: '',
    VK_GROUP_ID: VK_GROUP,
    ...overrides,
  };
  const child = spawn(process.execPath, ['index.js'], { cwd: appDir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk.toString(); });
  child.stderr.on('data', (chunk) => { output += chunk.toString(); });
  const baseUrl = 'http://127.0.0.1:' + port;
  try {
    await waitFor('app health', async () => {
      if (child.exitCode !== null) throw new Error('app exited with code ' + child.exitCode + '\n' + output);
      const response = await fetch(baseUrl + '/health');
      return response.ok;
    }, 10000);
  } catch (error) {
    child.kill('SIGKILL');
    throw new Error(error.message + '\n--- app output ---\n' + output);
  }
  return {
    child,
    baseUrl,
    output: () => output,
    async stop({ force = false } = {}) {
      if (child.exitCode !== null) return;
      child.kill(force ? 'SIGKILL' : 'SIGTERM');
      await Promise.race([
        new Promise((resolve) => child.once('exit', resolve)),
        sleep(force ? 1500 : 5000),
      ]);
      if (child.exitCode === null) child.kill('SIGKILL');
    },
  };
}

function callback(updateId, data, { userId = APPROVER, chatId = OWNER, messageId, chatType = 'private', callbackId = 'cb-' + updateId } = {}) {
  return {
    update_id: updateId,
    callback_query: {
      id: callbackId,
      from: { id: Number(userId), is_bot: false, first_name: 'E2E' },
      message: {
        message_id: Number(messageId),
        chat: { id: Number(chatId), type: chatType },
      },
      data,
    },
  };
}

async function postWebhook(app, update) {
  const started = Date.now();
  const response = await fetch(app.baseUrl + '/telegram/webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': WEBHOOK_SECRET },
    body: JSON.stringify(update),
  });
  return { status: response.status, elapsed: Date.now() - started };
}

function callsOf(fake, methodName) {
  return fake.calls.filter((call) => call.methodName === methodName);
}

function previewCalls(fake) {
  return callsOf(fake, 'sendMessage').filter((call) => {
    const keyboard = call.body && call.body.reply_markup && call.body.reply_markup.inline_keyboard;
    const data = keyboard && keyboard[0] && keyboard[0][0] && keyboard[0][0].callback_data;
    return typeof data === 'string' && data.startsWith('ap:');
  });
}

async function runHandoffCycle({ fake, index }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-e2e-handoff-'));
  const today = todayMoscow();
  const calendarPath = path.join(dir, 'calendar.json');
  const pendingFile = path.join(dir, 'data', 'pending.json');
  const logFile = path.join(dir, 'data', 'autopost-log.jsonl');
  writeJson(calendarPath, {
    posts: [{ date: today, type: 'full', title: 'E2E черновик', rubric: 'Тест', text: 'Готовый E2E-текст для SMMplanner.' }],
  });
  const env = {
    PERSISTENT_DATA_DIR: path.join(dir, 'data'),
    PENDING_FILE: pendingFile,
    POSTS_FILE: calendarPath,
    TELEGRAM_API_BASE: fake.url + '/tg',
    VK_API_BASE: fake.url + '/vk',
  };
  let app = await startApp(env);
  try {
    const ready = await fetch(app.baseUrl + '/ready');
    assert.equal(ready.status, 200);
    fake.resetCalls();

    const check = await fetch(app.baseUrl + '/check/now', { method: 'POST', headers: { Authorization: 'Bearer ' + INTERNAL_SECRET } });
    assert.equal(check.status, 200);
    const preview = await waitFor('handoff preview', async () => {
      const calls = callsOf(fake, 'sendMessage').filter((call) => typeof call.body.text === 'string' && call.body.text.includes('Черновик TAINA'));
      return calls[0];
    });
    const previewMessageId = preview.messageId;
    assert.ok(previewMessageId > 0);
    const draft = readJson(pendingFile);
    assert.equal(draft.status, 'pending');
    assert.ok(preview.body.reply_markup.inline_keyboard[0][0].callback_data.startsWith('approve:'));

    // Чужой пользователь, чужой чат и чужой message_id не запускают handoff.
    fake.setDelay(200);
    const wrongUser = await postWebhook(app, callback(1, 'approve:' + today, { userId: '111', messageId: previewMessageId }));
    const wrongChat = await postWebhook(app, callback(2, 'approve:' + today, { chatId: '222', messageId: previewMessageId }));
    const wrongMessage = await postWebhook(app, callback(3, 'approve:' + today, { messageId: previewMessageId + 1 }));
    assert.equal(wrongUser.status, 200);
    assert.equal(wrongChat.status, 200);
    assert.equal(wrongMessage.status, 200);
    await sleep(300);
    assert.equal(callsOf(fake, 'sendMessage').filter((call) => call.body.text && call.body.text.includes('ТЕКСТ СОГЛАСОВАН')).length, 0);
    assert.equal(readJson(pendingFile).status, 'pending');

    // Правильный владелец: callback подтверждается сразу, handoff приходит позже.
    const valid = await postWebhook(app, callback(10, 'approve:' + today, { messageId: previewMessageId }));
    assert.equal(valid.status, 200);
    const handoff = await waitFor('handoff copy-ready message', async () => callsOf(fake, 'sendMessage').find((call) => call.body.text && call.body.text.includes('ТЕКСТ СОГЛАСОВАН')));
    assert.equal(String(handoff.body.chat_id), OWNER);
    assert.ok(handoff.body.text.includes('Готовый E2E-текст'));
    const ack = callsOf(fake, 'answerCallbackQuery').find((call) => call.body && call.body.callback_query_id === 'cb-10');
    assert.ok(ack, 'answerCallbackQuery должен быть вызван');
    assert.ok(ack.at <= handoff.at, 'callback должен подтверждаться до/вместе с handoff, а не после');
    await waitFor('handoff state persisted', async () => readJson(pendingFile).status === 'approved_for_smmplanner');
    const edited = await waitFor('preview edited to agreed', async () => callsOf(fake, 'editMessageText').find((call) => call.body && call.body.text && call.body.text.includes('Согласовано')));
    assert.equal(edited.body.message_id, previewMessageId);
    assert.equal(readJson(pendingFile).handoffMessageId, handoff.messageId);

    // Повторное нажатие не отправляет handoff второй раз.
    const beforeHandoffs = callsOf(fake, 'sendMessage').filter((call) => call.body.text && call.body.text.includes('ТЕКСТ СОГЛАСОВАН')).length;
    await postWebhook(app, callback(11, 'approve:' + today, { messageId: previewMessageId, callbackId: 'cb-repeat' }));
    await sleep(400);
    const afterHandoffs = callsOf(fake, 'sendMessage').filter((call) => call.body.text && call.body.text.includes('ТЕКСТ СОГЛАСОВАН')).length;
    assert.equal(afterHandoffs, beforeHandoffs, 'повторный callback не должен дублировать handoff');
    fake.setDelay(0);

    // Перезапуск: состояние сохранено, ничего не отправляется заново.
    await app.stop();
    app = await startApp(env);
    await sleep(400);
    assert.equal(readJson(pendingFile).status, 'approved_for_smmplanner');
    assert.equal(callsOf(fake, 'sendMessage').filter((call) => call.body.text && call.body.text.includes('ТЕКСТ СОГЛАСОВАН')).length, beforeHandoffs);
    console.log('OK: E2E handoff #' + index + ': preview → owner checks → immediate ack → handoff → no duplicate → restart');
  } finally {
    await app.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function runHandoffCancelCycle({ fake }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-e2e-handoff-cancel-'));
  const today = todayMoscow();
  const calendarPath = path.join(dir, 'calendar.json');
  const pendingFile = path.join(dir, 'data', 'pending.json');
  writeJson(calendarPath, { posts: [{ date: today, type: 'full', title: 'E2E отмена', rubric: 'Тест', text: 'Текст для отмены.' }] });
  const env = { PERSISTENT_DATA_DIR: path.join(dir, 'data'), PENDING_FILE: pendingFile, POSTS_FILE: calendarPath, TELEGRAM_API_BASE: fake.url + '/tg', VK_API_BASE: fake.url + '/vk' };
  const app = await startApp(env);
  try {
    fake.resetCalls();
    await fetch(app.baseUrl + '/check/now', { method: 'POST', headers: { Authorization: 'Bearer ' + INTERNAL_SECRET } });
    const preview = await waitFor('cancel preview', async () => callsOf(fake, 'sendMessage').find((call) => call.body.text && call.body.text.includes('Черновик TAINA')));
    await postWebhook(app, callback(20, 'cancel:' + today, { messageId: preview.messageId }));
    await waitFor('handoff cancelled', async () => readJson(pendingFile).status === 'cancelled');
    await sleep(250);
    assert.equal(callsOf(fake, 'sendMessage').filter((call) => call.body.text && call.body.text.includes('ТЕКСТ СОГЛАСОВАН')).length, 0);
    assert.equal(callsOf(fake, 'sendMessage').filter((call) => call.body.text && call.body.text.includes('отменён')).length, 1);
    await postWebhook(app, callback(21, 'approve:' + today, { messageId: preview.messageId }));
    await sleep(300);
    assert.equal(readJson(pendingFile).status, 'cancelled');
    console.log('OK: E2E handoff cancel: отмена не передаёт текст и не отменяется обратно');
  } finally {
    await app.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function autopostEnv(dir, fake, extra = {}) {
  const data = path.join(dir, 'data');
  fs.mkdirSync(path.join(data, 'media'), { recursive: true });
  fs.writeFileSync(path.join(data, 'media', 'unused.txt'), 'x');
  return {
    PERSISTENT_DATA_DIR: data,
    PENDING_FILE: path.join(data, 'pending.json'),
    AUTOPOST_PLAN_FILE: path.join(data, 'content-plan.json'),
    AUTOPOST_MEDIA_DIR: path.join(data, 'media'),
    AUTOPOST_LOG: path.join(data, 'autopost-log.jsonl'),
    ENABLE_AUTOPOST: 'true',
    AUTOPOST_DRY_RUN: 'false',
    AUTOPOST_REQUIRE_APPROVAL: 'true',
    TELEGRAM_API_BASE: fake.url + '/tg',
    VK_API_BASE: fake.url + '/vk',
    ...extra,
  };
}

function writeAutopostPlan(file, post) {
  writeJson(file, {
    timezone: 'Europe/Moscow',
    posts: [{
      id: post.id || 'e2e-post',
      publishAt: new Date(Date.now() - 120000).toISOString(),
      channels: post.channels || ['telegram', 'vk'],
      text: post.text || 'E2E автопост',
      media: post.media || [],
      status: 'approved',
    }],
  });
}

async function fetchPreview(app, fake) {
  fake.resetCalls();
  const response = await fetch(app.baseUrl + '/autopost/run', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + INTERNAL_SECRET },
  });
  assert.equal(response.status, 200);
  return response;
}

async function runAutopostApproveCycle({ fake, index }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-e2e-auto-'));
  const env = autopostEnv(dir, fake);
  const postId = 'e2e-auto-' + index + '-' + Date.now();
  writeAutopostPlan(env.AUTOPOST_PLAN_FILE, { id: postId, text: 'E2E автопост #' + index });
  const app = await startApp(env);
  try {
    assert.equal((await fetch(app.baseUrl + '/ready')).status, 200);
    await fetchPreview(app, fake);
    const preview = await waitFor('autopost preview', async () => previewCalls(fake)[0]);
    const planAfterPreview = readJson(env.AUTOPOST_PLAN_FILE);
    assert.equal(planAfterPreview.posts[0].status, 'awaiting_approval');
    assert.equal(planAfterPreview.posts[0].preview.messageId, preview.messageId);

    // Чужие кнопки не публикуют.
    fake.setDelay(400);
    await postWebhook(app, callback(40, 'ap:pub:' + postId, { userId: '111', messageId: preview.messageId }));
    await postWebhook(app, callback(41, 'ap:pub:' + postId, { messageId: preview.messageId + 1 }));
    await postWebhook(app, callback(42, 'ap:pub:' + postId, { chatType: 'group', messageId: preview.messageId }));
    await sleep(300);
    assert.equal(callsOf(fake, 'wall.post').length, 0);
    assert.equal(callsOf(fake, 'sendMessage').filter((call) => call.body.chat_id === '@e2e_channel').length, 0);

    const before = fake.calls.length;
    const response = await postWebhook(app, callback(50, 'ap:pub:' + postId, { messageId: preview.messageId }));
    assert.equal(response.status, 200);
    assert.ok(response.elapsed < 1500, 'webhook должен отвечать сразу, не дожидаясь публикации');
    const published = await waitFor('autopost published', async () => readJson(env.AUTOPOST_PLAN_FILE).posts[0].status === 'published', 15000).catch((error) => {
      console.error('AUTOPOST DEBUG plan=', JSON.stringify(readJson(env.AUTOPOST_PLAN_FILE).posts[0]));
      console.error('AUTOPOST DEBUG calls=', fake.calls.map((call) => call.methodName || call.path).join(','));
      console.error('AUTOPOST DEBUG app output:\n' + app.output());
      throw error;
    });
    assert.equal(published, true);
    const plan = readJson(env.AUTOPOST_PLAN_FILE).posts[0];
    assert.ok(plan.operationId && typeof plan.operationId === 'string');
    assert.equal(plan.partial, false);
    assert.ok(plan.results.telegram && plan.results.telegram.messageId > 0);
    assert.ok(plan.results.vk && plan.results.vk.postId > 0);
    const channelCalls = callsOf(fake, 'sendMessage').filter((call) => call.body.chat_id === '@e2e_channel');
    assert.equal(channelCalls.length, 1);
    assert.equal(callsOf(fake, 'wall.post').length, 1);
    const ack = callsOf(fake, 'answerCallbackQuery').find((call) => call.body && call.body.callback_query_id === 'cb-50');
    assert.ok(ack && ack.at <= channelCalls[0].at, 'callback подтверждается до публикации в канал');
    const edited = await waitFor('preview shows published', async () => callsOf(fake, 'editMessageText').find((call) => call.body && call.body.text && call.body.text.includes('Опубликовано')));
    assert.ok(edited.body.message_id === preview.messageId || edited.body.message_id === preview.messageId);
    assert.ok(fake.calls.length >= before);

    // Повторное нажатие и повторный /autopost/run не публикуют второй раз.
    await postWebhook(app, callback(51, 'ap:pub:' + postId, { messageId: preview.messageId, callbackId: 'cb-repeat-pub' }));
    await fetch(app.baseUrl + '/autopost/run', { method: 'POST', headers: { Authorization: 'Bearer ' + INTERNAL_SECRET } });
    await sleep(500);
    assert.equal(callsOf(fake, 'sendMessage').filter((call) => call.body.chat_id === '@e2e_channel').length, 1);
    assert.equal(callsOf(fake, 'wall.post').length, 1);
    fake.setDelay(0);

    // Перезапуск не публикует повторно.
    await app.stop();
    const restarted = await startApp(env);
    await sleep(400);
    assert.equal(readJson(env.AUTOPOST_PLAN_FILE).posts[0].status, 'published');
    assert.equal(callsOf(fake, 'sendMessage').filter((call) => call.body.chat_id === '@e2e_channel').length, 1);
    await restarted.stop();
    console.log('OK: E2E autopost #' + index + ': preview → owner checks → immediate ack → Telegram+VK → no double publish → restart');
  } finally {
    await app.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function runAutopostCancelCycle({ fake }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-e2e-auto-cancel-'));
  const env = autopostEnv(dir, fake);
  const postId = 'e2e-cancel-' + Date.now();
  writeAutopostPlan(env.AUTOPOST_PLAN_FILE, { id: postId, text: 'E2E отмена автопоста' });
  const app = await startApp(env);
  try {
    await fetchPreview(app, fake);
    const preview = await waitFor('cancel preview', async () => previewCalls(fake)[0]);
    await postWebhook(app, callback(60, 'ap:cancel:' + postId, { messageId: preview.messageId }));
    await waitFor('autopost cancelled', async () => readJson(env.AUTOPOST_PLAN_FILE).posts[0].status === 'cancelled');
    await waitFor('cancel preview edited', async () => callsOf(fake, 'editMessageText').find((call) => call.body.text && call.body.text.includes('Отменено')));
    await sleep(250);
    assert.equal(callsOf(fake, 'sendMessage').filter((call) => call.body.chat_id === '@e2e_channel').length, 0);
    assert.equal(callsOf(fake, 'wall.post').length, 0);
    await postWebhook(app, callback(61, 'ap:pub:' + postId, { messageId: preview.messageId }));
    await sleep(300);
    assert.equal(readJson(env.AUTOPOST_PLAN_FILE).posts[0].status, 'cancelled');
    console.log('OK: E2E autopost cancel: отмена не публикует и необратима кнопкой «Опубликовать»');
  } finally {
    await app.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function runAutopostPartialCycle({ fake }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-e2e-auto-partial-'));
  const env = autopostEnv(dir, fake);
  const postId = 'e2e-partial-' + Date.now();
  writeAutopostPlan(env.AUTOPOST_PLAN_FILE, { id: postId, text: 'E2E частичная ошибка', channels: ['telegram', 'vk'] });
  const app = await startApp(env);
  try {
    await fetchPreview(app, fake);
    const preview = await waitFor('partial preview', async () => previewCalls(fake)[0]);
    fake.setVkFail(true);
    await postWebhook(app, callback(70, 'ap:pub:' + postId, { messageId: preview.messageId }));
    await waitFor('partial failed state', async () => readJson(env.AUTOPOST_PLAN_FILE).posts[0].status === 'failed');
    const plan = readJson(env.AUTOPOST_PLAN_FILE).posts[0];
    assert.equal(plan.partial, true);
    assert.ok(plan.results.telegram && plan.results.telegram.messageId > 0);
    assert.match(plan.errors.join(' '), /vk:/);
    assert.equal(callsOf(fake, 'sendMessage').filter((call) => call.body.chat_id === '@e2e_channel').length, 1);
    assert.equal(callsOf(fake, 'wall.post').length, 1);
    fake.setVkFail(false);

    // Повторная кнопка не перепубликовывает Telegram.
    await postWebhook(app, callback(71, 'ap:pub:' + postId, { messageId: preview.messageId }));
    await sleep(350);
    assert.equal(callsOf(fake, 'sendMessage').filter((call) => call.body.chat_id === '@e2e_channel').length, 1);
    console.log('OK: E2E autopost partial: Telegram вышел, VK упал → failed с результатами, без повтора');
  } finally {
    await app.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function runAutopostRecoveryCycle({ fake }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-e2e-auto-recover-'));
  const env = autopostEnv(dir, fake);
  const postId = 'e2e-recover-' + Date.now();
  writeAutopostPlan(env.AUTOPOST_PLAN_FILE, { id: postId, text: 'E2E прерванная публикация', channels: ['telegram'] });
  let app = await startApp(env);
  try {
    await fetchPreview(app, fake);
    const preview = await waitFor('recovery preview', async () => previewCalls(fake)[0]);
    fake.setDelay(3000);
    await postWebhook(app, callback(80, 'ap:pub:' + postId, { messageId: preview.messageId }));
    await waitFor('publishing intent persisted', async () => readJson(env.AUTOPOST_PLAN_FILE).posts[0].status === 'publishing');
    await app.stop({ force: true });
    fake.setDelay(0);
    const before = callsOf(fake, 'sendMessage').filter((call) => call.body.chat_id === '@e2e_channel').length;
    app = await startApp(env);
    await waitFor('recovered to needs_review', async () => readJson(env.AUTOPOST_PLAN_FILE).posts[0].status === 'needs_review', 10000);
    await sleep(400);
    const after = callsOf(fake, 'sendMessage').filter((call) => call.body.chat_id === '@e2e_channel').length;
    assert.equal(after, before, 'автоповтор после рестарта запрещён');
    await postWebhook(app, callback(81, 'ap:pub:' + postId, { messageId: preview.messageId }));
    await sleep(300);
    assert.equal(readJson(env.AUTOPOST_PLAN_FILE).posts[0].status, 'needs_review');
    assert.equal(callsOf(fake, 'wall.post').length, 0);
    console.log('OK: E2E autopost recovery: падение во время публикации → needs_review, автоповтора нет');
  } finally {
    await app.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function runPollingCycle({ fake }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-e2e-polling-'));
  const env = autopostEnv(dir, fake, { TELEGRAM_POLLING: 'true' });
  const postId = 'e2e-poll-' + Date.now();
  writeAutopostPlan(env.AUTOPOST_PLAN_FILE, { id: postId, text: 'E2E polling', channels: ['telegram'] });
  fake.setWebhookUrl('');
  const app = await startApp(env);
  try {
    assert.equal((await fetch(app.baseUrl + '/ready')).status, 200);
    await fetchPreview(app, fake);
    const preview = await waitFor('polling preview', async () => previewCalls(fake)[0]);
    const webhook = await postWebhook(app, callback(90, 'ap:pub:' + postId, { messageId: preview.messageId }));
    assert.equal(webhook.status, 409, 'webhook-маршрут должен быть выключен в polling-режиме');
    fake.pushUpdate(callback(91, 'ap:pub:' + postId, { messageId: preview.messageId, callbackId: 'cb-poll' }));
    await waitFor('polling published', async () => readJson(env.AUTOPOST_PLAN_FILE).posts[0].status === 'published', 15000).catch((error) => {
      console.error('POLLING DEBUG plan=', JSON.stringify(readJson(env.AUTOPOST_PLAN_FILE).posts[0]));
      console.error('POLLING DEBUG getUpdates=', callsOf(fake, 'getUpdates').length, 'answers=', callsOf(fake, 'answerCallbackQuery').length, 'webhook=', callsOf(fake, 'getWebhookInfo').length);
      console.error('POLLING DEBUG app output:\n' + app.output());
      throw error;
    });
    assert.equal(callsOf(fake, 'getUpdates').length >= 1, true);
    assert.equal(callsOf(fake, 'deleteWebhook').length, 0, 'polling не должен сам удалять webhook');
    console.log('OK: E2E polling: callback обработан через getUpdates, webhook-маршрут закрыт, webhook не удалялся');
  } finally {
    await app.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function runPollingRefusalCycle({ fake }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-e2e-polling-refuse-'));
  const env = autopostEnv(dir, fake, { TELEGRAM_POLLING: 'true' });
  writeAutopostPlan(env.AUTOPOST_PLAN_FILE, { id: 'e2e-refuse-' + Date.now(), text: 'E2E polling refuse', channels: ['telegram'] });
  fake.setWebhookUrl('https://example.invalid/active-webhook');
  fake.resetCalls();
  const app = await startApp(env);
  try {
    await sleep(700);
    assert.equal(callsOf(fake, 'getUpdates').length, 0, 'polling не стартует при активном webhook');
    assert.equal(callsOf(fake, 'deleteWebhook').length, 0, 'webhook не удаляется без явного разрешения');
  } finally {
    await app.stop();
    fake.setWebhookUrl('');
    fs.rmSync(dir, { recursive: true, force: true });
    console.log('OK: polling refusal: активный webhook не перехватывается и не удаляется');
  }
}

async function main() {
  const fake = await startFakeServices();
  try {
    await runHandoffCycle({ fake, index: 1 });
    await runHandoffCancelCycle({ fake });
    for (const index of [1, 2, 3]) {
      await runAutopostApproveCycle({ fake, index });
    }
    await runAutopostCancelCycle({ fake });
    await runAutopostPartialCycle({ fake });
    await runAutopostRecoveryCycle({ fake });
    await runPollingCycle({ fake });
    await runPollingRefusalCycle({ fake });
    console.log('\nAll HTTP-level E2E checks passed (local fake Telegram/VK; not a production integration test).');
  } finally {
    await fake.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
