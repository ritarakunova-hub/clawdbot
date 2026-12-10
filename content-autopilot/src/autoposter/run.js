const fs = require('node:fs');
const path = require('node:path');
const { loadPlan, savePlan, findDuePosts, setPostStatus } = require('./plan');
const { publishTelegram, publishVk } = require('./publish');

function appendLog(logFile, entry) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n', 'utf8');
}

/** Публикует все просроченные одобренные посты. Возвращает отчёт. */
async function runDue({
  planFile,
  mediaDir,
  logFile,
  telegram = {},
  vk = {},
  now = new Date(),
  dryRun = false,
  fetchImpl = fetch,
  windowMs,
}) {
  const plan = loadPlan(planFile, mediaDir);
  const due = findDuePosts(plan, now, windowMs);
  const report = { checked: plan.posts.length, due: due.length, published: 0, failed: 0, skipped: 0 };

  for (const post of due) {
    if (dryRun) {
      report.skipped += 1;
      appendLog(logFile, { id: post.id, action: 'dry_run', channels: post.channels });
      continue;
    }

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
        // Один канал мог опубликоваться, другой — нет. Сохраняем оба факта,
        // чтобы не потерять уже вышедший пост и видеть точную причину.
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
      report.failed += 1;
      appendLog(logFile, { id: post.id, action: 'failed', errors, results });
    } else {
      setPostStatus(plan, post.id, 'published', { results, publishedAt: new Date().toISOString() });
      report.published += 1;
      appendLog(logFile, { id: post.id, action: 'published', results });
    }
    savePlan(planFile, plan);
  }

  return report;
}

module.exports = { runDue, appendLog };
