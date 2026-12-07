#!/usr/bin/env node
/**
 * Ручное разрешение «зависшего» черновика (needs_review).
 *
 *   node scripts/resolve-pending.js status
 *   node scripts/resolve-pending.js resolve --decision=approved --note="проверил вручную"
 *   node scripts/resolve-pending.js resolve --decision=cancelled --note="передумали"
 *
 * Работает только с состоянием needs_review. Каждое решение пишется в
 * data/decisions.jsonl (или DECISION_LOG_FILE) и не удаляется.
 */
const { loadPending, clearPending } = require('../src/pending');
const { appendDecision } = require('../src/decision-log');

function parseArgs(argv) {
  const out = { command: argv[2] || 'status', decision: '', note: '' };
  for (const arg of argv.slice(3)) {
    const [key, ...rest] = arg.split('=');
    const value = rest.join('=');
    if (key === '--decision') out.decision = value;
    if (key === '--note') out.note = value;
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv);
  let pending;
  try {
    pending = loadPending();
  } catch (error) {
    console.error('Не удалось прочитать состояние:', error.message);
    process.exit(2);
  }

  if (!pending) {
    console.log('Ожидающих черновиков нет.');
    return;
  }

  if (args.command === 'status') {
    console.log(JSON.stringify({
      postId: pending.postId,
      status: pending.status,
      createdAt: pending.createdAt,
      attempts: pending.attempts || 0,
    }, null, 2));
    return;
  }

  if (args.command !== 'resolve') {
    console.error('Неизвестная команда. Используйте status или resolve.');
    process.exit(2);
  }

  if (pending.status !== 'needs_review') {
    console.error('Разрешение доступно только для needs_review. Сейчас статус: ' + pending.status);
    process.exit(3);
  }

  if (args.decision !== 'approved' && args.decision !== 'cancelled') {
    console.error('Укажите --decision=approved или --decision=cancelled.');
    process.exit(2);
  }

  if (!args.note.trim()) {
    console.error('Нужен --note: короткое объяснение решения для журнала.');
    process.exit(2);
  }

  appendDecision({
    postId: pending.postId,
    decision: args.decision,
    note: args.note.trim(),
    source: 'manual-cli',
  });
  clearPending();
  console.log('Решение записано в журнал, ожидающий черновик снят: ' + args.decision);
}

main();
