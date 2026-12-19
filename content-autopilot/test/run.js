const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.PENDING_FILE = path.join(os.tmpdir(), 'taina-pending-test-' + process.pid + '.json');
process.env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
process.env.TELEGRAM_CHAT_ID = '123456789';
process.env.TELEGRAM_APPROVER_ID = '987654321';

const { getPostForDate, loadPosts, todayInTimezone, validatePosts, isValidDate } = require('../src/posts');
const {
  formatDraftPreview,
  formatTopicReminder,
  buildCallbackData,
  parseCallbackData,
  sendSmmplannerReadyMessage,
} = require('../src/telegram');
const { loadPending, savePending, clearPending } = require('../src/pending');
const { isInternalRequestAuthorized, isTelegramWebhookAuthorized, isTelegramOwnerCallback } = require('../src/config');
const { getPendingDecision } = require('../src/schedule');
const { getReadiness } = require('../src/preflight');
const { startApprovedAction } = require('../src/callback');
const { notifyCancellation } = require('../src/cancellation');
const {
  beginHandoff,
  completeHandoff,
  completeDraftDelivery,
  beginTopicReminder,
  completeTopicReminder,
  markNeedsReview,
  recoverInterruptedOperation,
} = require('../src/operation-state');

async function main() {
  // 1. Webhook and owner authorization.
  {
    assert.equal(isInternalRequestAuthorized('Bearer secret', ''), false);
    assert.equal(isInternalRequestAuthorized('Bearer wrong', 'secret'), false);
    assert.equal(isInternalRequestAuthorized('Bearer secret', 'secret'), true);
    assert.equal(isTelegramWebhookAuthorized('secret', ''), false);
    assert.equal(isTelegramWebhookAuthorized('wrong', 'secret'), false);
    assert.equal(isTelegramWebhookAuthorized('secret', 'secret'), true);
    const ownerCallback = {
      message: { message_id: 77, chat: { id: 123, type: 'private' } },
      from: { id: 456 },
    };
    assert.equal(isTelegramOwnerCallback(ownerCallback, '123', '456', 77), true);
    const groupCallback = {
      message: { message_id: 77, chat: { id: 123, type: 'group' } },
      from: { id: 456 },
    };
    assert.equal(isTelegramOwnerCallback(groupCallback, '123', '456', 77), false);
    assert.equal(isTelegramOwnerCallback({
      message: { message_id: 77, chat: { id: 123 } },
      from: { id: 456 },
    }, '123', '456', 77), false);
    assert.equal(isTelegramOwnerCallback(ownerCallback, '123', '999', 77), false);
    assert.equal(isTelegramOwnerCallback(ownerCallback, '-100', '456', 77), false);
    assert.equal(isTelegramOwnerCallback(ownerCallback, '123', '456', 78), false);
    assert.equal(isTelegramOwnerCallback(ownerCallback, '123', '456', null), false);
    assert.equal(isTelegramOwnerCallback({ from: { id: 456 } }, '123', '456', 77), false);
    console.log('OK: internal endpoint, webhook and owner callbacks are authenticated');
  }

  // 2. Readiness requires only Telegram owner-bot credentials and persistent state.
  {
    const persistentDir = path.join(os.tmpdir(), 'taina-ready-test-' + process.pid);
    const env = {
      TELEGRAM_BOT_TOKEN: 'fake-telegram-token',
      TELEGRAM_CHAT_ID: '123456789',
      TELEGRAM_APPROVER_ID: '987654321',
      TELEGRAM_WEBHOOK_SECRET: 'fake-webhook-secret',
      INTERNAL_API_SECRET: 'fake-internal-secret',
      PERSISTENT_DATA_DIR: persistentDir,
      PENDING_FILE: path.join(persistentDir, 'pending.json'),
    };
    const ready = getReadiness(env);
    assert.equal(ready.ready, true);
    assert.equal(ready.storageWritable, true);
    assert.deepEqual(ready.missing, []);
    assert.equal(ready.publisher, 'SMMplanner');
    assert.equal(ready.directPublishing, false);
    assert.equal(ready.telegramMode, 'webhook');
    assert.equal(ready.singleInstanceRequired, true);
    assert.equal(ready.autopost.enabled, false);
    assert.ok(!JSON.stringify(ready).includes('fake-telegram-token'));

    const matchingPersistentPath = getReadiness({
      ...env,
      PERSISTENT_DATA_DIR: path.dirname(env.PENDING_FILE),
    });
    assert.equal(matchingPersistentPath.ready, true);
    assert.equal(matchingPersistentPath.persistentStorageDirectoryConfigured, true);

    const invalid = getReadiness({ ...env, TELEGRAM_BOT_TOKEN: '', TELEGRAM_APPROVER_ID: '', PENDING_FILE: '' });
    assert.equal(invalid.ready, false);
    assert.ok(invalid.missing.includes('TELEGRAM_BOT_TOKEN'));
    assert.ok(invalid.missing.includes('PENDING_FILE'));
    assert.ok(invalid.missing.includes('TELEGRAM_APPROVER_ID'));

    const missingPersistentDirectory = getReadiness({ ...env, PERSISTENT_DATA_DIR: '' });
    assert.equal(missingPersistentDirectory.ready, false);
    assert.ok(missingPersistentDirectory.missing.includes('PERSISTENT_DATA_DIR'));
    assert.equal(missingPersistentDirectory.persistentStorageDirectoryConfigured, false);

    // Polling-режиму не нужен webhook secret, но он нужен webhook-режиму.
    const pollingReady = getReadiness({ ...env, TELEGRAM_WEBHOOK_SECRET: '', TELEGRAM_POLLING: 'true' });
    assert.equal(pollingReady.ready, true);
    assert.equal(pollingReady.telegramMode, 'polling');
    const webhookMissingSecret = getReadiness({ ...env, TELEGRAM_WEBHOOK_SECRET: '' });
    assert.equal(webhookMissingSecret.ready, false);
    assert.ok(webhookMissingSecret.missing.includes('TELEGRAM_WEBHOOK_SECRET'));

    const invalidApprover = getReadiness({ ...env, TELEGRAM_APPROVER_ID: 'not-a-number' });
    assert.equal(invalidApprover.ready, false);
    assert.ok(invalidApprover.invalid.includes('TELEGRAM_APPROVER_ID'));

    const persistentPathMismatch = getReadiness({
      ...env,
      PERSISTENT_DATA_DIR: '/data',
      PENDING_FILE: path.join(os.tmpdir(), 'taina-ready-outside-volume-' + process.pid, 'pending.json'),
    });
    assert.equal(persistentPathMismatch.ready, false);
    assert.ok(persistentPathMismatch.invalid.includes('PENDING_FILE'));
    assert.equal(persistentPathMismatch.storageWritable, true, 'writability alone must not satisfy persistent path validation');

    const groupChatId = getReadiness({ ...env, TELEGRAM_CHAT_ID: '-1001234567890' });
    assert.equal(groupChatId.ready, false);
    assert.ok(groupChatId.invalid.includes('TELEGRAM_CHAT_ID'));

    // Autopost storage: план/лог/медиа обязаны быть на persistent volume.
    const autopostEnv = {
      ...env,
      ENABLE_AUTOPOST: 'true',
      AUTOPOST_PLAN_FILE: path.join(persistentDir, 'content-plan.json'),
      AUTOPOST_LOG: path.join(persistentDir, 'autopost-log.jsonl'),
      AUTOPOST_MEDIA_DIR: path.join(persistentDir, 'media'),
      AUTOPOST_DRY_RUN: 'true',
    };
    fs.mkdirSync(path.join(persistentDir, 'media'), { recursive: true });
    fs.writeFileSync(path.join(persistentDir, 'content-plan.json'), JSON.stringify({ posts: [] }));
    const autopostReady = getReadiness(autopostEnv);
    assert.equal(autopostReady.ready, true);
    assert.equal(autopostReady.autopost.enabled, true);
    assert.equal(autopostReady.autopost.planOk, true);
    const autopostOutside = getReadiness({
      ...autopostEnv,
      AUTOPOST_LOG: path.join(os.tmpdir(), 'taina-outside-log-' + process.pid + '.jsonl'),
    });
    assert.equal(autopostOutside.ready, false);
    assert.ok(autopostOutside.invalid.includes('AUTOPOST_LOG'));
    const autopostMissingPlan = getReadiness({
      ...autopostEnv,
      AUTOPOST_PLAN_FILE: path.join(persistentDir, 'missing-plan.json'),
    });
    assert.equal(autopostMissingPlan.ready, false);
    assert.ok(autopostMissingPlan.invalid.includes('AUTOPOST_PLAN_FILE'));
    console.log('OK: readiness validates only the handoff service configuration and writable storage');
  }

  // 3. Calendar structure and ISO date validation.
  {
    assert.equal(isValidDate('2026-12-01'), true);
    assert.equal(isValidDate('2026-02-30'), false);
    assert.equal(isValidDate('2026-2-3'), false);
    assert.equal(isValidDate('not-a-date'), false);
    const posts = loadPosts();
    assert.ok(posts.length >= 1);
    assert.equal(new Set(posts.map((post) => post.date)).size, posts.length);
    assert.ok(posts.every((post) => /^\d{4}-\d{2}-\d{2}$/.test(post.date)));
    assert.ok(posts.every((post) => ['full', 'topic'].includes(post.type)));
    assert.ok(posts.filter((post) => post.type === 'full').every((post) => post.text.trim()));
    console.log('OK: calendar is valid; dates are unique and full posts have text');
  }

  // 4. Forward campaign uses the current TAINA offer and respects cadence.
  {
    const campaign = loadPosts().filter((post) => post.date >= '2026-11-19');
    assert.equal(campaign.length, 12);
    assert.ok(campaign.every((post) => post.type === 'full' && post.text.trim()));
    const forbidden = /(архетип|rag-ассистент|форма на сайте|70 000 ₽|1 490 ₽)/i;
    const weeklyCounts = new Map();
    const weekdays = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    for (const post of campaign) {
      assert.ok(!forbidden.test(post.title + ' ' + post.text), 'Retired offer in post ' + post.date);
      const date = new Date(post.date + 'T00:00:00.000Z');
      assert.equal(post.weekday, weekdays[date.getUTCDay()], 'Wrong weekday for ' + post.date);
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      const week = date.toISOString().slice(0, 10);
      weeklyCounts.set(week, (weeklyCounts.get(week) || 0) + 1);
    }
    assert.ok([...weeklyCounts.values()].every((count) => count <= 2), 'Calendar must not exceed two posts per week');
    console.log('OK: 12 ready-to-review posts match the current offer and respect the weekly cap');
  }

  // 5. Approved and cancelled posts are tombstoned; topic reminders are not repeated.
  {
    assert.equal(getPendingDecision(null, '2026-11-20'), 'create');
    assert.equal(getPendingDecision({ postId: '2026-11-20', status: 'pending' }, '2026-11-20'), 'keep_pending');
    assert.equal(getPendingDecision({ postId: '2026-11-20', status: 'creating_draft' }, '2026-11-20'), 'keep_pending');
    assert.equal(getPendingDecision({ postId: '2026-11-20', status: 'handoff_dispatching' }, '2026-11-20'), 'keep_pending');
    assert.equal(getPendingDecision({ postId: '2026-11-20', status: 'topic_reminder_dispatching' }, '2026-11-20'), 'keep_pending');
    assert.equal(getPendingDecision({ postId: '2026-11-20', status: 'needs_review' }, '2026-11-20'), 'keep_pending');
    assert.equal(getPendingDecision({ postId: '2026-11-20', status: 'approved_for_smmplanner' }, '2026-11-20'), 'already_processed');
    assert.equal(getPendingDecision({ postId: '2026-11-20', status: 'cancelled' }, '2026-11-20'), 'already_processed');
    assert.equal(getPendingDecision({ postId: '2026-11-20', status: 'topic_reminder' }, '2026-11-20'), 'already_processed');
    assert.equal(getPendingDecision({ postId: '2026-11-19', status: 'topic_reminder' }, '2026-11-20'), 'clear_and_create');
    assert.equal(getPendingDecision({ postId: '2026-11-19', status: 'pending' }, '2026-11-20'), 'keep_pending');
    assert.equal(getPendingDecision({ postId: '2026-11-19', status: 'published' }, '2026-11-20'), 'clear_and_create');
    assert.equal(getPendingDecision({ postId: '2026-11-21', status: 'approved_for_smmplanner' }, '2026-11-20'), 'keep_pending');
    console.log('OK: approved handoffs, cancellations and topic reminders are not recreated');
  }

  // 6. External operation state transitions fail closed and are independently testable.
  {
    const creating = {
      postId: '2026-11-20',
      text: 'Approved content',
      status: 'creating_draft',
    };
    const pending = completeDraftDelivery(creating, 101);
    assert.equal(pending.status, 'pending');
    assert.equal(pending.telegramMessageId, 101);

    const dispatching = beginHandoff(pending, '2026-11-20T10:00:00.000Z');
    assert.equal(dispatching.status, 'handoff_dispatching');
    assert.equal(dispatching.handoffStartedAt, '2026-11-20T10:00:00.000Z');

    const completed = completeHandoff(dispatching, 202, '2026-11-20T10:00:05.000Z');
    assert.equal(completed.status, 'approved_for_smmplanner');
    assert.equal(completed.handoffMessageId, 202);

    const uncertainHandoff = markNeedsReview(dispatching, {
      stage: 'smmplanner_handoff',
      code: 'TELEGRAM_TIMEOUT',
      at: '2026-11-20T10:00:15.000Z',
    });
    assert.equal(uncertainHandoff.status, 'needs_review');
    assert.equal(uncertainHandoff.lastErrorCode, 'TELEGRAM_TIMEOUT');

    const recoveredDispatch = recoverInterruptedOperation(dispatching, '2026-11-20T10:01:00.000Z');
    assert.equal(recoveredDispatch.interrupted, true);
    assert.equal(recoveredDispatch.record.status, 'needs_review');
    assert.equal(recoveredDispatch.record.lastErrorStage, 'smmplanner_handoff');

    const recoveredDraft = recoverInterruptedOperation(creating, '2026-11-20T10:01:00.000Z');
    assert.equal(recoveredDraft.interrupted, true);
    assert.equal(recoveredDraft.record.status, 'needs_review');
    assert.equal(recoveredDraft.record.lastErrorStage, 'draft_delivery');

    const orphanPending = recoverInterruptedOperation({
      postId: '2026-11-20',
      text: 'Ambiguous old draft',
      status: 'pending',
      telegramMessageId: null,
    }, '2026-11-20T10:01:00.000Z');
    assert.equal(orphanPending.interrupted, true);
    assert.equal(orphanPending.record.status, 'needs_review');

    const topicDispatching = beginTopicReminder({
      postId: '2026-11-20',
      title: 'Topic reminder',
      text: '',
      status: 'topic_reminder_pending',
    }, '2026-11-20T10:00:00.000Z');
    assert.equal(topicDispatching.status, 'topic_reminder_dispatching');
    const topicComplete = completeTopicReminder(topicDispatching, 404, '2026-11-20T10:00:01.000Z');
    assert.equal(topicComplete.status, 'topic_reminder');
    assert.equal(topicComplete.telegramMessageId, 404);

    const recoveredTopic = recoverInterruptedOperation(topicDispatching, '2026-11-20T10:01:00.000Z');
    assert.equal(recoveredTopic.interrupted, true);
    assert.equal(recoveredTopic.record.status, 'needs_review');
    assert.equal(recoveredTopic.record.lastErrorStage, 'topic_reminder');

    const safePending = recoverInterruptedOperation(pending, '2026-11-20T10:01:00.000Z');
    assert.equal(safePending.interrupted, false);
    assert.equal(safePending.record, pending);

    assert.throws(() => beginHandoff(creating, 'now'), /pending draft/);
    assert.throws(() => beginTopicReminder(topicDispatching, 'now'), /topic_reminder_pending/);
    assert.throws(() => beginHandoff({ ...pending, telegramMessageId: null }, 'now'), /telegramMessageId/);
    assert.throws(() => completeHandoff(pending, 202, 'now'), /dispatching handoff/);
    assert.throws(() => completeDraftDelivery(pending, 303), /creating_draft/);
    assert.throws(() => markNeedsReview(pending, { stage: 'x', code: 'y', at: 'now' }), /cannot be moved/);
    console.log('OK: draft, handoff, completion and recovery transitions are fail-closed');
  }

  // 7. Date lookup and invalid calendar entries.
  {
    const post = getPostForDate('2026-12-01');
    assert.ok(post && post.type === 'full');
    assert.equal(getPostForDate('2026-11-20'), null, 'historical posts must never be selected as new drafts');
    assert.equal(getPostForDate('2026-11-22'), null);
    assert.throws(() => validatePosts([
      { date: '2026-11-20', type: 'topic', title: 'A', rubric: 'B' },
      { date: '2026-11-20', type: 'topic', title: 'C', rubric: 'D' },
    ]), /повторяется дата/);
    assert.throws(() => validatePosts([
      { date: '2026-02-30', type: 'topic', title: 'A', rubric: 'B' },
    ]), /некорректная дата/);
    console.log('OK: date lookup and calendar validation work');
  }

  // 8. Approval preview clearly separates review from actual publishing.
  {
    const post = { date: '2026-11-20', rubric: 'Практика', title: 'Тест <b>', text: 'A & B' };
    const preview = formatDraftPreview(post);
    assert.ok(preview.includes('&lt;b&gt;'));
    assert.ok(preview.includes('A &amp; B'));
    assert.ok(preview.includes('SMMplanner'));
    assert.ok(preview.includes('не делает'));
    assert.ok(!preview.includes('Автопубликация'));
    const reminder = formatTopicReminder({ rubric: 'Практика', title: 'Тема без текста' });
    assert.ok(reminder.includes('Тема без текста'));
    assert.ok(reminder.includes('SMMplanner'));
    console.log('OK: previews and topic reminders do not promise direct publishing');
  }

  // 9. Telegram callbacks support approval for SMMplanner and cancellation only.
  {
    const data = buildCallbackData('approve', '2026-11-20');
    assert.equal(data, 'approve:2026-11-20');
    assert.deepEqual(parseCallbackData(data), { action: 'approve', postId: '2026-11-20' });
    assert.deepEqual(parseCallbackData('publish:2026-11-20'), { action: '', postId: undefined });
    assert.deepEqual(parseCallbackData('delete:2026-11-20'), { action: '', postId: undefined });
    assert.deepEqual(parseCallbackData('approve:2026-02-30'), { action: '', postId: undefined });
    assert.throws(() => buildCallbackData('publish', '2026-11-20'));
    assert.throws(() => buildCallbackData('approve', '2026-02-30'));
    console.log('OK: callback payloads allow only approve/cancel with real dates');
  }

  // 10. Approved copy is sent to the owner's private chat with an SMMplanner link.
  {
    const originalFetch = global.fetch;
    let captured;
    try {
      global.fetch = async (url, options) => {
        captured = { url, options };
        return {
          ok: true,
          json: async () => ({ ok: true, result: { message_id: 42 } }),
        };
      };
      const result = await sendSmmplannerReadyMessage({
        postId: '2026-11-20',
        title: 'Пост для проверки',
        text: 'Готовый текст поста',
      });
      assert.equal(result.result.message_id, 42);
      assert.equal(captured.url, 'https://api.telegram.org/bottest-bot-token/sendMessage');
      assert.equal(captured.options.signal instanceof AbortSignal, true);
      assert.equal(captured.options.signal.aborted, false);
      const payload = JSON.parse(captured.options.body);
      assert.equal(payload.chat_id, '123456789');
      assert.ok(payload.text.includes('Готовый текст поста'));
      assert.ok(payload.text.includes('Telegram + VK'));
      assert.equal(payload.reply_markup.inline_keyboard[0][0].url, 'https://smmplanner.com/');
      assert.ok(!payload.text.includes('VK_COMMUNITY_TOKEN'));
      assert.ok(!payload.text.includes('TELEGRAM_CHANNEL_ID'));
      console.log('OK: approved copy is handed to the owner, not published directly');
    } finally {
      global.fetch = originalFetch;
    }
  }

  // 11. Telegram transport timeout is bounded and error text never leaks the bot token.
  {
    const originalFetch = global.fetch;
    try {
      global.fetch = async (url, options) => {
        assert.ok(options.signal instanceof AbortSignal);
        assert.equal(options.signal.aborted, false);
        const error = new Error('request failed for ' + url);
        error.name = 'TimeoutError';
        throw error;
      };

      await assert.rejects(
        sendSmmplannerReadyMessage({ postId: '2026-11-20', text: 'Timeout test' }),
        (error) => {
          assert.match(error.message, /timed out after 15000ms/);
          assert.match(error.message, /external outcome may be unknown/);
          assert.ok(!error.message.includes('test-bot-token'));
          assert.equal(error.code, 'TELEGRAM_TIMEOUT');
          return true;
        }
      );
      console.log('OK: Telegram timeout is bounded, classified and does not leak the bot token');
    } finally {
      global.fetch = originalFetch;
    }
  }

  // 12. Telegram callback is acknowledged before a slow action starts.
  {
    const events = [];
    let finishAction;
    const actionPromise = new Promise((resolve) => { finishAction = resolve; });

    startApprovedAction('test-callback-id', () => {
      events.push('action');
      return actionPromise;
    }, {
      answerCallbackQuery: () => {
        events.push('acknowledgement');
        return new Promise(() => {});
      },
      onActionError: async () => {},
      logger: { error: () => {} },
    });

    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(events, ['acknowledgement', 'action']);
    finishAction();
    await actionPromise;
    console.log('OK: Telegram button acknowledgement does not block the handoff action');
  }

  // 13. Cancellation remains committed when Telegram UI updates fail.
  {
    const events = [];
    const errors = [];
    const result = await notifyCancellation({
      postId: '2026-12-02',
      telegramChatId: '123456789',
      telegramMessageId: 88,
    }, {
      removeDraftButtons: async () => {
        events.push('remove-buttons');
        throw new Error('editMessageReplyMarkup unavailable');
      },
      sendPlainMessage: async (message) => {
        events.push('send-status');
        assert.ok(message.includes('2026-12-02'));
        assert.ok(message.includes('отменён'));
      },
    }, { error: (...args) => errors.push(args) });

    assert.deepEqual(events, ['remove-buttons', 'send-status']);
    assert.equal(result.buttonsRemoved, false);
    assert.equal(result.notificationSent, true);
    assert.equal(errors.length, 1);

    let sendAttempts = 0;
    const failedNotice = await notifyCancellation({
      postId: '2026-12-02',
      telegramChatId: '123456789',
      telegramMessageId: 88,
    }, {
      removeDraftButtons: async () => {},
      sendPlainMessage: async () => {
        sendAttempts += 1;
        throw new Error('Telegram outcome unknown');
      },
    }, { error: () => {} });

    assert.equal(failedNotice.buttonsRemoved, true);
    assert.equal(failedNotice.notificationSent, false);
    assert.equal(sendAttempts, 1, 'ambiguous Telegram status notice must not be retried');
    console.log('OK: cancellation state is not confused with best-effort Telegram UI notification');
  }

  // 14. Pending state is written atomically and read back.
  {
    clearPending();
    const pending = {
      postId: '2026-11-20',
      text: 'Тестовый черновик',
      status: 'pending',
    };
    savePending(pending);
    assert.deepEqual(loadPending(), pending);
    clearPending();
    assert.equal(loadPending(), null);
    console.log('OK: pending state is persisted and cleared');
  }

  // 15. Timezone helper returns an ISO date.
  {
    assert.match(todayInTimezone('Europe/Moscow'), /^\d{4}-\d{2}-\d{2}$/);
    console.log('OK: timezone helper returns YYYY-MM-DD');
  }

  // 16. Decision log is append-only and keeps the note.
  {
    const logPath = path.join(os.tmpdir(), 'taina-decisions-test-' + process.pid + '.jsonl');
    process.env.DECISION_LOG_FILE = logPath;
    const { appendDecision, readDecisions } = require('../src/decision-log');
    appendDecision({ postId: '2026-12-10', decision: 'approved', note: 'test approval', source: 'test' });
    appendDecision({ postId: '2026-12-10', decision: 'cancelled', note: 'test cancel', source: 'test' });
    const records = readDecisions(10);
    assert.equal(records.length, 2);
    assert.equal(records[0].decision, 'approved');
    assert.equal(records[1].note, 'test cancel');
    assert.match(records[0].at, /^\d{4}-\d{2}-\d{2}T/);
    fs.unlinkSync(logPath);
    console.log('OK: decision log appends entries');
  }

  // 17. CLI resolves only needs_review and requires an explicit note.
  {
    const { execFileSync } = require('node:child_process');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smm-cli-'));
    const pendingFile = path.join(dir, 'pending.json');
    const logFile = path.join(dir, 'decisions.jsonl');
    fs.writeFileSync(pendingFile, JSON.stringify({
      postId: '2026-12-10', text: 'Тест', status: 'needs_review', createdAt: new Date().toISOString(),
    }));
    const env = { ...process.env, PENDING_FILE: pendingFile, DECISION_LOG_FILE: logFile };
    const script = path.join(__dirname, '..', 'scripts', 'resolve-pending.js');

    const status = execFileSync(process.execPath, [script, 'status'], { env, encoding: 'utf8' });
    assert.match(status, /needs_review/);

    let withoutNoteFailed = false;
    try {
      execFileSync(process.execPath, [script, 'resolve', '--decision=approved'], { env, encoding: 'utf8', stdio: 'pipe' });
    } catch {
      withoutNoteFailed = true;
    }
    assert.equal(withoutNoteFailed, true, 'resolve must require --note');

    execFileSync(process.execPath, [script, 'resolve', '--decision=approved', '--note=checked'], { env, encoding: 'utf8' });
    assert.equal(fs.existsSync(pendingFile), false);
    assert.match(fs.readFileSync(logFile, 'utf8'), /approved/);

    const second = execFileSync(process.execPath, [script, 'resolve', '--decision=approved', '--note=again'], { env, encoding: 'utf8' });
    assert.match(second, /Ожидающих черновиков нет/);
    assert.equal(fs.readFileSync(logFile, 'utf8').trim().split('\n').length, 1, 'no duplicate decision entries');
    fs.rmSync(dir, { recursive: true, force: true });
    console.log('OK: resolve CLI requires note and does not duplicate decisions');
  }

  // 18. Длинный handoff-текст делится на сообщения без потери символов.
  {
    const originalFetch = global.fetch;
    const payloads = [];
    try {
      global.fetch = async (url, options) => {
        payloads.push(JSON.parse(options.body));
        return { ok: true, json: async () => ({ ok: true, result: { message_id: 500 + payloads.length } }) };
      };
      const longText = ('Длинный текст поста. ' + 'а'.repeat(100) + '\n').repeat(60);
      const result = await sendSmmplannerReadyMessage({ postId: '2026-12-22', title: 'Длинный', text: longText });
      assert.ok(payloads.length >= 2, 'длинный текст должен уйти несколькими сообщениями');
      assert.ok(payloads.every((payload) => payload.text.length <= 4096));
      assert.equal(result.result.message_id, 500 + payloads.length);
      assert.ok(payloads[payloads.length - 1].reply_markup, 'кнопка SMMplanner только в последнем сообщении');
      assert.ok(payloads.slice(0, -1).every((payload) => !payload.reply_markup));
      const joined = payloads.map((payload) => payload.text).join('\n');
      assert.ok(joined.includes('ТЕКСТ СОГЛАСОВАН'));
      assert.ok(joined.includes('а'.repeat(100)));
      assert.ok(!joined.includes('test-bot-token'));
      console.log('OK: длинный handoff-текст делится на сообщения, кнопка — в последнем');
    } finally {
      global.fetch = originalFetch;
    }
  }

  clearPending();
  console.log('\nAll Content Autopilot checks passed.');
}

main().catch((err) => {
  try { clearPending(); } catch {}
  console.error(err);
  process.exitCode = 1;
});
