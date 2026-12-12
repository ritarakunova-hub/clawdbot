const assert = require('node:assert');
const { createAutopostDecision } = require('../src/autoposter/decide');

function makeCallback(overrides = {}) {
  return {
    id: 'cb-1',
    data: 'ap:pub:p1',
    from: { id: '42' },
    message: { message_id: 7, chat: { id: '42' } },
    ...overrides,
  };
}

function setup({ status = 'awaiting_approval', approveResult = { status: 'published' }, approveDelay = 0 } = {}) {
  const calls = [];
  const events = [];
  const plan = {
    posts: [{ id: 'p1', status, preview: { messageId: 7 } }],
  };
  const settings = { planFile: 'plan.json', mediaDir: 'media', telegram: { ownerChat: '42' } };
  let resolveApprove;
  const approvePost = () => {
    events.push('approve');
    calls.push('approve');
    if (!approveDelay) return Promise.resolve(approveResult);
    return new Promise((resolve) => {
      resolveApprove = () => resolve(approveResult);
    });
  };
  const cancelPost = () => {
    calls.push('cancel');
    return Promise.resolve({ status: 'cancelled' });
  };
  const answerCallback = (id, text) => {
    events.push('answer');
    calls.push({ answer: id, text });
    return Promise.resolve();
  };
  const sendMessage = (text) => {
    calls.push({ notify: text });
    return Promise.resolve();
  };
  const removeButtons = (chatId, messageId) => {
    calls.push({ remove: chatId + ':' + messageId });
    return Promise.resolve();
  };
  const isOwner = (cb, chatId, approver, messageId) =>
    cb.from.id === approver && cb.message.chat.id === chatId && cb.message.message_id === messageId;

  const handle = createAutopostDecision({
    getSettings: () => settings,
    loadPlan: () => plan,
    approvePost,
    cancelPost,
    answerCallback,
    sendMessage,
    removeButtons,
    isOwner,
    approverId: '42',
  });
  return { handle, calls, events, plan, releaseApprove: () => resolveApprove && resolveApprove() };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

(async () => {
  {
    const { handle, events } = setup({ approveDelay: 1 });
    handle(makeCallback());
    await tick();
    assert.deepEqual(events.slice(0, 2), ['answer', 'approve'], 'callback подтверждается до публикации');
    console.log('OK: callback подтверждается немедленно, публикация идёт после');
  }

  {
    const { handle, calls } = setup({ approveDelay: 1 });
    handle(makeCallback());
    await tick();
    handle(makeCallback());
    await tick();
    const approveCalls = calls.filter((c) => c === 'approve').length;
    assert.equal(approveCalls, 1, 'второе нажатие не запускает вторую публикацию');
    assert.ok(calls.some((c) => c && String(c.notify).includes('уже обрабатывается')));
    console.log('OK: повторное нажатие блокируется');
  }

  {
    const { handle, calls } = setup();
    handle(makeCallback({ from: { id: '99' } }));
    await tick();
    assert.equal(calls.filter((c) => c === 'approve').length, 0);
    assert.ok(calls.some((c) => c && String(c.notify).includes('нет доступа')));
    console.log('OK: чужой user id не публикует');
  }

  {
    const { handle, calls } = setup();
    handle(makeCallback({ message: { message_id: 8, chat: { id: '42' } } }));
    await tick();
    assert.equal(calls.filter((c) => c === 'approve').length, 0);
    console.log('OK: старое сообщение не публикует');
  }

  {
    const { handle, calls } = setup({ status: 'published' });
    handle(makeCallback());
    await tick();
    assert.equal(calls.filter((c) => c === 'approve').length, 0);
    assert.ok(calls.some((c) => c && String(c.notify).includes('действие недоступно')));
    console.log('OK: опубликованный пост нельзя опубликовать повторно');
  }

  {
    const { handle, calls } = setup({ status: 'published' });
    handle(makeCallback({ data: 'ap:cancel:p1' }));
    await tick();
    assert.equal(calls.filter((c) => c === 'cancel').length, 0);
    console.log('OK: опубликованный пост нельзя отменить');
  }

  {
    const { handle, calls } = setup({ approveResult: { status: 'failed', errors: ['vk: timeout'] } });
    handle(makeCallback());
    await tick();
    await tick();
    const note = calls.map((c) => c && c.notify).filter(Boolean).join(' ');
    assert.match(note, /Не опубликовано: vk: timeout/);
    assert.ok(calls.some((c) => c && c.remove === '42:7'), 'кнопки отключаются');
    console.log('OK: частичная ошибка не выдаётся за успех, кнопки отключаются');
  }

  {
    const { handle, calls } = setup();
    handle(makeCallback({ data: 'ap:cancel:p1' }));
    await tick();
    await tick();
    assert.ok(calls.some((c) => c === 'cancel'));
    assert.ok(calls.some((c) => c && String(c.notify).includes('Отменено')));
    console.log('OK: отмена работает и сообщает результат');
  }

  console.log('All autopost decision checks passed.');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
