const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validatePlan, savePlan, loadPlan, findDuePosts } = require('../src/autoposter/plan');
const { publishTelegram, publishVk } = require('../src/autoposter/publish');
const { publishPost, approvePost, cancelPost, recoverAutopost } = require('../src/autoposter/run');
const { parseAutopostCallbackData, statusLineForPublish } = require('../src/autoposter/callbacks');
const { acquireInstanceLock } = require('../src/instance-lock');
const { redactSecrets, fetchWithTimeout } = require('../src/http');

function tempWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-reliability-'));
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'media', 'one.png'), Buffer.from([137, 80, 78, 71]));
  fs.writeFileSync(path.join(dir, 'media', 'two.png'), Buffer.from([137, 80, 78, 71]));
  return dir;
}

async function main() {
  // 1. План: явный часовой пояс, безопасный id, лимит медиа, атомарная запись.
  {
    const base = { id: 'p1', publishAt: '2026-12-11T10:00:00+03:00', channels: ['telegram'], text: 'Текст', media: [], status: 'approved' };
    assert.equal(validatePlan({ posts: [base] }, '/tmp').posts.length, 1);
    assert.throws(() => validatePlan({ posts: [{ ...base, publishAt: '2026-12-11T10:00:00' }] }, '/tmp'), /неверная дата/);
    assert.throws(() => validatePlan({ posts: [{ ...base, id: 'bad:id' }] }, '/tmp'), /id может содержать/);
    assert.throws(() => validatePlan({ timezone: 'Mars/Olympus', posts: [base] }, '/tmp'), /часовой пояс/);
    assert.throws(() => validatePlan({ posts: [{ ...base, media: Array.from({ length: 11 }, (_, i) => 'one-' + i + '.png') }] }, '/tmp'), /больше 10/);
    assert.throws(() => validatePlan({ posts: [{ ...base, text: 'x'.repeat(2001) }] }, '/tmp'), /длиннее 2000/);

    const dir = tempWorkspace();
    const file = path.join(dir, 'plan.json');
    savePlan(file, { timezone: 'Europe/Moscow', posts: [base] });
    const loaded = loadPlan(file, path.join(dir, 'media'));
    assert.equal(loaded.posts[0].id, 'p1');
    assert.equal(loaded.posts[0].publishAt, '2026-12-11T07:00:00.000Z');
    assert.deepEqual(fs.readdirSync(dir).filter((name) => name.includes('.tmp')), []);
    fs.writeFileSync(file, '{broken');
    assert.throws(() => loadPlan(file, path.join(dir, 'media')), /JSON|Unexpected/);
    console.log('OK: план требует явный TZ, безопасный id, лимит медиа и пишется атомарно');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 2. Сетевые ошибки: один запрос, без токена в тексте ошибки.
  {
    const dir = tempWorkspace();
    const post = { id: 'net', publishAt: '2026-12-11T10:00:00+03:00', channels: ['telegram'], text: 'Текст', media: [] };
    let attempts = 0;
    const token = '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
    await assert.rejects(
      publishTelegram({
        token,
        chatId: '-100',
        post,
        mediaDir: path.join(dir, 'media'),
        apiBase: 'https://api.telegram.org',
        fetchImpl: async () => {
          attempts += 1;
          throw new Error('connect failed for https://api.telegram.org/bot' + token + '/sendMessage');
        },
      }),
      (error) => {
        assert.match(error.message, /Telegram sendMessage/);
        assert.ok(!error.message.includes(token));
        assert.ok(!error.message.includes('ABCDEFGH'));
        return true;
      },
    );
    assert.equal(attempts, 1, 'отправка сообщения не повторяется автоматически');
    assert.ok(!redactSecrets('bot' + token + ' https://x/?access_token=secret').includes('ABCDEFGH'));
    console.log('OK: сетевая ошибка Telegram не раскрывает токен и не ретраится');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 3. Telegram: фото и альбом.
  {
    const dir = tempWorkspace();
    const mediaDir = path.join(dir, 'media');
    const calls = [];
    const fakeFetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes('/sendMediaGroup')) {
        return { json: async () => ({ ok: true, result: [{ message_id: 701 }, { message_id: 702 }] }) };
      }
      return { json: async () => ({ ok: true, result: { message_id: 700 } }) };
    };
    const photoResult = await publishTelegram({
      token: 't', chatId: '-100', post: { text: 'Фото', media: ['one.png'] }, mediaDir, fetchImpl: fakeFetch,
    });
    assert.equal(photoResult.kind, 'photo');
    assert.equal(photoResult.messageId, 700);
    assert.ok(calls.some((url) => url.includes('/sendPhoto')));

    calls.length = 0;
    const albumResult = await publishTelegram({
      token: 't', chatId: '-100', post: { text: 'Альбом', media: ['one.png', 'two.png'] }, mediaDir, fetchImpl: fakeFetch,
    });
    assert.equal(albumResult.kind, 'album');
    assert.equal(albumResult.messageId, 701);
    assert.ok(calls.some((url) => url.includes('/sendMediaGroup')));
    console.log('OK: Telegram отправляет одно фото и альбом');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 4. VK: фото с пользовательским токеном и ошибка VK без утечки токена.
  {
    const dir = tempWorkspace();
    const mediaDir = path.join(dir, 'media');
    const calls = [];
    const fakeFetch = async (url, options = {}) => {
      calls.push({ url: String(url), options });
      if (String(url).includes('photos.getWallUploadServer')) {
        return { json: async () => ({ response: { upload_url: 'https://upload.example/photo' } }) };
      }
      if (String(url).includes('upload.example')) {
        return { json: async () => ({ server: 1, photo: '[]', hash: 'h' }) };
      }
      if (String(url).includes('photos.saveWallPhoto')) {
        return { json: async () => ({ response: [{ owner_id: -1, id: 77 }] }) };
      }
      return { json: async () => ({ response: { post_id: 55 } }) };
    };
    const result = await publishVk({
      token: 'group-token',
      userToken: 'user-token',
      groupId: '1',
      post: { text: 'VK фото', media: ['one.png'] },
      mediaDir,
      fetchImpl: fakeFetch,
      apiBase: 'https://api.vk.com/method',
    });
    assert.equal(result.postId, 55);
    assert.equal(result.attachments, 1);
    assert.equal(result.mediaSkipped, false);
    const wallCall = calls.find((call) => call.url.includes('/wall.post'));
    assert.ok(wallCall.options.body.toString().includes('photo-1_77'));
    await assert.rejects(
      publishVk({
        token: 'group-token', userToken: 'user-token', groupId: '1',
        post: { text: 'VK', media: [] }, mediaDir,
        apiBase: 'https://api.vk.com/method',
        fetchImpl: async () => { throw new Error('VK failed for access_token=secret-user-token'); },
      }),
      (error) => {
        assert.ok(!error.message.includes('secret-user-token'));
        return true;
      },
    );
    console.log('OK: VK загружает фото с user token; ошибка VK не раскрывает токен');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 5. Параллельное подтверждение: одна публикация, один operationId.
  {
    const dir = tempWorkspace();
    const planFile = path.join(dir, 'plan.json');
    const logFile = path.join(dir, 'log.jsonl');
    fs.writeFileSync(planFile, JSON.stringify({
      posts: [{ id: 'double', publishAt: '2026-12-11T10:00:00+03:00', channels: ['telegram'], text: 'Один раз', media: [], status: 'awaiting_approval' }],
    }));
    let sends = 0;
    const fakeFetch = async (url) => {
      if (String(url).includes('/sendMessage')) {
        sends += 1;
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
      return { json: async () => ({ ok: true, result: { message_id: 900 } }) };
    };
    const options = {
      planFile, mediaDir: path.join(dir, 'media'), logFile, postId: 'double',
      telegram: { token: 't', chatId: '-100' }, fetchImpl: fakeFetch,
    };
    const results = await Promise.allSettled([approvePost(options), approvePost(options)]);
    assert.equal(results.filter((item) => item.status === 'fulfilled').length, 1);
    assert.equal(results.filter((item) => item.status === 'rejected').length, 1);
    assert.equal(sends, 1, 'второе нажатие не должно публиковать повторно');
    const saved = JSON.parse(fs.readFileSync(planFile, 'utf8')).posts[0];
    assert.equal(saved.status, 'published');
    assert.ok(saved.operationId && /^[0-9a-f-]{36}$/.test(saved.operationId));
    fs.rmSync(dir, { recursive: true, force: true });
    console.log('OK: параллельные approve публикуют один раз, operationId уникален');
  }

  // 6. Восстановление: publishing → needs_review, approve/cancel запрещены.
  {
    const dir = tempWorkspace();
    const planFile = path.join(dir, 'plan.json');
    fs.writeFileSync(planFile, JSON.stringify({
      posts: [{
        id: 'recover', publishAt: '2026-12-11T10:00:00+03:00', channels: ['telegram', 'vk'], text: 'Прервано', media: [],
        status: 'publishing', operationId: '11111111-1111-4111-8111-111111111111',
        results: { telegram: { messageId: 1 } },
      }],
    }));
    const result = await recoverAutopost({ planFile, mediaDir: path.join(dir, 'media'), logFile: path.join(dir, 'log.jsonl') });
    assert.equal(result.recovered.length, 1);
    let saved = JSON.parse(fs.readFileSync(planFile, 'utf8')).posts[0];
    assert.equal(saved.status, 'needs_review');
    assert.equal(saved.operationId, '11111111-1111-4111-8111-111111111111');
    assert.equal(saved.lastErrorCode, 'PROCESS_RESTART_DURING_PUBLISHING');
    assert.equal(result.recovered[0].operationId, saved.operationId);
    await assert.rejects(approvePost({ planFile, mediaDir: path.join(dir, 'media'), logFile: path.join(dir, 'log.jsonl'), postId: 'recover', telegram: { token: 't', chatId: '1' }, fetchImpl: async () => ({ json: async () => ({ ok: true }) }) }), /needs_review/);
    await assert.rejects(cancelPost({ planFile, mediaDir: path.join(dir, 'media'), logFile: path.join(dir, 'log.jsonl'), postId: 'recover' }), /needs_review/);
    fs.rmSync(dir, { recursive: true, force: true });
    console.log('OK: прерванная публикация → needs_review, повторные действия запрещены');
  }

  // 7. Single-instance lock.
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-lock-'));
    const first = acquireInstanceLock(dir, { logger: { warn() {}, error() {} } });
    assert.throws(() => acquireInstanceLock(dir, { logger: { warn() {}, error() {} } }), /Another TAINA SMM instance/);
    first.release();
    const second = acquireInstanceLock(dir, { logger: { warn() {}, error() {} } });
    second.release();
    // Устаревший lock (другой host) заменяется.
    fs.writeFileSync(path.join(dir, '.taina-smm.lock'), JSON.stringify({ pid: 999999, hostname: 'other-container', startedAt: new Date().toISOString() }));
    const third = acquireInstanceLock(dir, { logger: { warn() {}, error() {} } });
    third.release();
    fs.rmSync(dir, { recursive: true, force: true });
    console.log('OK: single-instance lock блокирует второй процесс и переживает устаревший lock');
  }

  // 8. Callback-разбор и безопасные статусы.
  {
    assert.deepEqual(parseAutopostCallbackData('ap:pub:p1'), { action: 'pub', postId: 'p1' });
    assert.deepEqual(parseAutopostCallbackData('ap:cancel:2026-12-11-vk'), { action: 'cancel', postId: '2026-12-11-vk' });
    assert.equal(parseAutopostCallbackData('ap:pub:' + 'x'.repeat(50)), null);
    assert.equal(parseAutopostCallbackData('ap:delete:p1'), null);
    const partial = statusLineForPublish({ status: 'failed', partial: true, results: { telegram: { messageId: 1 } }, errors: ['vk: VK is temporarily unavailable'] });
    assert.match(partial, /частично/);
    assert.match(partial, /VK/);
    assert.ok(!statusLineForPublish({ status: 'failed', errors: ['access_token=secret'] }).includes('secret'));
    console.log('OK: callback_data и статусы безопасны и валидируются');
  }

  // 9. fetchWithTimeout: таймаут без URL/токена.
  {
    await assert.rejects(
      fetchWithTimeout('https://api.telegram.org/bot123:secret/sendMessage', {}, {
        timeoutMs: 30,
        label: 'Telegram test',
        fetchImpl: async () => { await new Promise((resolve) => setTimeout(resolve, 200)); },
      }),
      (error) => {
        assert.equal(error.code, 'HTTP_TIMEOUT');
        assert.ok(!error.message.includes('secret'));
        return true;
      },
    );
    console.log('OK: fetchWithTimeout ограничивает ожидание и не светит URL');
  }

  // 10. Частичная ошибка в publishPost: Telegram успешен, VK — нет.
  {
    const dir = tempWorkspace();
    const plan = { posts: [{ id: 'partial', channels: ['telegram', 'vk'], text: 'Текст', media: [], status: 'publishing', results: {} }] };
    const calls = [];
    const fakeFetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes('/wall.post')) return { json: async () => ({ error: { error_msg: 'VK down' } }) };
      return { json: async () => ({ ok: true, result: { message_id: 10 } }) };
    };
    const result = await publishPost(plan, plan.posts[0], {
      telegram: { token: 't', chatId: '-100' }, vk: { token: 'v', groupId: '1' },
      mediaDir: path.join(dir, 'media'), fetchImpl: fakeFetch, logFile: path.join(dir, 'log.jsonl'),
    });
    assert.equal(result.status, 'failed');
    assert.equal(result.partial, true);
    assert.equal(plan.posts[0].status, 'failed');
    assert.ok(plan.posts[0].results.telegram);
    assert.match(plan.posts[0].errors.join(' '), /vk:/);
    assert.equal(calls.filter((url) => url.includes('sendMessage')).length, 1);
    fs.rmSync(dir, { recursive: true, force: true });
    console.log('OK: publishPost сохраняет частичный успех и не публикует повторно');
  }

  // 11. CLI ручного разрешения needs_review: только с note и без автоповтора.
  {
    const { execFileSync } = require('node:child_process');
    const dir = tempWorkspace();
    const planFile = path.join(dir, 'plan.json');
    const mediaDir = path.join(dir, 'media');
    const logFile = path.join(dir, 'autopost-log.jsonl');
    fs.writeFileSync(planFile, JSON.stringify({
      posts: [{
        id: 'manual', publishAt: '2026-12-11T10:00:00+03:00', channels: ['telegram'], text: 'Ручной разбор',
        media: [], status: 'needs_review', operationId: '22222222-2222-4222-8222-222222222222',
        results: {}, lastErrorCode: 'PROCESS_RESTART_DURING_PUBLISHING',
      }],
    }));
    const env = { ...process.env, AUTOPOST_PLAN_FILE: planFile, AUTOPOST_MEDIA_DIR: mediaDir, AUTOPOST_LOG: logFile };
    const script = path.join(__dirname, '..', 'scripts', 'resolve-autopost.js');
    const status = execFileSync(process.execPath, [script, 'status'], { env, encoding: 'utf8' });
    assert.match(status, /manual/);
    assert.match(status, /needs_review/);

    let failedWithoutNote = false;
    try {
      execFileSync(process.execPath, [script, 'resolve', '--post-id=manual', '--decision=failed'], { env, encoding: 'utf8', stdio: 'pipe' });
    } catch {
      failedWithoutNote = true;
    }
    assert.equal(failedWithoutNote, true, 'resolve требует --note');

    let failedRetry = false;
    try {
      execFileSync(process.execPath, [script, 'resolve', '--post-id=manual', '--decision=approved', '--note=retry'], { env, encoding: 'utf8', stdio: 'pipe' });
    } catch {
      failedRetry = true;
    }
    assert.equal(failedRetry, true, 'автоповтор через CLI запрещён');

    execFileSync(process.execPath, [script, 'resolve', '--post-id=manual', '--decision=failed', '--note=проверено вручную: не вышло'], { env, encoding: 'utf8' });
    const saved = JSON.parse(fs.readFileSync(planFile, 'utf8')).posts[0];
    assert.equal(saved.status, 'failed');
    assert.equal(saved.resolution, 'failed');
    assert.match(saved.resolutionNote, /проверено вручную/);
    assert.match(fs.readFileSync(logFile, 'utf8'), /manual_resolution/);
    fs.rmSync(dir, { recursive: true, force: true });
    console.log('OK: resolve-autopost требует note, запрещает retry и фиксирует решение');
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
