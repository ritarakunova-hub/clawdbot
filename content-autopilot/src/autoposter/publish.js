const fs = require('node:fs');
const path = require('node:path');
const { fetchWithTimeout, readJson, redactSecrets } = require('../http');

const TELEGRAM_TIMEOUT_MS = 15000;
const VK_TIMEOUT_MS = 20000;
const MAX_MESSAGE = 3900;

function telegramBase(apiBase) {
  return String(apiBase || process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
}
function vkBase(apiBase) {
  return String(apiBase || process.env.VK_API_BASE || 'https://api.vk.com/method').replace(/\/+$/, '');
}
function mimeFor(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}
function splitText(text, limit = MAX_MESSAGE) {
  const value = String(text || '');
  if (value.length <= limit) return [value];
  const chunks = [];
  let rest = value;
  while (rest.length > limit) {
    let cut = rest.lastIndexOf('\n', limit);
    if (cut < Math.floor(limit * 0.5)) cut = rest.lastIndexOf(' ', limit);
    if (cut < Math.floor(limit * 0.5)) cut = limit;
    chunks.push(rest.slice(0, cut).replace(/\s+$/, ''));
    rest = rest.slice(cut).replace(/^\s+/, '');
  }
  if (rest) chunks.push(rest);
  return chunks;
}

async function tgCall({ token, method, payload, fetchImpl = globalThis.fetch, apiBase, body, headers }) {
  const base = telegramBase(apiBase) + '/bot' + token;
  let response;
  try {
    response = await fetchWithTimeout(base + '/' + method, {
      method: 'POST',
      ...(body !== undefined ? { body } : {
        headers: { 'Content-Type': 'application/json', ...(headers || {}) },
        body: JSON.stringify(payload || {}),
      }),
      ...(headers ? { headers: { ...headers } } : {}),
    }, { timeoutMs: TELEGRAM_TIMEOUT_MS, label: 'Telegram ' + method, fetchImpl });
  } catch (error) {
    const safe = new Error('Telegram ' + method + ': ' + (error.code === 'HTTP_TIMEOUT' ? 'timed out after ' + TELEGRAM_TIMEOUT_MS + 'ms' : 'network error') + '; результат может быть неизвестен');
    safe.code = error.code === 'HTTP_TIMEOUT' ? 'TELEGRAM_TIMEOUT' : 'TELEGRAM_REQUEST_FAILED';
    throw safe;
  }
  const data = await readJson(response, 'Telegram ' + method).catch((error) => {
    throw new Error('Telegram ' + method + ': ' + error.message);
  });
  if (!data || data.ok !== true) {
    const description = data && data.description ? redactSecrets(data.description) : 'unknown error';
    throw new Error('Telegram ' + method + ': ' + description);
  }
  return data;
}

/** Telegram: альбом для 2–10 фото, иначе одно фото или текст. */
async function publishTelegram({ token, chatId, post, mediaDir, fetchImpl = globalThis.fetch, apiBase }) {
  if (!token || !chatId) throw new Error('Telegram: не заданы токен или канал');
  const files = post.media.map((name) => path.join(mediaDir, name)).filter((file) => fs.existsSync(file));

  if (post.media.length && files.length !== post.media.length) {
    throw new Error('Telegram: часть медиафайлов не найдена');
  }
  if (files.length > 10) throw new Error('Telegram: больше 10 фото в альбоме');

  // Подпись к фото ограничена 1024 символами. Длинный текст отправляем
  // отдельным сообщением, чтобы пост не падал.
  const captionTooLong = post.text.length > 1024;
  const caption = captionTooLong ? '' : post.text;

  const sendText = async () => {
    let messageId = null;
    for (const chunk of splitText(post.text)) {
      const data = await tgCall({ token, method: 'sendMessage', payload: { chat_id: chatId, text: chunk }, fetchImpl, apiBase });
      messageId = data.result.message_id;
    }
    return messageId;
  };

  if (files.length >= 2) {
    const form = new FormData();
    form.set('chat_id', chatId);
    form.set(
      'media',
      JSON.stringify(
        files.map((file, index) => ({ type: 'photo', media: 'attach://photo' + index, ...(index === 0 && caption ? { caption } : {}) })),
      ),
    );
    files.forEach((file, index) => {
      form.set('photo' + index, new Blob([fs.readFileSync(file)], { type: mimeFor(file) }), path.basename(file));
    });
    const data = await tgCall({ token, method: 'sendMediaGroup', body: form, fetchImpl, apiBase });
    const messageId = captionTooLong ? await sendText() : data.result[0].message_id;
    return { messageId, kind: 'album' };
  }

  if (files.length === 1) {
    const form = new FormData();
    form.set('chat_id', chatId);
    if (caption) form.set('caption', caption);
    form.set('photo', new Blob([fs.readFileSync(files[0])], { type: mimeFor(files[0]) }), path.basename(files[0]));
    const data = await tgCall({ token, method: 'sendPhoto', body: form, fetchImpl, apiBase });
    const messageId = captionTooLong ? await sendText() : data.result.message_id;
    return { messageId, kind: 'photo' };
  }

  const messageId = await sendText();
  return { messageId, kind: 'text' };
}

async function vkCall(url, options, fetchImpl, label) {
  let response;
  try {
    response = await fetchWithTimeout(url, options, { timeoutMs: VK_TIMEOUT_MS, label, fetchImpl });
  } catch (error) {
    throw new Error(label + ': ' + (error.code === 'HTTP_TIMEOUT' ? 'timed out after ' + VK_TIMEOUT_MS + 'ms' : 'network error'));
  }
  let data;
  try {
    data = await readJson(response, label);
  } catch (error) {
    throw new Error(label + ': ' + error.message);
  }
  if (data && data.error) {
    throw new Error(label + ': ' + redactSecrets(data.error.error_msg || 'VK API error'));
  }
  return data;
}

/** VK: загрузка фото в сообщество и wall.post. */
async function publishVk({ token, userToken, groupId, post, mediaDir, fetchImpl = globalThis.fetch, apiBase, version = '5.199' }) {
  if (!token || !groupId) throw new Error('VK: не заданы токен или ID сообщества');
  const base = vkBase(apiBase);
  const files = post.media.map((name) => path.join(mediaDir, name)).filter((file) => fs.existsSync(file));
  if (post.media.length && files.length !== post.media.length) {
    throw new Error('VK: часть медиафайлов не найдена');
  }
  if (files.length > 10) throw new Error('VK: больше 10 фото в посте');

  // VK не разрешает групповому ключу загружать фото. Поведение сохранено:
  // текстовые посты выходят, а пост с медиа без VK_USER_TOKEN публикуется
  // текстом с явным предупреждением mediaSkipped (не молча).
  const mediaSkipped = files.length > 0 && !userToken;
  const filesToUpload = mediaSkipped ? [] : files;
  const warnings = mediaSkipped ? ['VK: фото пропущены — не настроен VK_USER_TOKEN'] : [];
  const uploadToken = userToken || token;
  const attachments = [];
  for (let index = 0; index < filesToUpload.length; index += 1) {
    const server = await vkCall(
      base + '/photos.getWallUploadServer?group_id=' + encodeURIComponent(groupId) + '&access_token=' + encodeURIComponent(uploadToken) + '&v=' + version,
      { method: 'GET' },
      fetchImpl,
      'VK upload server',
    );
    const form = new FormData();
    form.append('photo', new Blob([fs.readFileSync(filesToUpload[index])], { type: mimeFor(filesToUpload[index]) }), path.basename(filesToUpload[index]));
    const uploaded = await vkCall(server.response.upload_url, { method: 'POST', body: form }, fetchImpl, 'VK upload');
    if (uploaded.error) throw new Error('VK upload: ' + redactSecrets(String(uploaded.error).slice(0, 200)));

    const saved = await vkCall(
      base +
        '/photos.saveWallPhoto?group_id=' + encodeURIComponent(groupId) +
        '&photo=' + encodeURIComponent(uploaded.photo) +
        '&server=' + encodeURIComponent(uploaded.server) +
        '&hash=' + encodeURIComponent(uploaded.hash) +
        '&access_token=' + encodeURIComponent(uploadToken) + '&v=' + version,
      { method: 'GET' },
      fetchImpl,
      'VK save photo',
    );
    const photo = saved.response && saved.response[0];
    if (!photo) throw new Error('VK save photo: пустой ответ');
    attachments.push('photo' + photo.owner_id + '_' + photo.id);
  }

  const body = new URLSearchParams({
    owner_id: '-' + groupId,
    from_group: '1',
    message: post.text,
    access_token: token,
    v: version,
  });
  if (attachments.length) body.set('attachments', attachments.join(','));

  const data = await vkCall(
    base + '/wall.post',
    { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body },
    fetchImpl,
    'VK wall.post',
  );
  return { postId: data.response.post_id, attachments: attachments.length, mediaSkipped, warnings };
}

/** Превью для владельца: текст/фото и кнопки «Опубликовать»/«Отменить». */
async function sendPreview({ token, chatId, post, mediaDir, fetchImpl = globalThis.fetch, apiBase }) {
  if (!token || !chatId) throw new Error('Telegram: не заданы токен или чат владельца');
  const files = post.media.map((name) => path.join(mediaDir, name)).filter((file) => fs.existsSync(file));
  if (post.media.length && files.length !== post.media.length) throw new Error('Telegram: часть медиафайлов не найдена');
  const keyboardObject = {
    inline_keyboard: [
      [
        { text: 'Опубликовать', callback_data: 'ap:pub:' + post.id },
        { text: 'Отменить', callback_data: 'ap:cancel:' + post.id },
      ],
    ],
  };
  const keyboard = JSON.stringify(keyboardObject);

  const captionTooLong = post.text.length > 1024;
  const caption = captionTooLong ? '' : post.text;

  if (files.length === 1) {
    const form = new FormData();
    form.set('chat_id', chatId);
    if (caption) form.set('caption', caption);
    if (!captionTooLong) form.set('reply_markup', keyboard);
    form.set('photo', new Blob([fs.readFileSync(files[0])], { type: mimeFor(files[0]) }), path.basename(files[0]));
    const data = await tgCall({ token, method: 'sendPhoto', body: form, fetchImpl, apiBase });
    if (!captionTooLong) return { messageId: data.result.message_id, kind: 'photo', buttonText: caption };
    const buttons = await tgCall({
      token,
      method: 'sendMessage',
      payload: { chat_id: chatId, text: post.text, reply_markup: keyboardObject },
      fetchImpl,
      apiBase,
    });
    return { messageId: buttons.result.message_id, photoId: data.result.message_id, kind: 'photo+text', buttonText: post.text };
  }

  if (files.length > 1) {
    const form = new FormData();
    form.set('chat_id', chatId);
    form.set(
      'media',
      JSON.stringify(
        files.map((file, index) => ({ type: 'photo', media: 'attach://photo' + index, ...(index === 0 && caption ? { caption } : {}) })),
      ),
    );
    files.forEach((file, index) => {
      form.set('photo' + index, new Blob([fs.readFileSync(file)], { type: mimeFor(file) }), path.basename(file));
    });
    const albumData = await tgCall({ token, method: 'sendMediaGroup', body: form, fetchImpl, apiBase });
    const buttonText = captionTooLong ? post.text : 'Пост готов. Публикуем?';
    const buttonsData = await tgCall({
      token,
      method: 'sendMessage',
      payload: { chat_id: chatId, text: buttonText, reply_markup: keyboardObject },
      fetchImpl,
      apiBase,
    });
    return { messageId: buttonsData.result.message_id, albumId: albumData.result[0].message_id, kind: 'album', buttonText };
  }

  const data = await tgCall({
    token,
    method: 'sendMessage',
    payload: { chat_id: chatId, text: post.text, reply_markup: keyboardObject },
    fetchImpl,
    apiBase,
  });
  return { messageId: data.result.message_id, kind: 'text', buttonText: post.text };
}

/**
 * После решения владельца обновляет сообщение-превью: снимает кнопки и
 * показывает статус. Для фото-сообщения (подпись) текст не редактируем —
 * снимаем кнопки и присылаем статус отдельно.
 */
async function updatePreviewAfterDecision({ token, chatId, preview, statusLine, fetchImpl = globalThis.fetch, apiBase }) {
  if (!token || !chatId || !preview || !preview.messageId) return { updated: false, statusSent: false };
  const base = telegramBase(apiBase);
  const removeButtons = async () => {
    try {
      await tgCall({ token, method: 'editMessageReplyMarkup', payload: { chat_id: chatId, message_id: preview.messageId, reply_markup: { inline_keyboard: [] } }, fetchImpl, apiBase });
      return true;
    } catch {
      return false;
    }
  };
  if (preview.kind === 'photo') {
    const removed = await removeButtons();
    try {
      await tgCall({ token, method: 'sendMessage', payload: { chat_id: chatId, text: statusLine }, fetchImpl, apiBase });
      return { updated: removed, statusSent: true };
    } catch {
      return { updated: removed, statusSent: false };
    }
  }
  const baseText = String(preview.buttonText || '');
  const editedText = (baseText ? baseText + '\n\n' : '') + statusLine;
  if (editedText.length <= 4000) {
    try {
      await tgCall({
        token,
        method: 'editMessageText',
        payload: { chat_id: chatId, message_id: preview.messageId, text: editedText, reply_markup: { inline_keyboard: [] } },
        fetchImpl,
        apiBase,
      });
      return { updated: true, statusSent: true };
    } catch {
      // fallback ниже
    }
  }
  const removed = await removeButtons();
  try {
    await tgCall({ token, method: 'sendMessage', payload: { chat_id: chatId, text: statusLine }, fetchImpl, apiBase });
    return { updated: removed, statusSent: true };
  } catch {
    return { updated: removed, statusSent: false };
  }
}

module.exports = { publishTelegram, publishVk, sendPreview, updatePreviewAfterDecision, splitText };
