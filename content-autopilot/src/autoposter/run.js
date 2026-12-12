const fs = require('node:fs');
const path = require('node:path');
const { loadPlan, savePlan, findDuePosts, setPostStatus } = require('./plan');
const { publishTelegram, publishVk, sendPreview } = require('./publish');

function appendLog(logFile, entry) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n', 'utf8');
}

/**
 * Публикует один пост во все его каналы. Частичный успех сохраняется:
 * если Telegram вышел, а VK упал — это видно в results и errors.
 */
async function publishPost(plan, post, { telegram = {}, vk = {}, mediaDir, fetchImpl = fetch, logFile }) {
  const results = {};
  const errors = [];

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
        });
      }
    } catch (error) {
      errors.push(channel + ': ' + error.message);
    }
  }

  if (errors.length) {
    setPostStatus(plan, post.id, 'failed', {
      results,
      errors,
      error: errors.join('; '),
      failedAt: new Date().toISOString(),
    });
    appendLog(logFile, { id: post.id, action: 'failed', errors, results });
    return { status: 'failed', results, errors };
  }

  setPostStatus(plan, post.id, 'published', { results, publishedAt: new Date().toISOString() });
  appendLog(logFile, { id: post.id, action: 'published', results });
  return { status: 'published', results, errors };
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
}) {
  const plan = loadPlan(planFile, mediaDir);
  const due = findDuePosts(plan, now, windowMs);
  const report = { checked: plan.posts.length, due: due.length, published: 0, failed: 0, skipped: 0, previewed: 0 };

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
        setPostStatus(plan, post.id, 'awaiting_approval', {
          preview,
          previewAt: new Date().toISOString(),
        });
        report.previewed += 1;
        appendLog(logFile, { id: post.id, action: 'preview_sent', messageId: preview.messageId });
      } catch (error) {
        setPostStatus(plan, post.id, 'failed', {
          error: 'preview: ' + error.message,
          failedAt: new Date().toISOString(),
        });
        report.failed += 1;
        appendLog(logFile, { id: post.id, action: 'preview_failed', error: error.message });
      }
      savePlan(planFile, plan);
      continue;
    }

    setPostStatus(plan, post.id, 'publishing', { publishingAt: new Date().toISOString() });
    savePlan(planFile, plan);
    const result = await publishPost(plan, post, { telegram, vk, mediaDir, fetchImpl, logFile });
    if (result.status === 'published') report.published += 1;
    else report.failed += 1;
    savePlan(planFile, plan);
  }

  return report;
}

/** Публикация после ответа владельца — время уже не проверяется. */
async function approvePost({ planFile, mediaDir, logFile, postId, telegram = {}, vk = {}, fetchImpl = fetch }) {
  const plan = loadPlan(planFile, mediaDir);
  const post = plan.posts.find((item) => item.id === postId);
  if (!post) throw new Error('Пост не найден: ' + postId);
  if (post.status !== 'awaiting_approval') {
    throw new Error('Пост в статусе ' + post.status + ', публиковать нельзя');
  }

  // Состояние операции сохраняется до внешней отправки: при падении процесса
  // пост останется в publishing и не будет опубликован повторно автоматически.
  setPostStatus(plan, post.id, 'publishing', { publishingAt: new Date().toISOString() });
  savePlan(planFile, plan);

  const result = await publishPost(plan, post, { telegram, vk, mediaDir, fetchImpl, logFile });
  savePlan(planFile, plan);
  return result;
}

async function cancelPost({ planFile, mediaDir, logFile, postId }) {
  const plan = loadPlan(planFile, mediaDir);
  const post = plan.posts.find((item) => item.id === postId);
  if (!post) throw new Error('Пост не найден: ' + postId);
  if (post.status !== 'awaiting_approval') {
    throw new Error('Пост в статусе ' + post.status + ', отменять нельзя');
  }
  setPostStatus(plan, post.id, 'cancelled', { cancelledAt: new Date().toISOString() });
  savePlan(planFile, plan);
  appendLog(logFile, { id: post.id, action: 'cancelled' });
  return post;
}

module.exports = { runDue, publishPost, approvePost, cancelPost, appendLog };
