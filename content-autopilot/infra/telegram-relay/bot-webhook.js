/**
 * Telegram-бот TAINA на Cloudflare Worker (webhook).
 * Работает 24/7: сообщения владельца, фото, лиды, ответы — без DSH и VPN.
 * Данные хранятся в KV (ANALYTICS): inbox:*, upload:data:*, lead:item:*, lead:session:*.
 */
const OWNER_ID = '435736535';
const CHANNEL_ID = '-1002326087522';
const TTL = 60 * 60 * 24 * 30;

function keyAuth(request, env) {
  return Boolean(env.STATS_KEY) && request.headers.get('x-stats-key') === env.STATS_KEY;
}

async function send(env, chatId, text, extra = {}) {
  if (!env.BOT_TOKEN) return { ok: false };
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, ...extra }),
    });
    return await r.json();
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

const sendOwner = (env, text, extra) => send(env, OWNER_ID, text, extra);

async function tg(env, method, payload) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await r.json();
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

async function addInbox(env, entry) {
  if (!env.ANALYTICS) return;
  const ts = Date.now();
  const id = crypto.randomUUID().slice(0, 8);
  const key = `inbox:${ts}:${id}`;
  await env.ANALYTICS.put(key, JSON.stringify({ ts, ...entry }), { expirationTtl: TTL });
}

const SOURCES = {
  agencies_site: 'Сайт /agencies',
  agencies_vk: 'VK → агентствам',
  partner_site: 'Сайт /agencies (партнёр)',
  goal_guide: 'Страница подарка',
  checklist: 'Чек-лист',
  process_map: 'Карта процесса',
};
const sourceLabel = (raw) => SOURCES[raw] || raw || 'Telegram (без метки)';

const MENU = 'Я бот TAINA Studio. Помогаю навести порядок в процессах.\n\nНапишите «разбор» — задам три коротких вопроса и передам Маргарите.\nИли: «чек-лист», «гайд», «цена».';
const Q1 = 'Какой процесс хотите разобрать? Например: приём брифа, смета, работа с подрядчиками, согласование правок, онбординг продюсера.';
const Q2 = 'Сколько человек в команде и кто отвечает за процесс?';
const Q3 = 'Как удобно связаться и когда? Напишите Telegram/телефон/почту и удобное время.';

function firstTouch(source, isPartner) {
  if (isPartner) return 'Здравствуйте! Это бот TAINA Studio. Если у вас есть клиенты, у которых заявки, брифы или знания живут в переписке и таблицах, — можем обсудить партнёрство или субподряд.\n\nНапишите «партнёр» — передам Маргарите.';
  if (source.startsWith('agencies')) return 'Здравствуйте! Это бот TAINA Studio. Помогаю event-, production- и creative-агентствам навести порядок в проектах: брифы, сметы, подрядчики, правки.\n\nХотите разобрать один процесс? Напишите «разбор» — задам три коротких вопроса. 60 минут, 5 000 ₽, возврат 7 дней.';
  return MENU;
}

function csv(value) {
  return '"' + String(value ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
}

async function saveLead(env, lead) {
  if (!env.ANALYTICS) return;
  const ts = Date.now();
  await env.ANALYTICS.put(`lead:item:${ts}:${crypto.randomUUID().slice(0, 8)}`, JSON.stringify({ ts, ...lead }), { expirationTtl: TTL });
}

async function handleOwnerMedia(env, msg) {
  const photo = msg.photo && msg.photo[msg.photo.length - 1];
  const file = photo || msg.document || msg.video || msg.voice || msg.audio;
  if (!file) return false;
  let kind = 'file', ext = 'bin', mime = 'application/octet-stream';
  if (photo) { kind = 'photo'; ext = 'jpg'; mime = 'image/jpeg'; }
  else if (msg.document) { kind = 'document'; ext = (msg.document.file_name || 'file').split('.').pop() || 'bin'; mime = msg.document.mime_type || mime; }
  else if (msg.video) { kind = 'video'; ext = 'mp4'; mime = 'video/mp4'; }
  else if (msg.voice) { kind = 'voice'; ext = 'ogg'; mime = 'audio/ogg'; }
  else if (msg.audio) { kind = 'audio'; ext = 'mp3'; mime = 'audio/mpeg'; }
  const info = await tg(env, 'getFile', { file_id: file.file_id });
  if (!info.ok || !info.result || !info.result.file_path) {
    await sendOwner(env, 'Не смогла скачать файл из Telegram. Пришли ещё раз, пожалуйста.');
    return true;
  }
  try {
    const fr = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${info.result.file_path}`);
    const buf = await fr.arrayBuffer();
    if (buf.byteLength > 19 * 1024 * 1024) {
      await sendOwner(env, 'Файл больше 19 МБ — Telegram не даёт скачать. Пришли, пожалуйста, меньше или сожми.');
      return true;
    }
    const id = crypto.randomUUID().slice(0, 12);
    await env.ANALYTICS.put(`upload:data:${id}`, buf, { expirationTtl: TTL });
    const name = (msg.document && msg.document.file_name) || `${kind}-${id}.${ext}`;
    await addInbox(env, {
      type: 'upload', kind, id, name, ext, mime, size: buf.byteLength,
      caption: msg.caption || '', from: msg.from?.id || OWNER_ID, messageId: msg.message_id,
      fileId: file.file_id,
    });
    if (kind === 'voice' && !msg.caption) {
      await sendOwner(env, 'Голосовое сохранила. Пока не расшифровываю — если это важно, продублируй текстом.');
    } else {
      await sendOwner(env, `Получила и сохранила: ${name} (${Math.round(buf.byteLength / 1024)} КБ). Передала агенту — он заберёт файл в работу.`);
    }
  } catch (error) {
    await sendOwner(env, 'Не смогла сохранить файл из-за ошибки. Пришли ещё раз, пожалуйста.');
  }
  return true;
}

async function handleOwnerMessage(env, msg) {
  const text = (msg.text || '').trim();
  await addInbox(env, { type: 'owner_message', text, caption: msg.caption || '', from: OWNER_ID, messageId: msg.message_id, username: msg.from?.username || '' });
  if (await handleOwnerMedia(env, msg)) return;
  if (!text) {
    await sendOwner(env, 'Я вижу сообщение, но не могу его прочитать. Напиши текстом, пожалуйста.');
    return;
  }
  const lower = text.toLowerCase();
  if (lower.includes('статус')) {
    const paused = Boolean(await env.ANALYTICS.get('pub:paused'));
    const approved = Boolean(await env.ANALYTICS.get('design:approved'));
    await sendOwner(env, `Статус: публикации ${paused ? 'на паузе' : 'включены'}; дизайн ${approved ? 'утверждён' : 'на согласовании'}. Сообщения и фото сохраняются; агент заберёт их при следующей проверке.`);
    return;
  }
  if (lower.includes('отчёт') || lower.includes('отчет') || lower.includes('что сделано')) {
    await sendOwner(env, 'Коротко: альбомы 16–28.12 и новогодний подарок готовы; дизайн v2 пересобран (6 альбомов, 18 страниц); публикации на паузе до «дизайн ок». Полный отчёт — в веб-чате, файл report-2026-12-18.md. Сообщение передала агенту.');
    return;
  }
  if (lower.includes('пауза')) {
    await env.ANALYTICS.put('pub:paused', new Date().toISOString());
    await sendOwner(env, 'Пауза включена: публикации не выйдут, пока не снимут. Сообщение сохранила.');
    return;
  }
  if (lower.includes('дизайн ок') || lower.includes('дизайн утвержд')) {
    await env.ANALYTICS.put('design:approved', new Date().toISOString());
    await sendOwner(env, 'Принято: дизайн утверждён. Агент обновит расписание и снимет паузу в дневное окно. Если ещё не прислала фото — пришли их в этот чат, они сохранятся.');
    return;
  }
  if (lower.includes('возобнов')) {
    const approved = Boolean(await env.ANALYTICS.get('design:approved'));
    await sendOwner(env, approved ? 'Дизайн утверждён. Снять паузу и обновить расписание — задача агента; напиши в веб-чат или дождись проверки.' : 'Сначала нужно «дизайн ок»: старый дизайн не публикуем.');
    return;
  }
  if (lower.includes('помощь') || lower.includes('команды') || lower === 'help') {
    await sendOwner(env, 'Команды: «статус», «отчёт», «пауза», «дизайн ок». Можно присылать фото и файлы — сохраняю и передаю агенту. Всё остальное тоже передаю; ответ придёт сюда или в веб-чат.');
    return;
  }
  await sendOwner(env, 'Принято, передала агенту. Ответ появится здесь или в веб-чате; если срочно — напиши в веб-чате.');
}

async function handleLeadMessage(env, msg) {
  const chatId = String(msg.chat.id);
  const user = msg.from || {};
  const text = (msg.text || '').trim();
  const lower = text.toLowerCase();
  const sessionRaw = await env.ANALYTICS.get(`lead:session:${chatId}`);
  const session = sessionRaw ? JSON.parse(sessionRaw) : null;
  const saveSession = async (s) => env.ANALYTICS.put(`lead:session:${chatId}`, JSON.stringify(s), { expirationTtl: 3600 });
  const userName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
  const contact = user.username ? `@${user.username}` : 'см. переписку';

  if (text.startsWith('/start')) {
    const payload = (text.split(' ')[1] || '').trim();
    await saveSession({ step: 0, source: payload || 'telegram', data: {} });
    await send(env, chatId, firstTouch(payload, payload.startsWith('partner')));
    return;
  }
  if (session && session.step >= 1 && session.step <= 3) {
    if (session.step === 1) { session.data.topic = text; session.step = 2; await saveSession(session); await send(env, chatId, Q2); return; }
    if (session.step === 2) { session.data.team = text; session.step = 3; await saveSession(session); await send(env, chatId, Q3); return; }
    if (session.step === 3) {
      session.data.contact = text;
      const lead = {
        date: new Date().toISOString().slice(0, 16).replace('T', ' '),
        source: sourceLabel(session.source), channel: 'telegram_bot', campaign: session.source || 'telegram',
        name: userName, contact, company: '', role: '', topic: session.data.topic || '',
        stage: 'new', next_step: 'связаться и согласовать разбор', amount_rub: '5000',
        notes: `Команда: ${session.data.team || '—'}. Связь: ${session.data.contact || '—'}.`,
      };
      await saveLead(env, lead);
      await env.ANALYTICS.delete(`lead:session:${chatId}`);
      await sendOwner(env, `Новый лид из Telegram-бота\n\nИмя: ${lead.name || '—'}\nКонтакт: ${lead.contact}\nИсточник: ${lead.source}\nПроцесс: ${lead.topic}\nКоманда: ${session.data.team || '—'}\nСвязь: ${session.data.contact || '—'}\n\nЛид сохранён; агент заберёт его в журнал.`);
      await send(env, chatId, 'Спасибо! Записал(а). Маргарита свяжется с вами по оставленному контакту, чтобы согласовать время разбора.');
      return;
    }
  }
  if (lower.includes('партн') || lower.includes('субподряд') || lower.includes('сотруднич')) {
    const lead = { date: new Date().toISOString().slice(0, 16).replace('T', ' '), source: sourceLabel(session?.source || 'telegram'), channel: 'telegram_bot', campaign: session?.source || 'telegram', name: userName, contact, company: '', role: '', topic: 'партнёрство / субподряд', stage: 'partner', next_step: 'обсудить партнёрство', amount_rub: '', notes: `Сообщение: ${text}` };
    await saveLead(env, lead);
    await sendOwner(env, `Новое предложение о партнёрстве из Telegram-бота\n\nИмя: ${lead.name || '—'}\nКонтакт: ${lead.contact}\nСообщение: ${text}`);
    await send(env, chatId, 'Спасибо! Передал(а) Маргарите. Она свяжется с вами в Telegram.');
    return;
  }
  if (lower.includes('разбор') || lower.includes('разобрать') || lower.includes('консультац') || lower.includes('аудит')) {
    await saveSession({ step: 1, source: session?.source || 'telegram', data: { name: userName, username: user.username ? '@' + user.username : '' } });
    await send(env, chatId, Q1);
    return;
  }
  if (lower.includes('чек')) { await send(env, chatId, 'Чек-лист «7 признаков, что процесс пора разбирать»: https://taina-site.pages.dev/checklist'); return; }
  if (lower.includes('гайд') || lower.includes('подар') || lower.includes('цел') || lower.includes('новогод')) { await send(env, chatId, 'Практикум «Год без хаоса» — бесплатно, без почты и регистрации: https://taina-site.pages.dev/goal-guide'); return; }
  if (lower.includes('цен') || lower.includes('стоимост') || lower.includes('сколько стоит')) { await send(env, chatId, 'Разбор одного процесса: 60 минут, карта процесса, узкие места и до трёх рекомендаций. 5 000 ₽. Если не понравится — верну 5 000 ₽ в течение 7 дней. Напишите «разбор» — задам три вопроса.'); return; }
  if (!text) { await send(env, chatId, 'Я пока читаю только текст. Напишите, пожалуйста, текстом.'); return; }
  await send(env, chatId, MENU);
}

async function handleCallback(env, cb) {
  const value = cb.data || '';
  await tg(env, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'Принято' });
  await addInbox(env, { type: 'callback', data: value, from: cb.from?.id || 0 });
  if (cb.from && String(cb.from.id) === OWNER_ID) {
    if (value.startsWith('photo_ok:design')) {
      await env.ANALYTICS.put('design:approved', new Date().toISOString());
      await sendOwner(env, 'Принято: дизайн утверждён. Агент обновит расписание и снимет паузу в дневное окно.');
      return;
    }
    if (value.startsWith('photo_ok:')) { await sendOwner(env, `Принято: фото/альбом ${value.split(':')[1]?.toUpperCase() || ''} утверждён.`); return; }
    if (value.startsWith('photo_edit:')) { await sendOwner(env, `Жду правку к ${value.split(':')[1]?.toUpperCase() || ''}: напиши, что изменить.`); return; }
    if (value.startsWith('text_ok:')) { await sendOwner(env, `Принято: текст ${value.split(':')[1]?.toUpperCase() || ''} утверждён.`); return; }
    if (value.startsWith('text_edit:')) { await sendOwner(env, `Жду правку к ${value.split(':')[1]?.toUpperCase() || ''}: напиши, что изменить.`); return; }
    await sendOwner(env, 'Принято.');
  }
}

export async function handleWebhook(request, env) {
  if (request.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const secret = env.WEBHOOK_SECRET || env.STATS_KEY;
  if (!secret || request.headers.get('x-telegram-bot-api-secret-token') !== secret) return new Response('forbidden', { status: 403 });
  if (!env.ANALYTICS) return new Response('not configured', { status: 503 });
  let update;
  try { update = await request.json(); } catch { return new Response('bad json', { status: 400 }); }
  try {
    if (update.callback_query) await handleCallback(env, update.callback_query);
    else if (update.channel_post) {
      const post = update.channel_post;
      const photo = post.photo && post.photo[post.photo.length - 1];
      if (photo || post.document) {
        const saved = await handleChannelMedia(env, post);
        if (saved) await sendOwner(env, `Сохранила файл из канала: ${saved}.`);
      }
    } else if (update.message) {
      if (String(update.message.from?.id) === OWNER_ID) await handleOwnerMessage(env, update.message);
      else await handleLeadMessage(env, update.message);
    }
  } catch (error) {
    await addInbox(env, { type: 'error', error: String(error) });
  }
  return new Response('ok', { status: 200 });
}

async function handleChannelMedia(env, msg) {
  const photo = msg.photo && msg.photo[msg.photo.length - 1];
  const file = photo || msg.document;
  if (!file) return '';
  const info = await tg(env, 'getFile', { file_id: file.file_id });
  if (!info.ok || !info.result?.file_path) return '';
  try {
    const fr = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${info.result.file_path}`);
    const buf = await fr.arrayBuffer();
    if (buf.byteLength > 19 * 1024 * 1024) return '';
    const id = crypto.randomUUID().slice(0, 12);
    await env.ANALYTICS.put(`upload:data:${id}`, buf, { expirationTtl: TTL });
    const name = (msg.document && msg.document.file_name) || `photo-${id}.jpg`;
    await addInbox(env, { type: 'upload', kind: photo ? 'photo' : 'document', id, name, ext: photo ? 'jpg' : 'bin', mime: photo ? 'image/jpeg' : 'application/octet-stream', size: buf.byteLength, caption: msg.caption || '', from: 'channel' });
    return name;
  } catch { return ''; }
}

export async function handleInbox(request, env) {
  if (!keyAuth(request, env)) return new Response('not found', { status: 404 });
  if (!env.ANALYTICS) return new Response('not configured', { status: 503 });
  const url = new URL(request.url);
  const since = Number(url.searchParams.get('since') || 0);
  const items = [];
  for (const prefix of ['inbox:', 'lead:item:']) {
    let cursor;
    do {
      const page = await env.ANALYTICS.list({ prefix, cursor });
      for (const k of page.keys) {
        const ts = Number(k.name.split(':')[1] || 0);
        if (ts >= since) {
          const raw = await env.ANALYTICS.get(k.name);
          if (raw) { try { items.push({ key: k.name, ts, data: JSON.parse(raw) }); } catch { /* ignore */ } }
        }
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
  items.sort((a, b) => a.ts - b.ts);
  return new Response(JSON.stringify({ now: Date.now(), count: items.length, items: items.slice(0, 300) }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}

export async function handleUpload(request, env) {
  if (!keyAuth(request, env)) return new Response('not found', { status: 404 });
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[a-zA-Z0-9_-]{6,32}$/.test(id)) return new Response('bad id', { status: 400 });
  const buf = await env.ANALYTICS.get(`upload:data:${id}`, { type: 'arrayBuffer' });
  if (!buf) return new Response('not found', { status: 404 });
  return new Response(buf, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(buf.byteLength) } });
}

function toBase64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function handleUploadJson(request, env) {
  if (!keyAuth(request, env)) return new Response('not found', { status: 404 });
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[a-zA-Z0-9_-]{6,32}$/.test(id)) return new Response('bad id', { status: 400 });
  const buf = await env.ANALYTICS.get(`upload:data:${id}`, { type: 'arrayBuffer' });
  if (!buf) return new Response('not found', { status: 404 });
  const body = JSON.stringify({ id, size: buf.byteLength, b64: toBase64(buf) });
  return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8' } });
}

// Кусок файла: большие ответы с этой сети обрываются на ~24 КБ, поэтому
// синхронизация забирает файл частями по 12–16 КБ.
export async function handleUploadChunk(request, env) {
  if (!keyAuth(request, env)) return new Response('not found', { status: 404 });
  const url = new URL(request.url);
  const id = url.searchParams.get('id') || '';
  if (!/^[a-zA-Z0-9_-]{6,32}$/.test(id)) return new Response('bad id', { status: 400 });
  const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
  const len = Math.min(16000, Math.max(1, Number(url.searchParams.get('len') || 12000)));
  const buf = await env.ANALYTICS.get(`upload:data:${id}`, { type: 'arrayBuffer' });
  if (!buf) return new Response('not found', { status: 404 });
  const bytes = new Uint8Array(buf);
  const slice = bytes.subarray(offset, Math.min(bytes.length, offset + len));
  const body = JSON.stringify({ id, offset, total: bytes.length, len: slice.length, b64: toBase64(slice) });
  return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
