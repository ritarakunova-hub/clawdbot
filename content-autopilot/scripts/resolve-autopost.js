#!/usr/bin/env node
/**
 * Ручное разрешение needs_review для автопостера.
 * Автоматического повтора нет: владелец/оператор проверяет каналы глазами и
 * фиксирует факт. Только после этого статус меняется. Скрипт не публикует.
 *
 *   node scripts/resolve-autopost.js status
 *   node scripts/resolve-autopost.js resolve --post-id=e2e-1 --decision=failed --note="проверено: Telegram не вышел"
 *   node scripts/resolve-autopost.js resolve --post-id=e2e-1 --decision=published --note="проверено: пост в канале"
 *   node scripts/resolve-autopost.js resolve --post-id=e2e-1 --decision=cancelled --note="отменено владельцем"
 */
const fs = require('node:fs');
const { loadPlan, savePlan, STATUSES } = require('../src/autoposter/plan');
const { appendLog } = require('../src/autoposter/run');
const { redactSecrets } = require('../src/http');

const planFile = process.env.AUTOPOST_PLAN_FILE || '/data/content-plan.json';
const mediaDir = process.env.AUTOPOST_MEDIA_DIR || '/data/media';
const logFile = process.env.AUTOPOST_LOG || '/data/autopost-log.jsonl';

function arg(name) {
  const prefix = '--' + name + '=';
  const item = process.argv.find((value) => value.startsWith(prefix));
  return item ? item.slice(prefix.length) : '';
}

function status() {
  let plan;
  try {
    plan = loadPlan(planFile, mediaDir);
  } catch (error) {
    console.error('План недоступен: ' + redactSecrets(error.message));
    process.exitCode = 1;
    return;
  }
  const review = plan.posts.filter((post) => post.status === 'needs_review' || post.status === 'publishing');
  if (!review.length) {
    console.log('Постов, требующих ручной проверки, нет.');
    return;
  }
  for (const post of review) {
    console.log('• ' + post.id + ' | ' + post.status + ' | operationId=' + (post.operationId || '—') +
      ' | ошибка=' + (post.lastErrorCode || post.error || '—'));
    const results = post.results || {};
    for (const channel of Object.keys(results)) {
      console.log('    ' + channel + ': ' + JSON.stringify(results[channel]));
    }
  }
}

function resolve() {
  const postId = arg('post-id');
  const decision = arg('decision');
  const note = arg('note');
  if (!postId || !decision || !note.trim()) {
    console.error('Нужны --post-id, --decision и --note (что именно проверено вручную).');
    process.exitCode = 1;
    return;
  }
  if (!['published', 'failed', 'cancelled'].includes(decision)) {
    console.error('--decision допустим только published | failed | cancelled. Автоповтор (retry/approved) запрещён.');
    process.exitCode = 1;
    return;
  }
  const plan = loadPlan(planFile, mediaDir);
  const post = plan.posts.find((item) => item.id === postId);
  if (!post) {
    console.error('Пост не найден: ' + postId);
    process.exitCode = 1;
    return;
  }
  if (post.status !== 'needs_review') {
    console.error('Пост в статусе ' + post.status + '; resolve работает только для needs_review.');
    process.exitCode = 1;
    return;
  }
  if (!STATUSES.includes(decision)) {
    console.error('Недопустимый статус.');
    process.exitCode = 1;
    return;
  }
  post.status = decision;
  post.resolvedAt = new Date().toISOString();
  post.resolution = decision;
  post.resolutionNote = redactSecrets(note).slice(0, 500);
  if (decision === 'published') post.publishedAt = post.publishedAt || new Date().toISOString();
  if (decision === 'failed') post.failedAt = post.failedAt || new Date().toISOString();
  if (decision === 'cancelled') post.cancelledAt = post.cancelledAt || new Date().toISOString();
  savePlan(planFile, plan);
  appendLog(logFile, { id: postId, operationId: post.operationId, action: 'manual_resolution', decision, note: post.resolutionNote });
  console.log('Зафиксировано: ' + postId + ' → ' + decision + '. Автоповтор не выполнялся.');
}

if (process.argv[2] === 'resolve') resolve();
else status();
