# TAINA Content Autopilot — troubleshooting

Короткие действия для типовых сбоев. Секреты (токены, chat id, пароли) не присылать в чат/тикеты; проверять на сервере.

## Кнопка «висит» / не реагирует

1. Проверить, что callback доходит до **правильного** экземпляра: `TELEGRAM_POLLING` и webhook не включены одновременно; у бота один активный способ получения обновлений.
2. Проверить `getWebhookInfo` (webhook-режим): URL совпадает с сервисом, `pending_update_count` не растёт, ошибок доставки нет.
3. Проверить логи: `docker compose logs -f smm` (или `docker logs smm`). Искать `Could not acknowledge`, `Callback failed`, `poll failed`.
4. Убедиться, что `TELEGRAM_APPROVER_ID` — user ID владельца, `TELEGRAM_CHAT_ID` — положительный ID личного чата; кнопки из группы/канала отклоняются.
5. Если кнопка старая (сообщение от прошлого запуска/другого превью), это ожидаемо: придёт «Нет доступа или пост устарел», действие не запускается.

## Webhook/polling конфликт, 409, Telegram 409

- У бота не может быть одновременно webhook и polling. Проверить `TELEGRAM_POLLING` и `getWebhookInfo`.
- Сервис **не** удаляет активный webhook сам. Для polling: либо снять webhook вручную после согласования, либо `TELEGRAM_POLLING_ALLOW_DELETE_WEBHOOK=true` (осознанно).
- В polling-режиме `/telegram/webhook` отвечает 409 — это нормально.
- Не переиспользовать токен другого бота (например, `@taina_sales_bot`): один токен — один потребитель обновлений.

## `callback_query` обработан, но публикации нет

- Проверить `/autopost/status` и `content-plan.json`: статус `needs_review`/`failed`/`publishing` — автоматического повтора нет.
- `needs_review`: проверить Telegram/VK глазами; затем `node scripts/resolve-autopost.js resolve --post-id=... --decision=published|failed|cancelled --note="что проверено"`.
- Ошибка VK: `results.vk`/`errors`; проверить токен/права/лимиты; при недоступности VK Telegram уже мог выйти (`partial: true`) — не публиковать Telegram повторно.
- Ошибка Telegram: таймаут 15 с / сеть; проверить `npm run network-check` в среде запуска.

## Handoff не приходит

- Проверить `/pending`: файл `PENDING_FILE` существует и внутри `PERSISTENT_DATA_DIR`.
- `needs_review` — не повторять автоматически: `node scripts/resolve-pending.js status|resolve --decision=... --note=...`.
- `/check/now` требует `Authorization: Bearer $INTERNAL_API_SECRET`; `ENABLE_CRON=false` — это нормально по умолчанию.
- Для даты нет поста в календаре или дата старше 2026-12-01 — черновик не создаётся (защита от устаревшего календаря).

## `/ready` = 503

Смотреть поля `missing`/`invalid` в ответе (секреты не выводятся):

- `PERSISTENT_DATA_DIR` отсутствует или `PENDING_FILE` вне него → исправить env/volume.
- `PENDING_FILE` не пишется → права/volume/read-only.
- `TELEGRAM_WEBHOOK_SECRET` отсутствует в webhook-режиме → добавить; в polling-режиме не требуется.
- `AUTOPOST_PLAN_FILE` не найден/невалиден, вне `PERSISTENT_DATA_DIR`, лог/медиа вне volume или недоступны → исправить путь/план/права. При `ENABLE_AUTOPOST=true` это блокирует готовность осознанно.
- `TELEGRAM_CHAT_ID` отрицательный/групповой или `TELEGRAM_APPROVER_ID` не число → исправить.

## `Another TAINA SMM instance is already running`

- Запущен второй процесс/контейнер с тем же `PERSISTENT_DATA_DIR`. Оставить **один**.
- Проверить `docker compose ps`; lock-файл `<data>/.taina-smm.lock`. Не удалять lock вручную при живом процессе: это защита от двойной публикации.
- Если процесс точно упал, а lock остался: lock определит stale по PID/hostname/возрасту и заменит сам; при необходимости остановить контейнер и запустить один.

## Пропали публикации/состояние после рестарта

- Проверить, что volume реально смонтирован в `/data` (`docker inspect`), а не в анонимный слой контейнера.
- `PERSISTENT_DATA_DIR` и все `AUTOPOST_*` пути — внутри volume.
- Восстановить из backup (`scripts/restore-data.sh`), остановив сервис; после — один экземпляр, `/health`, `/ready`.
- `publishing`/`creating_draft`/`handoff_dispatching` после сбоя → `needs_review`; это не потеря, а защита от дубля. Проверить каналы вручную.

## Telegram API timeout / `fetch failed`

- Запустить `npm run network-check` **в среде запуска** (сервер/контейнер), не на компьютере владельца.
- Проверить DNS/HTTPS до `api.telegram.org`; при необходимости proxy: `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY`, `NODE_USE_ENV_PROXY=1` (Node 24+); перезапустить сервис.
- Таймаут не ретраится автоматически: это защита от дублей. Проверить, дошло ли сообщение, вручную.

## VK: фото не публикуются / `mediaSkipped`

- Для загрузки фото нужен `VK_USER_TOKEN` (пользовательский токен); `VK_TOKEN` сообщества не умеет загружать фото.
- Без `VK_USER_TOKEN` пост с медиа выходит текстом, `partial: true`, `mediaSkipped: true` — это видно в `content-plan.json`, `/autopost/log` и статусе. Это не «полный успех».
- Проверить права: `photos`, `wall`; `VK_GROUP_ID` — числовой ID сообщества.
- `VK wall.post` ошибка: смотреть `errors` в плане; не повторять Telegram.

## Длинный текст / подпись

- Autoposter: текст до 2000 символов; подпись к фото >1024 уходит отдельным сообщением; альбом 2–10 фото; >10 отклоняется валидацией.
- Handoff: copy-ready сообщение делится на части ≤4096; кнопка SMMplanner — в последнем. Черновик длиннее лимита Telegram нужно сократить/разбить в календаре.

## Двойная публикация / подозрение на дубль

- Проверить `operationId` в плане/логе; повторные callback при `published`/`failed`/`needs_review`/`publishing` не запускают действие.
- Не удалять `needs_review` и не нажимать кнопки повторно «чтобы дошло»: сначала проверить каналы.
- Если два экземпляра сервиса с одним volume — остановить лишний; single-instance lock должен был не пустить второй.
- Для расследования сохранить `content-plan.json`, `autopost-log.jsonl`, `pending.json` и логи контейнера (без токенов).

## CI зелёный, а production не работает

Это ожидаемо: CI проверяет код/сборку/локальные фейковые API и не доказывает доступность Telegram/VK с сервера. Нужны проверки из `DEPLOYMENT.md`: `/ready`, `network-check` на сервере, реальный пилот с разрешения владельца.
