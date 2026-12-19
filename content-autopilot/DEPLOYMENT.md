# TAINA Content Autopilot — deployment

Статус на 19.12.2026: **код и тесты готовы; production-развёртывание не подтверждено.** Ниже — безопасная последовательность для существующего Docker-хоста TAINA. **Текущий хостинг TAINA — UFO** (VPS Brachium[RU], `45.12.114.222`); миграция с UFO не предлагается без технической причины.

## 0. Фактический режим и границы

- **Mode A — SMMplanner handoff** — фактический режим сервиса по умолчанию: черновик → согласование владельца в личном Telegram → copy-ready текст → ручное размещение в SMMplanner. Токены каналов не требуются; сервис ничего не публикует.
- **Mode B — direct autoposter** — opt-in внутренний инструмент: после явного «Опубликовать» публикует в Telegram-канал и/или VK. По умолчанию выключен и dry-run. Не включать, пока handoff-режим не проверен и владелец не дал отдельное согласие.
- Режимы не объединяются. `ENABLE_CRON` управляет только handoff; `ENABLE_AUTOPOST` — только autoposter.
- В текущем рабочем контуре владельца Telegram-автопостинг идёт через отдельный Cloudflare Worker (вне default-ветки этого репозитория) и стоит на паузе; VK — вручную через SMMplanner. Этот сервис в production сейчас не запущен.

## 1. Что нужно на хосте

- Docker + Docker Compose.
- Постоянный volume `/data` (не tmpfs, не каталог внутри контейнера).
- Ровно **один** экземпляр сервиса на каталог данных: JSON-состояние не имеет распределённой блокировки. Дополнительно при старте берётся lock-файл `/data/.taina-smm.lock`; второй процесс с тем же volume завершится с ошибкой.
- HTTPS перед сервисом (Caddy). Наружу открывать только HTTPS; порт приложения — на `127.0.0.1`.
- Отдельный Telegram-бот для Content Autopilot. **Не использовать токен `@taina_sales_bot` или другого бота, у которого уже есть webhook**: у бота может быть один активный способ получения обновлений; это приведёт к конфликту webhook и потере/дублированию callback.
- Исходящий HTTPS до `api.telegram.org` (для handoff и Telegram-публикаций) и `api.vk.com` (для VK). Проверять из среды запуска: `npm run network-check` на сервере/в контейнере. VPN на компьютере владельца не исправляет сеть сервера.

## 2. Секреты и окружение

Скопировать `content-autopilot/.env.example` в `content-autopilot/.env` на сервере (права 600, не коммитить).

Обязательные для handoff (Mode A):

| Переменная | Значение |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Токен **отдельного** бота Content Autopilot |
| `TELEGRAM_CHAT_ID` | Личный private chat владельца (положительный числовой ID) |
| `TELEGRAM_APPROVER_ID` | Telegram user ID владельца (числовой) |
| `INTERNAL_API_SECRET` | Отдельный случайный bearer-секрет для ручных API |
| `PERSISTENT_DATA_DIR` | `/data` |
| `PENDING_FILE` | `/data/pending.json` (внутри `PERSISTENT_DATA_DIR`) |
| `TELEGRAM_WEBHOOK_SECRET` | Случайный секрет заголовка Telegram (обязателен в webhook-режиме; не нужен в polling) |

Для Mode B дополнительно: `ENABLE_AUTOPOST=true`, `AUTOPOST_DRY_RUN=true` (сначала), `AUTOPOST_REQUIRE_APPROVAL=true`, `AUTOPOST_PLAN_FILE=/data/content-plan.json`, `AUTOPOST_MEDIA_DIR=/data/media`, `AUTOPOST_LOG=/data/autopost-log.jsonl`, `TELEGRAM_CHANNEL_ID`, `VK_TOKEN`, `VK_GROUP_ID`, для фото VK — `VK_USER_TOKEN`.

Не задавать в production тестовые `TELEGRAM_API_BASE`, `VK_API_BASE`, `POSTS_FILE` — они нужны только для фейковых E2E.

## 3. Сборка и запуск

```sh
# из корня репозитория
docker build -t taina-content-autopilot .
# или
docker compose -f docker-compose.example.yml up -d --build
```

`docker-compose.example.yml` — шаблон: один сервис `smm`, volume `smm-data:/data`, `env_file: ./content-autopilot/.env`, healthcheck, `deploy.replicas: 1`. Значения — заглушки; перед запуском заменить домен/пути/секреты. Caddy — отдельно (см. `content-autopilot/Caddyfile.example`), либо существующий Caddy на хосте; в примере compose порт приложения опубликован только на `127.0.0.1:3000`.

Ручной запуск без compose:

```sh
docker run -d --name smm \
  --env-file content-autopilot/.env \
  -v smm-data:/data \
  -p 127.0.0.1:3000:3000 \
  --restart unless-stopped \
  taina-content-autopilot
```

## 4. Проверка перед webhook/публикациями

1. `docker compose ps` — один контейнер `smm`, статус healthy.
2. `curl -fsS http://127.0.0.1:3000/health` → 200.
3. `curl -fsS http://127.0.0.1:3000/ready` → 200; проверить:
   - `storageWritable: true`, `persistentStorageDirectoryConfigured: true`,
   - `singleInstanceRequired: true`,
   - `telegramMode: "webhook"` (или `polling`),
   - при `ENABLE_AUTOPOST=true`: `autopost.enabled: true`, `autopost.storageOk: true`, `autopost.planOk: true`, `autopost.logWritable: true`, `autopost.mediaDirOk: true`.
4. `docker exec smm node scripts/network-check.js` — Telegram/VK доступны из контейнера. Если Telegram недоступен — не регистрировать webhook и не включать публикации; разобраться с сетью/proxy.
5. Проверить, что том смонтирован (`docker inspect -f '{{json .Mounts}}' smm`), а `/data` не пустой после первого запуска (появятся lock, pending при handoff).
6. Проверить, что запущен ровно один экземпляр: `docker compose ps`; второй контейнер с тем же volume не стартует (single-instance lock).

## 5. Telegram: webhook или polling

**Webhook (по умолчанию).** Регистрировать только после `/health`, `/ready`, сетевой проверки и отдельного согласования владельца. Код сам webhook не регистрирует.

```bash
curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://YOUR-PUBLIC-APP-URL/telegram/webhook" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getWebhookInfo"
```

Проверить `"ok": true`, `url`, отсутствие ошибок; токен не светить в истории/скриншотах. Не использовать один webhook для двух сервисов.

**Polling (если входящий webhook недоступен).** `TELEGRAM_POLLING=true`. Маршрут `/telegram/webhook` отвечает 409. Polling не удаляет активный webhook: если `getWebhookInfo` показывает URL, polling не стартует. Удаление — только при явном `TELEGRAM_POLLING_ALLOW_DELETE_WEBHOOK=true` после согласования. Не включать polling и webhook одновременно.

## 6. Безопасный пилот Mode A (handoff)

1. `ENABLE_CRON=false`, `ENABLE_AUTOPOST=false`. Запустить сервис, проверить `/health`, `/ready`.
2. Вручную: `POST /check/now` с `Authorization: Bearer $INTERNAL_API_SECRET` (публикация на сегодня по календарю `data/posts.json`).
3. Убедиться, что в личный Telegram пришёл черновик с кнопками; проверить текст/дату.
4. Нажать «Согласовать для SMMplanner»: кнопка отвечает сразу, приходит отдельное copy-ready сообщение; исходный черновик меняет статус.
5. Скопировать текст в SMMplanner, выбрать площадки и время, проверить календарь SMMplanner вручную. Сервис ничего не публикует.
6. Проверить отмену: отдельный черновик → «Отменить» → статус `cancelled`, copy-ready не приходит.
7. Проверить повторное нажатие/рестарт: второй handoff не приходит; состояние сохраняется.
8. Только после этого при необходимости включить `ENABLE_CRON=true` и согласовать расписание.

## 7. Безопасный пилот Mode B (autoposter)

1. Сначала `ENABLE_AUTOPOST=true`, `AUTOPOST_DRY_RUN=true`, `AUTOPOST_REQUIRE_APPROVAL=true`. `/ready` должен быть 200. Dry-run не вызывает сеть и не меняет статусы; проверить `/autopost/log` (dry_run) и `/autopost/status`.
2. Подготовить `/data/content-plan.json` (формат — README) и медиа в `/data/media`; `publishAt` — с часовым поясом; статус `approved`.
3. Перезапустить/дождаться; `POST /autopost/run` с Bearer; проверить, что в личный Telegram пришло превью с кнопками, а в канал ничего не ушло.
4. Убедиться, что при нажатии «Опубликовать»:
   - кнопка отвечает сразу,
   - публикация идёт один раз,
   - превью обновляется,
   - `operationId` и результаты видны в `content-plan.json`/`/autopost/log`.
5. Проверить отмену, повторное нажатие, частичную ошибку (например, VK недоступен) и рестарт. При `publishing`/`needs_review` — только ручной разбор: `node scripts/resolve-autopost.js status|resolve ... --note`.
6. Только после проверки — `AUTOPOST_DRY_RUN=false`; реальные публикации — с отдельного разрешения владельца. Не включать реальную публикацию автоматически при деплое.
7. VK-фото: `VK_USER_TOKEN` обязателен для загрузки фото. Без него пост с медиа выходит текстом с `mediaSkipped`/`partial: true`; это видно в статусе и логе.

## 8. Backup / restore

- Бэкап: `content-autopilot/scripts/backup-data.sh` (том `content-autopilot_smm-data` по умолчанию; переопределить `SMM_VOLUME`). Архив содержит `pending.json`, `content-plan.json`, `autopost-log.jsonl`, медиа. Секреты в бэкап не входят.
- Расписание: cron на хосте, например ежедневно 03:30; хранить 14 дней; внешняя копия — по возможности (rclone/другой хост).
- Восстановление: `scripts/restore-data.sh <архив.tar.gz>` — требует подтверждения `RESTORE`, предварительно делает safety-бэкап текущего тома. **Остановить сервис, оставить ровно один экземпляр после восстановления.**
- После восстановления: `/health`, `/ready`; проверить `pending.json` (нет `creating_draft`/`handoff_dispatching` без `needs_review`), `content-plan.json` (нет `publishing` без `needs_review`), лог. Не удалять `needs_review` и не повторять публикацию автоматически.
- `needs_review` в handoff: `node scripts/resolve-pending.js status|resolve --decision=... --note=...`. В autoposter: `node scripts/resolve-autopost.js status|resolve ... --decision=published|failed|cancelled --note=...` (только после ручной проверки каналов; retry запрещён).

## 9. Rollback

1. Зафиксировать revision/время проблемы; остановить сервис (docker compose stop), чтобы cron/интервал не начали новую операцию. Не удалять volume.
2. Сделать копию `/data` (backup-скрипт или snapshot).
3. Проверить Telegram/VK вручную для всех операций в `creating_draft`/`handoff_dispatching`/`publishing`/`needs_review`.
4. Откатить образ на предыдущий проверенный; volume оставить. Не восстанавливать старый state поверх более нового без анализа потерянных обновлений и риска дублей.
5. Запустить ровно один экземпляр; проверить `/health`, `/ready`, лог.
6. Если state повреждён — остановить, сохранить повреждённую копию для диагностики; не создавать пустой план и не публиковать «наугад».
7. Записать восстановленный revision, время бэкапа, результат health и список `needs_review`.

## 10. Текущее состояние сервера и что осталось владельцу

- Сервер TAINA (UFO) развёрнут 10.12; на 10.12: n8n и SMM-контейнеры запущены, `/health` 200, `/ready` 503 (не хватало Telegram-env), cron SMM выключен, порты только localhost. С 19.12 SSH из среды агента не отвечает (timeout), поэтому актуальное состояние не подтверждено.
- В рамках этой работы **не выполнялись**: подключение к серверу, изменение `/opt/taina`, регистрация webhook, реальные публикации, перезапуск production-контейнера.
- Владельцу/оператору нужно:
  1. Открыть/проверить SSH-доступ к серверу и состояние контейнеров.
  2. Создать отдельного Telegram-бота, получить токен; заполнить env на сервере (не в Git).
  3. Настроить HTTPS-домен/Caddy и persistent volume; проверить `npm run network-check` на сервере.
  4. Собрать образ, запустить один экземпляр, проверить `/health` и `/ready`.
  5. После отдельного согласования — зарегистрировать webhook (или включить polling с явным разрешением на удаление webhook, если он есть).
  6. Для Mode B: решить, нужен ли он; проверить dry-run; при необходимости выдать VK-токены; реальные публикации — с отдельного разрешения.
  7. Настроить backup/cron и проверить восстановление на тестовом volume.
- CI (GitHub Actions) проверяет unit/smoke/e2e, audit, syntax, Docker build и smoke контейнера; **CI не доказывает production-работу** и не заменяет проверку реальных Telegram/VK на сервере.
