/**
 * Обработка кнопок автопостера «Опубликовать» / «Отменить».
 *
 * Правила:
 *  - answerCallbackQuery уходит сразу, не дожидаясь публикации;
 *  - одно действие на пост одновременно (in-memory lock);
 *  - допустим только статус awaiting_approval;
 *  - старые кнопки отключаются после завершения;
 *  - результат пишется владельцу отдельным сообщением.
 */
function createAutopostDecision({
  getSettings,
  loadPlan,
  approvePost,
  cancelPost,
  answerCallback,
  sendMessage,
  removeButtons,
  isOwner,
  approverId,
}) {
  const resolving = new Set();

  return function handle(callback) {
    const data = String((callback && callback.data) || '');
    if (!data.startsWith('ap:')) return false;

    const settings = typeof getSettings === 'function' ? getSettings() : getSettings;
    const [, action, postId] = data.split(':');

    // Немедленное подтверждение: Telegram ждёт ответ несколько секунд.
    Promise.resolve()
      .then(() => answerCallback(callback.id, 'Принято'))
      .catch(() => {});

    const notify = (text) => Promise.resolve().then(() => sendMessage(text)).catch(() => {});

    if (!postId) {
      notify('Некорректная кнопка: нет поста.');
      return true;
    }
    if (resolving.has(postId)) {
      notify('Этот пост уже обрабатывается. Дождитесь результата.');
      return true;
    }

    let post = null;
    try {
      const plan = loadPlan(settings.planFile, settings.mediaDir);
      post = plan.posts.find((item) => item.id === postId) || null;
    } catch {
      post = null;
    }

    const allowed = post && isOwner(
      callback,
      settings.telegram.ownerChat,
      approverId,
      post.preview && post.preview.messageId,
    );
    if (!allowed) {
      notify('Кнопка устарела или нет доступа.');
      return true;
    }
    if (!['pub', 'cancel'].includes(action)) {
      notify('Неизвестное действие.');
      return true;
    }
    if (post.status !== 'awaiting_approval') {
      notify('Пост в статусе ' + post.status + ': действие недоступно.');
      return true;
    }

    resolving.add(postId);
    const messageId = callback.message && callback.message.message_id;
    const finish = (text) => {
      const cleanup = messageId
        ? Promise.resolve().then(() => removeButtons(settings.telegram.ownerChat, messageId)).catch(() => {})
        : Promise.resolve();
      return cleanup.then(() => notify(text));
    };

    const operation = action === 'pub'
      ? Promise.resolve().then(() => approvePost({ ...settings, postId }))
      : Promise.resolve().then(() => cancelPost({ ...settings, postId }));

    operation
      .then((result) => {
        if (action === 'cancel') return finish('Отменено. Пост не опубликован.');
        if (result && result.status === 'published') return finish('Опубликовано.');
        const errors = (result && result.errors) || [];
        return finish('Не опубликовано: ' + errors.join('; ').slice(0, 300));
      })
      .catch((error) => {
        const message = (error && error.message) || 'неизвестная ошибка';
        return finish('Не удалось выполнить действие: ' + message.slice(0, 200));
      })
      .finally(() => {
        resolving.delete(postId);
      });

    return true;
  };
}

module.exports = { createAutopostDecision };
