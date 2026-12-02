/**
 * Cancellation is committed locally before Telegram UI updates.
 * A failed UI notification must not make a committed cancellation look
 * like a failed decision or invite the owner to press the stale button again.
 * Each Telegram side effect is attempted at most once; ambiguous outcomes
 * are logged and never retried automatically.
 */
async function notifyCancellation(pending, telegram, logger = console) {
  let buttonsRemoved = false;
  let notificationSent = false;

  if (pending.telegramChatId && pending.telegramMessageId) {
    try {
      await telegram.removeDraftButtons(pending.telegramChatId, pending.telegramMessageId);
      buttonsRemoved = true;
    } catch (err) {
      logger.error('[content-autopilot] Draft was cancelled, but its Telegram buttons could not be removed:', err.message);
    }
  }

  try {
    await telegram.sendPlainMessage(
      '❌ Черновик ' + pending.postId + ' отменён. Текст не передан в SMMplanner.'
    );
    notificationSent = true;
  } catch (err) {
    logger.error('[content-autopilot] Draft was cancelled, but the Telegram status notice could not be delivered:', err.message);
  }

  return { buttonsRemoved, notificationSent };
}

module.exports = { notifyCancellation };
