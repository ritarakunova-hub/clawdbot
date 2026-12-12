const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadPlan, savePlan, setPostStatus } = require('../src/autoposter/plan');
const { approvePost, cancelPost } = require('../src/autoposter/run');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'taina-state-'));
}

(async () => {
  const dir = tempDir();
  const planFile = path.join(dir, 'plan.json');
  const mediaDir = path.join(dir, 'media');
  const logFile = path.join(dir, 'log.jsonl');
  fs.mkdirSync(mediaDir, { recursive: true });

  const raw = {
    timezone: 'Europe/Moscow',
    posts: [
      {
        id: 'p1',
        publishAt: '2026-12-11T10:00:00+03:00',
        channels: ['telegram'],
        text: 'Текст',
        media: [],
        status: 'awaiting_approval',
        preview: { messageId: 777, kind: 'text' },
      },
    ],
  };
  fs.writeFileSync(planFile, JSON.stringify(raw));

  const plan = loadPlan(planFile, mediaDir);
  assert.equal(plan.posts[0].preview.messageId, 777, 'preview переживает loadPlan');
  console.log('OK: preview сохраняется при загрузке плана');

  const published = { ...raw, posts: [{ ...raw.posts[0], status: 'published' }] };
  fs.writeFileSync(planFile, JSON.stringify(published));
  await assert.rejects(
    () => approvePost({ planFile, mediaDir, logFile, postId: 'p1', telegram: { token: 't', chatId: '1' } }),
    /публиковать нельзя/,
  );
  await assert.rejects(
    () => cancelPost({ planFile, mediaDir, logFile, postId: 'p1' }),
    /отменять нельзя/,
  );
  console.log('OK: опубликованный пост нельзя ни опубликовать, ни отменить');

  fs.writeFileSync(planFile, JSON.stringify(raw));
  const result = await approvePost({
    planFile,
    mediaDir,
    logFile,
    postId: 'p1',
    telegram: { token: 't', chatId: '1' },
    fetchImpl: async () => ({ json: async () => ({ ok: true, result: { message_id: 5 } }) }),
  });
  assert.equal(result.status, 'published');
  const saved = loadPlan(planFile, mediaDir);
  assert.equal(saved.posts[0].status, 'published');
  assert.equal(saved.posts[0].results.telegram.messageId, 5);
  console.log('OK: статус publishing сохраняется до отправки и сменяется на published');

  fs.rmSync(dir, { recursive: true, force: true });
  console.log('All autopost state checks passed.');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
