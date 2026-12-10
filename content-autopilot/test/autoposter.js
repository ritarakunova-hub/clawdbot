const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { validatePlan, findDuePosts, setPostStatus } = require('../src/autoposter/plan');
const { runDue } = require('../src/autoposter/run');

function tempWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taina-autopost-'));
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'media', 'one.png'), Buffer.from([137, 80, 78, 71]));
  return dir;
}

async function main() {
  // 1. Валидация плана.
  {
    const plan = {
      posts: [{ id: 'p1', publishAt: '2026-12-11T10:00:00+03:00', channels: ['telegram'], text: 'Текст', media: ['one.png'], status: 'approved' }],
    };
    const valid = validatePlan(plan, '/tmp/media');
    assert.equal(valid.posts.length, 1);
    assert.equal(valid.posts[0].media[0], 'one.png');

    assert.throws(() => validatePlan({ posts: [{ ...plan.posts[0], channels: ['instagram'] }] }, '/tmp'), /неизвестный канал/);
    assert.throws(() => validatePlan({ posts: [{ ...plan.posts[0], text: '  ' }] }, '/tmp'), /пустой текст/);
    assert.throws(() => validatePlan({ posts: [plan.posts[0], { ...plan.posts[0] }] }, '/tmp'), /Повторяющийся id/);
    assert.throws(() => validatePlan({ posts: [{ ...plan.posts[0], media: ['../secret.txt'] }] }, '/tmp'), /вне каталога/);
    console.log('OK: план валидируется, опасные пути и каналы отклоняются');
  }

  // 2. Выбор постов к публикации.
  {
    const now = new Date('2026-12-11T10:05:00+03:00');
    const plan = {
      posts: [
        { id: 'due', publishAt: '2026-12-11T10:00:00+03:00', status: 'approved' },
        { id: 'draft', publishAt: '2026-12-11T10:00:00+03:00', status: 'draft' },
        { id: 'future', publishAt: '2026-12-11T12:00:00+03:00', status: 'approved' },
        { id: 'old', publishAt: '2026-12-01T10:00:00+03:00', status: 'approved' },
      ],
    };
    const due = findDuePosts(plan, now);
    assert.deepEqual(due.map((post) => post.id), ['due']);
    console.log('OK: к публикации попадают только одобренные и timely посты');
  }

  // 3. Успешная публикация в Telegram с фейковым fetch.
  {
    const dir = tempWorkspace();
    const planFile = path.join(dir, 'plan.json');
    const logFile = path.join(dir, 'log.jsonl');
    fs.writeFileSync(
      planFile,
      JSON.stringify({
        posts: [
          {
            id: 'p1',
            publishAt: '2026-12-11T10:00:00+03:00',
            channels: ['telegram'],
            text: 'Тестовый пост',
            media: [],
            status: 'approved',
          },
        ],
      }),
    );
    const calls = [];
    const fakeFetch = async (url, options) => {
      calls.push(String(url));
      return {
        json: async () => ({ ok: true, result: { message_id: 42 } }),
      };
    };
    const report = await runDue({
      planFile,
      mediaDir: path.join(dir, 'media'),
      logFile,
      telegram: { token: 't', chatId: '-100' },
      now: new Date('2026-12-11T10:01:00+03:00'),
      fetchImpl: fakeFetch,
    });
    assert.equal(report.published, 1);
    const saved = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    assert.equal(saved.posts[0].status, 'published');
    assert.equal(saved.posts[0].results.telegram.messageId, 42);
    assert.match(fs.readFileSync(logFile, 'utf8'), /"action":"published"/);
    console.log('OK: публикация отмечает пост опубликованным и пишет лог');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 4. Ошибка публикации не роняет планировщик.
  {
    const dir = tempWorkspace();
    const planFile = path.join(dir, 'plan.json');
    fs.writeFileSync(
      planFile,
      JSON.stringify({
        posts: [
          { id: 'bad', publishAt: '2026-12-11T10:00:00+03:00', channels: ['telegram'], text: 'X', media: [], status: 'approved' },
        ],
      }),
    );
    const report = await runDue({
      planFile,
      mediaDir: path.join(dir, 'media'),
      logFile: path.join(dir, 'log.jsonl'),
      telegram: { token: '', chatId: '' },
      now: new Date('2026-12-11T10:01:00+03:00'),
      fetchImpl: async () => ({ json: async () => ({ ok: false, description: 'no token' }) }),
    });
    assert.equal(report.failed, 1);
    const saved = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    assert.equal(saved.posts[0].status, 'failed');
    assert.match(saved.posts[0].error, /Telegram/);
    console.log('OK: ошибка помечает пост failed и не выбрасывает исключение');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 5. Dry-run ничего не публикует.
  {
    const dir = tempWorkspace();
    const planFile = path.join(dir, 'plan.json');
    fs.writeFileSync(
      planFile,
      JSON.stringify({
        posts: [
          { id: 'dry', publishAt: '2026-12-11T10:00:00+03:00', channels: ['telegram'], text: 'X', media: [], status: 'approved' },
        ],
      }),
    );
    let called = false;
    const report = await runDue({
      planFile,
      mediaDir: path.join(dir, 'media'),
      logFile: path.join(dir, 'log.jsonl'),
      telegram: { token: 't', chatId: '1' },
      now: new Date('2026-12-11T10:01:00+03:00'),
      dryRun: true,
      fetchImpl: async () => {
        called = true;
        return { json: async () => ({ ok: true }) };
      },
    });
    assert.equal(report.skipped, 1);
    assert.equal(called, false);
    const saved = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    assert.equal(saved.posts[0].status, 'approved');
    console.log('OK: dry-run не трогает статусы и не вызывает сеть');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 6. Ручная смена статуса.
  {
    const plan = { posts: [{ id: 'x', status: 'draft' }] };
    setPostStatus(plan, 'x', 'cancelled');
    assert.equal(plan.posts[0].status, 'cancelled');
    assert.throws(() => setPostStatus(plan, 'x', 'weird'), /Неизвестный статус/);
    console.log('OK: статус меняется только на допустимый');
  }

  // 7. VK с фото без пользовательского токена — понятная ошибка.
  {
    const dir = tempWorkspace();
    const planFile = path.join(dir, 'plan.json');
    fs.writeFileSync(
      planFile,
      JSON.stringify({
        posts: [
          {
            id: 'vk-photo',
            publishAt: '2026-12-11T10:00:00+03:00',
            channels: ['vk'],
            text: 'С фото',
            media: ['one.png'],
            status: 'approved',
          },
        ],
      }),
    );
    const report = await runDue({
      planFile,
      mediaDir: path.join(dir, 'media'),
      logFile: path.join(dir, 'log.jsonl'),
      vk: { token: 'group-token', groupId: '1' },
      now: new Date('2026-12-11T10:01:00+03:00'),
      fetchImpl: async () => ({ json: async () => ({ response: { post_id: 5 } }) }),
    });
    assert.equal(report.published, 1);
    const saved = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    assert.equal(saved.posts[0].status, 'published');
    assert.equal(saved.posts[0].results.vk.mediaSkipped, true);
    console.log('OK: фото в VK без пользовательского токена — пост выходит текстом, медиа пропущено');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 8. Режим подтверждения: превью, ожидание, позднее одобрение, отмена.
  {
    const { approvePost, cancelPost } = require('../src/autoposter/run');
    const dir = tempWorkspace();
    const planFile = path.join(dir, 'plan.json');
    const logFile = path.join(dir, 'log.jsonl');
    const makePlan = () => ({
      posts: [
        {
          id: 'ap-1',
          publishAt: '2026-12-11T10:00:00+03:00',
          channels: ['telegram'],
          text: 'На согласование',
          media: [],
          status: 'approved',
        },
      ],
    });
    fs.writeFileSync(planFile, JSON.stringify(makePlan()));

    let calls = 0;
    const previewFetch = async (url) => {
      calls += 1;
      return { json: async () => ({ ok: true, result: { message_id: 777 } }) };
    };
    const base = {
      planFile,
      mediaDir: path.join(dir, 'media'),
      logFile,
      telegram: { token: 't', chatId: '-100', ownerChat: '42' },
      now: new Date('2026-12-11T10:01:00+03:00'),
      fetchImpl: previewFetch,
      requireApproval: true,
    };
    const first = await runDue(base);
    assert.equal(first.previewed, 1);
    assert.equal(first.published, 0);
    let saved = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    assert.equal(saved.posts[0].status, 'awaiting_approval');
    assert.equal(saved.posts[0].preview.messageId, 777);

    const second = await runDue({ ...base, now: new Date('2026-12-11T12:00:00+03:00') });
    assert.equal(second.previewed, 0);
    assert.equal(calls, 1, 'повторное превью не отправляется');

    // Владелец ответил через два дня — публикуем, время уже не важно.
    const published = await approvePost({
      ...base,
      postId: 'ap-1',
      now: undefined,
      fetchImpl: async () => ({ json: async () => ({ ok: true, result: { message_id: 888 } }) }),
    });
    assert.equal(published.status, 'published');
    saved = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    assert.equal(saved.posts[0].status, 'published');
    assert.equal(saved.posts[0].results.telegram.messageId, 888);
    console.log('OK: подтверждение ждёт ответа и публикует позже без пропуска');

    // Отмена.
    fs.writeFileSync(planFile, JSON.stringify(makePlan()));
    const third = await runDue(base);
    assert.equal(third.previewed, 1);
    await cancelPost({ planFile, mediaDir: path.join(dir, 'media'), logFile, postId: 'ap-1' });
    saved = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    assert.equal(saved.posts[0].status, 'cancelled');
    console.log('OK: отмена переводит пост в cancelled');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 9. Длинная подпись к фото: текст уходит отдельным сообщением.
  {
    const dir = tempWorkspace();
    const planFile = path.join(dir, 'plan.json');
    fs.writeFileSync(
      planFile,
      JSON.stringify({
        posts: [
          {
            id: 'long-caption',
            publishAt: '2026-12-11T10:00:00+03:00',
            channels: ['telegram'],
            text: 'а'.repeat(1100),
            media: ['one.png'],
            status: 'approved',
          },
        ],
      }),
    );
    const calls = [];
    const fakeFetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes('/sendPhoto')) {
        return { json: async () => ({ ok: true, result: { message_id: 11 } }) };
      }
      return { json: async () => ({ ok: true, result: { message_id: 12 } }) };
    };
    const report = await runDue({
      planFile,
      mediaDir: path.join(dir, 'media'),
      logFile: path.join(dir, 'log.jsonl'),
      telegram: { token: 't', chatId: '-100' },
      now: new Date('2026-12-11T10:01:00+03:00'),
      fetchImpl: fakeFetch,
    });
    assert.equal(report.published, 1);
    assert.equal(calls.length, 2, 'фото и текст — два запроса');
    const saved = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    assert.equal(saved.posts[0].results.telegram.messageId, 12);
    console.log('OK: длинный текст к фото отправляется отдельным сообщением');
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 10. Длинное превью: кнопки на текстовом сообщении.
  {
    const dir = tempWorkspace();
    const planFile = path.join(dir, 'plan.json');
    fs.writeFileSync(
      planFile,
      JSON.stringify({
        posts: [
          {
            id: 'long-preview',
            publishAt: '2026-12-11T10:00:00+03:00',
            channels: ['telegram'],
            text: 'б'.repeat(1100),
            media: ['one.png'],
            status: 'approved',
          },
        ],
      }),
    );
    const calls = [];
    const fakeFetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes('/sendPhoto')) {
        return { json: async () => ({ ok: true, result: { message_id: 21 } }) };
      }
      return { json: async () => ({ ok: true, result: { message_id: 22 } }) };
    };
    const report = await runDue({
      planFile,
      mediaDir: path.join(dir, 'media'),
      logFile: path.join(dir, 'log.jsonl'),
      telegram: { token: 't', chatId: '-100', ownerChat: '42' },
      now: new Date('2026-12-11T10:01:00+03:00'),
      fetchImpl: fakeFetch,
      requireApproval: true,
    });
    assert.equal(report.previewed, 1);
    const saved = JSON.parse(fs.readFileSync(planFile, 'utf8'));
    assert.equal(saved.posts[0].preview.messageId, 22);
    assert.equal(saved.posts[0].preview.photoId, 21);
    console.log('OK: длинное превью шлёт фото и кнопки отдельно');
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
