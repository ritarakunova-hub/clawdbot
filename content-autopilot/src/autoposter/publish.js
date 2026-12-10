const fs = require('node:fs');
const path = require('node:path');

/** Telegram: альбом для 2–10 фото, иначе одно фото или текст. */
async function publishTelegram({ token, chatId, post, mediaDir, fetchImpl = fetch, apiBase = 'https://api.telegram.org' }) {
  if (!token || !chatId) throw new Error('Telegram: не заданы токен или канал');
  const base = apiBase + '/bot' + token;
  const files = post.media.map((name) => path.join(mediaDir, name)).filter((file) => fs.existsSync(file));

  if (post.media.length && files.length !== post.media.length) {
    throw new Error('Telegram: часть медиафайлов не найдена');
  }

  // Подпись к фото ограничена 1024 символами. Длинный текст отправляем
  // отдельным сообщением, чтобы пост не падал.
  const captionTooLong = post.text.length > 1024;
  const caption = captionTooLong ? '' : post.text;

  const sendText = async () => {
    const response = await fetchImpl(base + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ chat_id: chatId, text: post.text }),
    });
    const data = await response.json();
    if (!data.ok) throw new Error('Telegram sendMessage: ' + data.description);
    return data.result.message_id;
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
      form.set('photo' + index, new Blob([fs.readFileSync(file)], { type: 'image/png' }), path.basename(file));
    });
    const response = await fetchImpl(base + '/sendMediaGroup', { method: 'POST', body: form });
    const data = await response.json();
    if (!data.ok) throw new Error('Telegram sendMediaGroup: ' + data.description);
    const messageId = captionTooLong ? await sendText() : data.result[0].message_id;
    return { messageId, kind: 'album' };
  }

  if (files.length === 1) {
    const form = new FormData();
    form.set('chat_id', chatId);
    if (caption) form.set('caption', caption);
    form.set('photo', new Blob([fs.readFileSync(files[0])], { type: 'image/png' }), path.basename(files[0]));
    const response = await fetchImpl(base + '/sendPhoto', { method: 'POST', body: form });
    const data = await response.json();
    if (!data.ok) throw new Error('Telegram sendPhoto: ' + data.description);
    const messageId = captionTooLong ? await sendText() : data.result.message_id;
    return { messageId, kind: 'photo' };
  }

  const messageId = await sendText();
  return { messageId, kind: 'text' };
}

/** VK: загрузка фото в сообщество и wall.post. */
async function publishVk({ token, userToken, groupId, post, mediaDir, fetchImpl = fetch, apiBase = 'https://api.vk.com/method', version = '5.199' }) {
  if (!token || !groupId) throw new Error('VK: не заданы токен или ID сообщества');
  const files = post.media.map((name) => path.join(mediaDir, name)).filter((file) => fs.existsSync(file));
  if (post.media.length && files.length !== post.media.length) {
    throw new Error('VK: часть медиафайлов не найдена');
  }
  if (files.length && !userToken) {
    // VK не разрешает групповому ключу загружать фото. Не роняем пост:
    // публикуем текст и помечаем, что медиа пропущено.
    console.warn('[autopost] VK: фото пропущены, нужен VK_USER_TOKEN');
  }

  const uploadToken = userToken || token;
  const mediaSkipped = files.length > 0 && !userToken;
  const filesToUpload = mediaSkipped ? [] : files;
  const attachments = [];
  for (let index = 0; index < filesToUpload.length; index += 1) {
    const serverResponse = await fetchImpl(
      apiBase + '/photos.getWallUploadServer?group_id=' + groupId + '&access_token=' + uploadToken + '&v=' + version,
    );
    const server = await serverResponse.json();
    if (server.error) throw new Error('VK upload server: ' + server.error.error_msg);

    const form = new FormData();
    form.append('photo', new Blob([fs.readFileSync(filesToUpload[index])], { type: 'image/png' }), path.basename(filesToUpload[index]));
    const uploaded = await (await fetchImpl(server.response.upload_url, { method: 'POST', body: form })).json();
    if (uploaded.error) throw new Error('VK upload: ' + uploaded.error);

    const saved = await (
      await fetchImpl(
        apiBase +
          '/photos.saveWallPhoto?group_id=' + groupId +
          '&photo=' + encodeURIComponent(uploaded.photo) +
          '&server=' + encodeURIComponent(uploaded.server) +
          '&hash=' + encodeURIComponent(uploaded.hash) +
          '&access_token=' + uploadToken + '&v=' + version,
      )
    ).json();
    if (saved.error) throw new Error('VK save photo: ' + saved.error.error_msg);
    const photo = saved.response[0];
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

  const response = await fetchImpl(apiBase + '/wall.post', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await response.json();
  if (data.error) throw new Error('VK wall.post: ' + data.error.error_msg);
  return { postId: data.response.post_id, attachments: attachments.length, mediaSkipped };
}

/** Превью для владельца: текст/фото и кнопки «Опубликовать»/«Отменить». */
async function sendPreview({ token, chatId, post, mediaDir, fetchImpl = fetch, apiBase = 'https://api.telegram.org' }) {
  if (!token || !chatId) throw new Error('Telegram: не заданы токен или чат владельца');
  const base = apiBase + '/bot' + token;
  const files = post.media.map((name) => path.join(mediaDir, name)).filter((file) => fs.existsSync(file));
  const keyboard = JSON.stringify({
    inline_keyboard: [
      [
        { text: 'Опубликовать', callback_data: 'ap:pub:' + post.id },
        { text: 'Отменить', callback_data: 'ap:cancel:' + post.id },
      ],
    ],
  });

  const captionTooLong = post.text.length > 1024;
  const caption = captionTooLong ? '' : post.text;

  if (files.length === 1) {
    const form = new FormData();
    form.set('chat_id', chatId);
    if (caption) form.set('caption', caption);
    if (!captionTooLong) form.set('reply_markup', keyboard);
    form.set('photo', new Blob([fs.readFileSync(files[0])], { type: 'image/png' }), path.basename(files[0]));
    const response = await fetchImpl(base + '/sendPhoto', { method: 'POST', body: form });
    const data = await response.json();
    if (!data.ok) throw new Error('Telegram sendPhoto: ' + data.description);
    if (!captionTooLong) return { messageId: data.result.message_id, kind: 'photo' };
    const buttons = await fetchImpl(base + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ chat_id: chatId, text: post.text, reply_markup: keyboard }),
    });
    const buttonsData = await buttons.json();
    if (!buttonsData.ok) throw new Error('Telegram sendMessage: ' + buttonsData.description);
    return { messageId: buttonsData.result.message_id, photoId: data.result.message_id, kind: 'photo+text' };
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
      form.set('photo' + index, new Blob([fs.readFileSync(file)], { type: 'image/png' }), path.basename(file));
    });
    const album = await fetchImpl(base + '/sendMediaGroup', { method: 'POST', body: form });
    const albumData = await album.json();
    if (!albumData.ok) throw new Error('Telegram sendMediaGroup: ' + albumData.description);
    const buttons = await fetchImpl(base + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        chat_id: chatId,
        text: captionTooLong ? post.text : 'Пост готов. Публикуем?',
        reply_markup: keyboard,
      }),
    });
    const buttonsData = await buttons.json();
    if (!buttonsData.ok) throw new Error('Telegram sendMessage: ' + buttonsData.description);
    return { messageId: buttonsData.result.message_id, albumId: albumData.result[0].message_id, kind: 'album' };
  }

  const response = await fetchImpl(base + '/sendMessage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ chat_id: chatId, text: post.text, reply_markup: keyboard }),
  });
  const data = await response.json();
  if (!data.ok) throw new Error('Telegram sendMessage: ' + data.description);
  return { messageId: data.result.message_id, kind: 'text' };
}

module.exports = { publishTelegram, publishVk, sendPreview };
