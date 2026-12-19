const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { loadPlan, savePlan, findDuePosts, setPostStatus } = require('./plan');
const { publishTelegram, publishVk, sendPreview } = require('./publish');
const { redactSecrets } = require('../http');

// JSON-хранилище не имеет распределённой блокировки: все операции над планом
// сериализуются в процессе, а второй экземпляр сервиса блокируется instance-lock.
let queue = Promise.resolve();
function withAutopostLock(operation) {
  const run = queue.then(operation, operation);
  queue = run.catch(() => {});
  return run;
}

function appendLog(logFile, entry) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const safe = JSON.parse(JSON.stringify({ at: new Date().toISOString(), ...entry }, (key, value) => (
    typeof value === 'string' ? redactSecrets(value) : value
  )));
  fs.appendFileSync(logFile, JSON.stringify(safe) + '\n', 'utf8');
}

function safeMessage(error) {
  return redactSecrets(error && error.message ? error.message : 'Неизвестная ошибка').slice(0, 500);
}

function markPublishing(plan, post, now = new Date()) {
  if (!['awaiting_approval', 'approved'].includes(post.status)) {
    throw new Error('Пост в статусе ' + post.status + ', публиковать нельзя');
  }
  const operationId = crypto.randomUUID();
  Object.assign(post, {
    status: 'publishing',
    operationId,
    publishStartedAt: now.toISOString(),
    results: {},
    errors: [],
    warnings: [],
  });
  return operationId;
}

function markNeedsReview(post, error, at = new Date().toISOString()) {
  Object.assign(post, {
    status: 'needs_review',
    needsReviewAt: at,
    lastErrorCode: error && error.code ? error.code : 'PUBLISH_OUTCOME_UNKNOWN',
    error: safeMessage(error),
  });
  return post;
}

/**
 * Публикует один пост во все его каналы. Частичный успех сохраняется:
 * если Telegram вышел, а VK упал — это видно в results/errors, статус failed.
 * После каждого канала состояние плана сохраняется (save) — при падении
 * процесса видно, что уже успело выйти.
 */
async function publishPost(plan, post, { telegram = {}, vk = {}, mediaDir, fetchImpl = fetch, logFile, save = () => {} }) {
  const results = post.results || {};
  const errors = [];
  const warnings = [];

  for (const channel of post.channels) {
    try {
      if (channel === 'telegram') {
        results.telegram = await publishTelegram({
          token: telegram.token,
          chatId: telegram.chatId,
          post,
          mediaDir,
          fetchImpl,
          apiBase: telegram.apiBase,
        });
      } else if (channel === 'vk') {
        results.vk = await publishVk({
          token: vk.token,
          userToken: vk.userToken,
          groupId: vk.groupId,
          post,
          mediaDir,
          fetchImpl,
          apiBase: vk.apiBase,
        });
        if (Array.isArray(results.vk.warnings)) warnings.push(...results.vk.warnings);
      }
      post.results = results;
      post.warnings = warnings;
    } catch (error) {
      const message = channel + ': ' + safeMessage(error);
      errors.push(message);
      post.results = results;
      post.errors = errors.slice();
      post.warnings = warnings;
    }
    // Сохранение состояния — не часть публикации канала: ошибка записи
    // должна остановить процесс, а не выглядеть как ошибка Telegram/VK.
    save(plan);
  }

  post.results = results;
  post.warnings = warnings;
  if (errors.length) {
    Object.assign(post, {
      status: 'failed',
      errors,
      error: errors.join('; '),
      partial: Object.keys(results).length > 0,
      failedAt: new Date().toISOString(),
    });
    save(plan);
    appendLog(logFile, { id: post.id, operationId: post.operationId, action: 'failed', errors, results, warnings });
    return { status: 'failed', results, errors, warnings, partial: post.partial };
  }

  Object.assign(post, {
    status: 'published',
    publishedAt: new Date().toISOString(),
    errors: [],
    error: '',
    partial: warnings.length > 0,
    warnings,
  });
  save(plan);
  appendLog(logFile, { id: post.id, operationId: post.operationId, action: 'published', results, warnings, partial: post.partial });
  return { status: 'published', results, errors: [], warnings, partial: post.partial };
}

/**
 * Просроченные посты: либо сразу публикуются, либо уходят владельцу на
 * подтверждение. В режиме подтверждения пост ждёт ответа сколько нужно —
 * планировщик не отменяет его и не публикует без ответа.
 */
async function runDue({
  planFile,
  mediaDir,
  logFile,
  telegram = {},
  vk = {},
  now = new Date(),
  dryRun = false,
  requireApproval = false,
  fetchImpl = fetch,
  windowMs,
  notify = null,
}) {
  return withAutopostLock(async () => {
    const plan = loadPlan(planFile, mediaDir);
    const due = findDuePosts(plan, now, windowMs);
    const report = { checked: plan.posts.length, due: due.length, published: 0, failed: 0, skipped: 0, previewed: 0 };
    const save = () => savePlan(planFile, plan);

    for (const post of due) {
      if (dryRun) {
        report.skipped += 1;
        appendLog(logFile, { id: post.id, action: 'dry_run', channels: post.channels });
        continue;
      }

      if (requireApproval) {
        const ownerChat = telegram.ownerChat || telegram.chatId;
        try {
          const preview = await sendPreview({
            token: telegram.token,
            chatId: ownerChat,
            post,
            mediaDir,
            fetchImpl,
            apiBase: telegram.apiBase,
          });
          setPostStatus(plan, post.id, 'awaiting_approval', { preview, previewAt: new Date().toISOString() });
          save();
          report.previewed += 1;
          appendLog(logFile, { id: post.id, action: 'preview_sent', messageId: preview.messageId });
        } catch (error) {
          const at = new Date().toISOString();
          if (error && error.code === 'TELEGRAM_TIMEOUT') {
            markNeedsReview(post, error, at);
          } else {
            setPostStatus(plan, post.id, 'failed', {
              error: 'preview: ' + safeMessage(error),
              failedAt: at,
            });
          }
          save();
          report.failed += 1;
          appendLog(logFile, { id: post.id, action: 'preview_failed', error: safeMessage(error), status: post.status });
          if (typeof notify === 'function') {
            await notify('⚠️ TAINA: не удалось отправить превью поста ' + post.id + ' (' + safeMessage(error) + '). Проверьте личный чат и /autopost/status; автоповтора не будет.').catch(() => {});
          }
        }
        continue;
      }

      try {
        markPublishing(plan, post, now);
        save();
      } catch (error) {
        report.failed += 1;
        appendLog(logFile, { id: post.id, action: 'blocked', error: safeMessage(error) });
        continue;
      }
      try {
        const result = await publishPost(plan, post, { telegram, vk, mediaDir, fetchImpl, logFile, save });
        if (result.status === 'published') report.published += 1;
        else report.failed += 1;
      } catch (error) {
        if (post.status === 'publishing') markNeedsReview(post, error);
        save();
        report.failed += 1;
        appendLog(logFile, { id: post.id, operationId: post.operationId, action: 'needs_review', error: safeMessage(error) });
        if (typeof notify === 'function') {
          await notify('⚠️ TAINA: публикация ' + post.id + ' прервана (' + safeMessage(error) + '). Проверьте каналы вручную; автоповтора не будет.').catch(() => {});
        }
      }
    }

    return report;
  });
}

/** Публикация после ответа владельца — время уже не проверяется. */
async function approvePost({ planFile, mediaDir, logFile, postId, telegram = {}, vk = {}, fetchImpl = fetch }) {
  return withAutopostLock(async () => {
    const plan = loadPlan(planFile, mediaDir);
    const post = plan.posts.find((item) => item.id === postId);
    if (!post) throw new Error('Пост не найден: ' + postId);
    if (!['awaiting_approval', 'approved'].includes(post.status)) {
      throw new Error('Пост в статусе ' + post.status + ', публиковать нельзя');
    }
    const save = () => savePlan(planFile, plan);
    markPublishing(plan, post);
    save();
    try {
      const result = await publishPost(plan, post, { telegram, vk, mediaDir, fetchImpl, logFile, save });
      save();
      return result;
    } catch (error) {
      if (post.status === 'publishing') markNeedsReview(post, error);
      save();
      appendLog(logFile, { id: post.id, operationId: post.operationId, action: 'needs_review', error: safeMessage(error) });
      throw new Error('Публикация прервана; результат может быть неизвестен. Проверьте каналы вручную — автоматического повтора не будет.');
    }
  });
}

async function cancelPost({ planFile, mediaDir, logFile, postId }) {
  return withAutopostLock(async () => {
    const plan = loadPlan(planFile, mediaDir);
    const post = plan.posts.find((item) => item.id === postId);
    if (!post) throw new Error('Пост не найден: ' + postId);
    if (post.status === 'cancelled') return post;
    if (!['awaiting_approval', 'approved'].includes(post.status)) {
      throw new Error('Пост в статусе ' + post.status + ', отменить нельзя');
    }
    setPostStatus(plan, post.id, 'cancelled', { cancelledAt: new Date().toISOString() });
    savePlan(planFile, plan);
    appendLog(logFile, { id: post.id, action: 'cancelled' });
    return post;
  });
}

/**
 * Восстановление после перезапуска: публикация, прерванная на середине,
 * переводится в needs_review и никогда не повторяется автоматически.
 */
async function recoverAutopost({ planFile, mediaDir, logFile }) {
  return withAutopostLock(async () => {
    const plan = loadPlan(planFile, mediaDir);
    const recovered = [];
    for (const post of plan.posts) {
      if (post.status === 'publishing') {
        markNeedsReview(post, { code: 'PROCESS_RESTART_DURING_PUBLISHING', message: 'Процесс перезапущен во время публикации' });
        recovered.push({ id: post.id, operationId: post.operationId, status: post.status });
      }
    }
    if (recovered.length) {
      savePlan(planFile, plan);
      for (const item of recovered) appendLog(logFile, { id: item.id, operationId: item.operationId, action: 'needs_review', code: 'PROCESS_RESTART_DURING_PUBLISHING' });
    }
    return { recovered, plan };
  });
}

module.exports = { runDue, publishPost, approvePost, cancelPost, recoverAutopost, appendLog, withAutopostLock };
