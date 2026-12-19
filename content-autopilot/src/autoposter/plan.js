const fs = require('node:fs');
const path = require('node:path');
const { writeJsonAtomic } = require('../atomic-write');

const CHANNELS = ['telegram', 'vk'];
const STATUSES = [
  'draft',
  'approved',
  'awaiting_approval',
  'publishing',
  'needs_review',
  'published',
  'failed',
  'cancelled',
];
const POST_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/;
// publishAt обязан содержать часовой пояс (Z или ±hh:mm), иначе на сервере в UTC
// время будет понято неверно. Europe/Moscow в плане — справочное поле.
const ISO_WITH_ZONE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const MAX_MEDIA = 10;

function isIsoDate(value) {
  return typeof value === 'string' && ISO_WITH_ZONE_RE.test(value) && !Number.isNaN(Date.parse(value));
}

function isValidTimezone(value) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: String(value) }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function normalizeMedia(media, baseDir) {
  if (!Array.isArray(media)) return [];
  const root = path.resolve(baseDir);
  return media
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .map((item) => {
      const resolved = path.resolve(root, item);
      const relative = path.relative(root, resolved);
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new Error('Медиафайл вне каталога: ' + item);
      }
      return relative.split(path.sep).join('/');
    });
}

/** Проверяет контент-план и возвращает нормализованный объект. */
function validatePlan(plan, mediaBaseDir) {
  if (!plan || typeof plan !== 'object') throw new Error('План должен быть объектом');
  if (!Array.isArray(plan.posts)) throw new Error('План должен содержать массив posts');
  if (plan.posts.length > 400) throw new Error('Слишком много постов в плане');
  const timezone = plan.timezone || 'Europe/Moscow';
  if (!isValidTimezone(timezone)) throw new Error('Неизвестный часовой пояс плана: ' + timezone);

  const ids = new Set();
  const posts = plan.posts.map((raw, index) => {
    const id = String(raw.id || '').trim();
    if (!id) throw new Error('Пост #' + (index + 1) + ': нет id');
    if (!POST_ID_RE.test(id)) throw new Error('Пост ' + id + ': id может содержать только буквы, цифры, точку, дефис и подчёркивание (до 48 символов)');
    if (ids.has(id)) throw new Error('Повторяющийся id: ' + id);
    ids.add(id);

    if (!isIsoDate(raw.publishAt)) throw new Error('Пост ' + id + ': неверная дата publishAt');
    if (!Array.isArray(raw.channels) || raw.channels.length === 0) {
      throw new Error('Пост ' + id + ': не выбраны каналы');
    }
    for (const channel of raw.channels) {
      if (!CHANNELS.includes(channel)) throw new Error('Пост ' + id + ': неизвестный канал ' + channel);
    }

    const text = String(raw.text || '').trim();
    if (!text) throw new Error('Пост ' + id + ': пустой текст');
    if (text.length > 2000) throw new Error('Пост ' + id + ': текст длиннее 2000 символов');

    const status = raw.status || 'draft';
    if (!STATUSES.includes(status)) throw new Error('Пост ' + id + ': неизвестный статус ' + status);

    const media = normalizeMedia(raw.media, mediaBaseDir);
    if (media.length > MAX_MEDIA) {
      throw new Error('Пост ' + id + ': больше ' + MAX_MEDIA + ' медиафайлов (лимит Telegram/VK)');
    }

    return {
      ...raw,
      id,
      publishAt: new Date(raw.publishAt).toISOString(),
      publishAtSource: raw.publishAt,
      channels: [...new Set(raw.channels)],
      text,
      media,
      status,
      results: raw.results && typeof raw.results === 'object' ? raw.results : {},
    };
  });

  return { timezone, posts };
}

function loadPlan(file, mediaBaseDir) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return validatePlan(raw, mediaBaseDir);
}

function savePlan(file, plan) {
  writeJsonAtomic(file, plan);
  return plan;
}

function findDuePosts(plan, now, windowMs = 6 * 60 * 60 * 1000) {
  const time = now instanceof Date ? now.getTime() : Date.parse(now);
  return plan.posts.filter((post) => {
    if (post.status !== 'approved') return false;
    const at = Date.parse(post.publishAt);
    return at <= time && time - at <= windowMs;
  });
}

function setPostStatus(plan, id, status, extra = {}) {
  if (!STATUSES.includes(status)) throw new Error('Неизвестный статус ' + status);
  const post = plan.posts.find((item) => item.id === id);
  if (!post) throw new Error('Пост не найден: ' + id);
  post.status = status;
  Object.assign(post, extra);
  return post;
}

module.exports = {
  CHANNELS,
  STATUSES,
  POST_ID_RE,
  ISO_WITH_ZONE_RE,
  MAX_MEDIA,
  validatePlan,
  loadPlan,
  savePlan,
  findDuePosts,
  setPostStatus,
};
