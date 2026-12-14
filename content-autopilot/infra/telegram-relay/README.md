# Бесплатный relay для Telegram

## Вариант 1 — Cloudflare Worker (рекомендую)

- Бесплатный план: **100 000 запросов в день**, карта не нужна.
- Не нужен VPS и SSH-доступ к новому серверу.
- Пропускает только Telegram Bot API, чужой токен не обслуживает.
- Наш бот делает ~несколько запросов в минуту — лимит не достигается.

### Что нужно от владельца

1. Создать бесплатный аккаунт Cloudflare (email).
2. Один раз выполнить деплой (5 минут) — команды ниже.
3. Прислать адрес вида `https://taina-telegram-relay.<account>.workers.dev`.

Карта и покупки не нужны.

### Деплой

**Вариант A — через браузер, без терминала:**

1. Cloudflare Dashboard → Workers & Pages → Create Worker.
2. Название `taina-telegram-relay`, Deploy.
3. Edit code → вставить содержимое `worker.js` → Deploy.
4. Settings → Variables → Add secret: имя `BOT_TOKEN`, значение — токен бота.
5. Скопировать адрес `https://taina-telegram-relay.<account>.workers.dev`.

**Вариант B — через терминал:**

```bash
cd content-autopilot/infra/telegram-relay
npx wrangler login
npx wrangler deploy
npx wrangler secret put BOT_TOKEN
```

`BOT_TOKEN` — токен бота (тот же, что `TELEGRAM_BOT_TOKEN` на сервере).

### Подключение на сервере

```bash
RELAY_URL=https://taina-telegram-relay.<account>.workers.dev bash apply.sh
```

Скрипт `apply.sh` сохраняет бэкап env, прописывает `TELEGRAM_API_BASE`,
перезапускает SMM и проверяет `/health/telegram` и логи.
`rollback.sh` возвращает прямой `api.telegram.org`.

Вручную:

```env
TELEGRAM_API_BASE=https://taina-telegram-relay.<account>.workers.dev
```

Затем:

```bash
docker compose up -d --force-recreate smm
curl -s http://127.0.0.1:3000/health/telegram
# ожидается {"ok":true,"latencyMs":...}
```

Проверить с сервера:

```bash
curl -4 -s -o /dev/null -w '%{http_code}\n' https://taina-telegram-relay.<account>.workers.dev
```

Если сервер не видит `workers.dev`, этот вариант не сработает — переходим к WARP.

## Вариант 2 — Cloudflare WARP на сервере

- Бесплатно, без карты.
- Меняет исходящий IP сервера на Cloudflare, Telegram обычно доступен.
- Требует установки на сервер и проверки, что сеть сервера вообще пускает к Cloudflare.

Минус: меняется весь исходящий трафик, а не только Telegram. Ставить только
после проверки и с бэкапом.

## Вариант 3 — бесплатный VPS

- Oracle Cloud Always Free — бесплатно постоянно, но нужны карта и проверка личности, бывают проблемы с capacity.
- Google Cloud e2-micro — бесплатный уровень ограничен регионом и требует карту.
- AWS free tier — 12 месяцев, карта.

Это полноценный сервер, а не лёгкий relay: дольше настраивать, выше риск
списаний при выходе за лимиты. Для одной задачи «дотянуться до Telegram»
Worker проще.

## Вариант 4 — публичные прокси/зеркала Telegram

Не использовать. Это чужие серверы, которые видят трафик и токен.

## Что уже готово

- код Worker: `worker.js`;
- пример конфигурации: `wrangler.toml.example`;
- поддержка `TELEGRAM_API_BASE` в SMM-системе;
- диагностика `/health/telegram`.

## Что проверить после деплоя

1. `curl -4 https://<worker>/` — Worker отвечает (404 без токена — нормально).
2. `/health/telegram` → `ok:true`.
3. В логах нет `poll failed`.
4. Тест: тема → превью → кнопки.
