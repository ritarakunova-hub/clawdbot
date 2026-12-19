const fs = require('node:fs');
const path = require('node:path');
const { loadPlan } = require('./autoposter/plan');

const REQUIRED_SETTINGS = [
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'TELEGRAM_APPROVER_ID',
  'INTERNAL_API_SECRET',
  'PENDING_FILE',
  'PERSISTENT_DATA_DIR',
];

function isWithinDirectory(directory, filePath) {
  const relative = path.relative(path.resolve(directory), path.resolve(filePath));
  return relative === '' ||
    (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

function probeWritableDirectory(directory) {
  if (!directory) return false;
  try {
    fs.mkdirSync(directory, { recursive: true });
    const probeDir = fs.mkdtempSync(path.join(directory, '.taina-ready-'));
    try {
      const probeFile = path.join(probeDir, 'probe');
      fs.writeFileSync(probeFile, 'ok', { flag: 'wx', mode: 0o600 });
      fs.unlinkSync(probeFile);
    } finally {
      fs.rmSync(probeDir, { recursive: true, force: true });
    }
    return true;
  } catch {
    return false;
  }
}

function getReadiness(env = process.env) {
  const pollingMode = env.TELEGRAM_POLLING === 'true';
  const missing = REQUIRED_SETTINGS.filter((name) => !String(env[name] || '').trim());
  if (!pollingMode && !String(env.TELEGRAM_WEBHOOK_SECRET || '').trim()) {
    missing.push('TELEGRAM_WEBHOOK_SECRET');
  }
  const invalid = [];
  const approverId = String(env.TELEGRAM_APPROVER_ID || '').trim();
  if (approverId && (!/^[1-9]\d*$/.test(approverId) || !Number.isSafeInteger(Number(approverId)))) {
    invalid.push('TELEGRAM_APPROVER_ID');
  }

  const chatId = String(env.TELEGRAM_CHAT_ID || '').trim();
  if (chatId && (!/^[1-9]\d*$/.test(chatId) || !Number.isSafeInteger(Number(chatId)))) {
    invalid.push('TELEGRAM_CHAT_ID');
  }

  const persistentDirectory = String(env.PERSISTENT_DATA_DIR || '').trim();
  const configuredPendingPath = String(env.PENDING_FILE || '').trim();
  if (persistentDirectory && configuredPendingPath &&
      !isWithinDirectory(persistentDirectory, configuredPendingPath)) {
    invalid.push('PENDING_FILE');
  }

  let storageWritable = false;
  try {
    const pendingPath = configuredPendingPath ? path.resolve(configuredPendingPath) : null;
    if (pendingPath) storageWritable = probeWritableDirectory(path.dirname(pendingPath));
  } catch {
    storageWritable = false;
  }

  if (!storageWritable && !missing.includes('PENDING_FILE')) {
    invalid.push('PENDING_FILE');
  }

  // Autoposter storage: план, лог и медиа обязаны лежать на том же persistent
  // volume. Иначе после рестарта/потери контейнера публикации могут пропасть
  // незаметно, а два пода могут разойтись по разным файлам.
  const autopostEnabled = env.ENABLE_AUTOPOST === 'true';
  const autopost = {
    enabled: autopostEnabled,
    storageOk: true,
    planOk: true,
    logWritable: false,
    mediaDirOk: false,
    dryRun: env.AUTOPOST_DRY_RUN !== 'false',
    requireApproval: env.AUTOPOST_REQUIRE_APPROVAL !== 'false',
  };
  if (autopostEnabled) {
    const planFile = String(env.AUTOPOST_PLAN_FILE || '/data/content-plan.json').trim();
    const logFile = String(env.AUTOPOST_LOG || '/data/autopost-log.jsonl').trim();
    const mediaDir = String(env.AUTOPOST_MEDIA_DIR || '/data/media').trim();

    const within = {
      AUTOPOST_PLAN_FILE: Boolean(persistentDirectory) && isWithinDirectory(persistentDirectory, planFile),
      AUTOPOST_LOG: Boolean(persistentDirectory) && isWithinDirectory(persistentDirectory, logFile),
      AUTOPOST_MEDIA_DIR: Boolean(persistentDirectory) && isWithinDirectory(persistentDirectory, mediaDir),
    };
    for (const [name] of [['AUTOPOST_PLAN_FILE'], ['AUTOPOST_LOG'], ['AUTOPOST_MEDIA_DIR']]) {
      if (!within[name]) {
        invalid.push(name);
        autopost.storageOk = false;
      }
    }

    if (within.AUTOPOST_PLAN_FILE) {
      try {
        const plan = loadPlan(planFile, mediaDir);
        autopost.planOk = true;
        autopost.planPosts = plan.posts.length;
      } catch (error) {
        autopost.planOk = false;
        autopost.planError = error.code === 'ENOENT' ? 'AUTOPOST_PLAN_FILE не найден' : error.message.slice(0, 200);
        invalid.push('AUTOPOST_PLAN_FILE');
      }
    } else {
      autopost.planOk = false;
    }

    autopost.logWritable = within.AUTOPOST_LOG && probeWritableDirectory(path.dirname(logFile));
    if (!autopost.logWritable) invalid.push('AUTOPOST_LOG');

    if (within.AUTOPOST_MEDIA_DIR) {
      try {
        autopost.mediaDirOk = fs.statSync(mediaDir).isDirectory();
      } catch {
        autopost.mediaDirOk = false;
      }
    } else {
      autopost.mediaDirOk = false;
    }
    if (!autopost.mediaDirOk) invalid.push('AUTOPOST_MEDIA_DIR');
  }

  return {
    ready: missing.length === 0 && invalid.length === 0,
    missing,
    invalid,
    storageWritable,
    persistentStorageDirectoryConfigured: Boolean(persistentDirectory),
    telegramMode: pollingMode ? 'polling' : 'webhook',
    webhookSecretConfigured: Boolean(String(env.TELEGRAM_WEBHOOK_SECRET || '').trim()),
    singleInstanceRequired: true,
    autopost,
    publisher: 'SMMplanner',
    directPublishing: false,
  };
}

module.exports = { getReadiness, REQUIRED_SETTINGS, isWithinDirectory, probeWritableDirectory };
