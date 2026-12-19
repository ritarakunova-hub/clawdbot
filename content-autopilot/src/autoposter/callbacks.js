const { redactSecrets, safeErrorText } = require('../http');

const CALLBACK_RE = /^ap:(pub|cancel):([A-Za-z0-9][A-Za-z0-9._-]{0,47})$/;

function parseAutopostCallbackData(data) {
  const raw = String(data || '');
  if (raw.length > 64) return null;
  const match = CALLBACK_RE.exec(raw);
  if (!match) return null;
  return { action: match[1], postId: match[2] };
}

function channelNames(result) {
  const keys = Object.keys((result && result.results) || {});
  return keys.map((key) => (key === 'telegram' ? 'Telegram' : key === 'vk' ? 'VK' : key));
}

function statusLineForPublish(result) {
  const channels = channelNames(result);
  if (result && result.status === 'published') {
    const warnings = Array.isArray(result.warnings) ? result.warnings : [];
    if (result.partial || warnings.length) {
      return '⚠️ Опубликовано с предупреждением: ' + (channels.join(', ') || 'каналы') + '. ' +
        redactSecrets(warnings.join('; ')).slice(0, 180);
    }
    return '✅ Опубликовано: ' + (channels.join(', ') || 'каналы') + '.';
  }
  const partial = result && result.partial ? ' (частично: ' + (channels.join(', ') || '—') + ')' : '';
  const errors = result && Array.isArray(result.errors) ? result.errors.join('; ') : '';
  return ('⚠️ Не опубликовано полностью' + partial + '. ' + redactSecrets(errors)).slice(0, 300);
}

/**
 * Обработка кнопок «Опубликовать» / «Отменить» под превью автопостера.
 *
 * Порядок важен:
 * 1) проверяем владельца, private chat, message ID и актуальность поста;
 * 2) сразу отвечаем на callback (кнопка не висит);
 * 3) выполняем операцию ровно один раз (in-memory guard + статус publishing);
 * 4) обновляем сообщение-превью и присылаем понятный статус;
 * 5) неавторизованные/устаревшие/повторные нажатия не запускают публикацию.
 */
function createAutopostCallbackHandler({
  settings,
  approverId,
  loadPlan,
  approvePost,
  cancelPost,
  updatePreview,
  answerCallbackQuery,
  sendPlainMessage,
  isTelegramOwnerCallback,
  resolving,
  logger = console,
  fetchImpl = globalThis.fetch,
}) {
  return async function handleAutopostCallback(callback) {
    const parsed = parseAutopostCallbackData(callback && callback.data);
    if (!parsed) {
      answerCallbackQuery(callback && callback.id, 'Неизвестное действие').catch(() => {});
      return { status: 'invalid' };
    }
    const { action, postId } = parsed;
    const ownerChat = settings.telegram.ownerChat || settings.telegram.chatId;

    let plan;
    try {
      plan = loadPlan(settings.planFile, settings.mediaDir);
    } catch (error) {
      logger.error('[content-autopilot] Autopost callback: план недоступен:', safeErrorText(error));
      answerCallbackQuery(callback.id, 'План недоступен, попробуйте позже').catch(() => {});
      return { status: 'plan_unavailable' };
    }
    const post = plan.posts.find((item) => item.id === postId);
    const allowed = Boolean(post) && isTelegramOwnerCallback(
      callback,
      ownerChat,
      approverId,
      post.preview && post.preview.messageId,
    );
    if (!allowed) {
      answerCallbackQuery(callback.id, 'Нет доступа или пост устарел').catch(() => {});
      return { status: 'denied' };
    }

    if (!['awaiting_approval', 'approved'].includes(post.status)) {
      answerCallbackQuery(callback.id, 'Пост уже обработан или отменён').catch(() => {});
      return { status: 'stale', postStatus: post.status };
    }

    if (resolving.has(postId)) {
      answerCallbackQuery(callback.id, 'Публикация уже выполняется').catch(() => {});
      return { status: 'busy' };
    }
    resolving.add(postId);

    // Сначала подтверждаем нажатие — до любых сетевых публикаций.
    // Функция вызывается синхронно, поэтому HTTP-запрос answerCallbackQuery
    // стартует раньше approvePost/cancelPost.
    let ackPromise;
    try {
      ackPromise = Promise.resolve(answerCallbackQuery(
        callback.id,
        action === 'pub' ? 'Принято, публикую…' : 'Принято, отменяю…',
      )).catch((error) => logger.error('[content-autopilot] Could not acknowledge autopost callback:', safeErrorText(error)));
    } catch (error) {
      logger.error('[content-autopilot] Could not acknowledge autopost callback:', safeErrorText(error));
      ackPromise = Promise.resolve();
    }

    const preview = post.preview;
    const actionPromise = (action === 'pub'
      ? approvePost({ ...settings, postId })
      : cancelPost({ ...settings, postId }));

    Promise.resolve(actionPromise)
      .then(async (result) => {
        const statusLine = action === 'pub' ? statusLineForPublish(result) : '❌ Отменено. Пост не опубликован.';
        await updatePreview({
          token: settings.telegram.token,
          chatId: ownerChat,
          preview,
          statusLine,
          fetchImpl,
        }).catch((error) => {
          logger.error('[content-autopilot] Autopost preview update failed:', safeErrorText(error));
        });
      })
      .catch(async (error) => {
        const safe = safeErrorText(error);
        logger.error('[content-autopilot] Autopost decision failed:', safe);
        const statusLine = action === 'pub'
          ? '⚠️ Не удалось завершить публикацию. Проверьте каналы вручную; повторно нажимать кнопку не нужно.'
          : '⚠️ Не удалось отменить пост. Проверьте статус вручную.';
        await updatePreview({
          token: settings.telegram.token,
          chatId: ownerChat,
          preview,
          statusLine,
          fetchImpl,
        }).catch(() => {});
        await sendPlainMessage(
          '⚠️ TAINA: действие по посту ' + postId + ' не завершено. ' + safe + ' Автоматического повтора не будет.'
        ).catch(() => {});
      })
      .finally(() => resolving.delete(postId));

    // Возвращаем управление сразу — HTTP-вебхук уже ответил 200, ack уходит параллельно.
    void ackPromise;
    return { status: 'accepted', postId, action };
  };
}

module.exports = {
  CALLBACK_RE,
  parseAutopostCallbackData,
  statusLineForPublish,
  createAutopostCallbackHandler,
};
