# TAINA Telegram relay + бот + автопостинг (Cloudflare Worker)

Этот Worker — фактический текущий контур Telegram-автоматизации TAINA (не заменяет Node-сервис `content-autopilot`, а дополняет его):

- **relay** для Telegram Bot API (`/bot<token>/...`, `/file/bot<token>/...`), чтобы бот работал из сети, где `api.telegram.org` недоступен напрямую;
- **webhook-бот 24/7** `@taina_sales_bot`: сообщения владельца, фото/файлы, команды «статус», «отчёт», «пауза», «дизайн ок», приём лидов («разбор» → 3 вопроса), уведомления владельца; данные — в KV;
- **автопубликация Telegram** по расписанию (`publish-schedule.js`): только 09:00–21:00 МСК, окно догона 6 часов, пауза через KV (`pub:paused`), уведомления владельца; медиа — `https://taina-site.pages.dev/img/posts-v4/...`;
- **аналитика сайта**: `/track`, `/stats` (без cookies/IP);
- **синхронизация**: `tools/telegram-sync.mjs` в рабочем пространстве забирает сообщения/фото/лиды; код Worker сам файлы в workspace не пишет.

## Файлы

| Файл | Назначение |
|---|---|
| `worker.js` | маршрутизация, relay Telegram, `/track`, `/stats`, `/schedule`, cron |
| `bot-webhook.js` | webhook-бот: владелец, лиды, загрузки, команды, callback-кнопки |
| `publish-schedule.js` | расписание Telegram-постов (генерируется `tools/build-publish-schedule.mjs`) |
| `wrangler.toml` | имя Worker, KV binding `ANALYTICS`, cron `*/5 * * * *` |

## Секреты и окружение

В Cloudflare задаются секретами (не в Git):

- `BOT_TOKEN` — токен `@taina_sales_bot`;
- `STATS_KEY` — ключ для `/stats`, `/schedule`, `/inbox` и заголовка `x-stats-key`;
- `WEBHOOK_SECRET` — секрет Telegram webhook (если не задан, используется `STATS_KEY`).

Конфигурация: `SITE_ORIGIN` в `wrangler.toml`; KV namespace `ANALYTICS` (id в `wrangler.toml`).

## Деплой

```bash
cd content-autopilot/infra/telegram-relay
npx wrangler deploy
```

Webhook Telegram:<br>
`https://taina-telegram-relay.ritarakunova-1dc.workers.dev/tg/webhook`

Регистрация webhook выполняется только осознанно (см. корневой `README`/`DEPLOYMENT`); Worker не регистрирует и не удаляет webhook сам.

## Состояние на 19.12.2026

- Worker задеплоен и обслуживает бота/аналитику/расписание.
- **Автопубликация на паузе** (`pub:paused`): p2 и p1 не вышли; посты ждут ответов владельца на интервью и «ок»; ночью cron не публикует.
- **Реальные посты через новый Telegram-автопостинг не публиковались** (пауза); ручные посты 11.12/15.12 были до этой схемы.
- **VK не автоматизируется**: пакеты для SMMplanner/вручную — в `deliverables/vk-packages/`; аккаунт VK не трогаем.
- Автотестов на Worker в этом репозитории нет; проверка — синтаксис + ручные/E2E-проверки через релевантные сценарии. Не считать это production-гарантией.
- Расписание в `publish-schedule.js` содержит прошедшие даты p2/p1; пока пауза включена, они не публикуются. Владелец/агент обновляет даты перед снятием паузы.

## Ограничения

- Один Telegram-бот — один webhook: этот Worker использует `@taina_sales_bot`; не регистрировать его webhook на другом сервисе.
- Не публиковать посты/не менять расписание без «ок» владельца; ночью — не публиковать.
- Секреты не печатать в логах и не коммитить; `stat`/inbox доступны только по `x-stats-key`.
