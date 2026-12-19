# TAINA Content Autopilot

Сервис согласования контента TAINA и (опционально) прямой публикации в Telegram и VK.

Состояние: **инженерно готов к контролируемому запуску; production-интеграция не подтверждена** (см. «Честный статус» и `SMM_CASE_STUDY.md`).

## Два режима — не смешивать

| | **Mode A — SMMplanner handoff** (фактический режим этого сервиса) | **Mode B — Direct autoposter** (opt-in, внутренний) |
|---|---|---|
| Что делает | Черновик → согласование в личном Telegram владельца → готовый текст для ручного размещения в SMMplanner | Превью в личном Telegram → «Опубликовать» → прямая публикация в Telegram-канал и VK-сообщество |
| Публикует сам? | Нет. Только отдаёт copy-ready текст | Да, после явного подтверждения владельца |
| Токены каналов | Не нужны | Нужны `TELEGRAM_CHANNEL_ID`, `VK_TOKEN`, для фото VK — `VK_USER_TOKEN` |
| Включение | `ENABLE_CRON=true` (по умолчанию false) | `ENABLE_AUTOPOST=true` (по умолчанию false), сначала `AUTOPOST_DRY_RUN=true` |
| Состояние | `PENDING_FILE` | `AUTOPOST_PLAN_FILE` + `AUTOPOST_LOG` |
| Код | `index.js`, `src/telegram.js`, `src/pending.js`, `src/operation-state.js` | `src/autoposter/*`, `index.js` |

**Фактический рабочий режим сервиса — Mode A (handoff).** Он выбран по умолчанию, описан в `DEPLOYMENT.md`, прошёл PR #10 и не требует токенов каналов. **Mode B не включён** и остаётся внутренним инструментом студии. Дополнительно в репозитории лежит фактический текущий Cloudflare-контур (`infra/telegram-relay/`): бот 24/7, приём лидов/фото, Telegram-автопубликация (на паузе), аналитика сайта и relay. Он публикует только Telegram; VK там размещается вручную через SMMplanner. В этом сервисе режимы не объединяются: handoff никогда не публикует, autoposter не подменяет handoff.

## Честный статус (19.12.2026)

- **Код и тесты:** unit, smoke, reliability и HTTP-level E2E с локальными фейковыми Telegram/VK — проходят. CI PR #34 ([run 50502691677](https://github.com/ritarakunova-hub/clawdbot/actions/runs/50502691677)) — success: `npm test`, `npm audit`, compose config, Docker build и smoke контейнера, `node --check`.
- **Реальные Telegram/VK API:** не проверялись в production. Из текущей среды запуска `api.telegram.org` недоступен (таймаут), `api.vk.com` и GitHub доступны; на сервере проверка не выполнена — SSH из этой среды не отвечает.
- **Production-развёртывание:** не выполнялось. Текущий хостинг TAINA — **UFO** (VPS Brachium[RU], `45.12.114.222`); сервер развёрнут 10.12, но контур SMM не был готов (`/ready` 503: не хватало Telegram-env, cron выключен); на 19.12 SSH-handshake не проходит, состояние не подтверждено; миграция с UFO не предлагается без технической причины. Локальный Docker в среде агента отсутствует; Docker-сборка/смоук подтверждены в CI, а не локально.
- **Публикации:** сервис не публиковал реальные посты в рамках этой работы; новых webhook не регистрировал; реальные интеграции требуют действий владельца (см. ниже).
- **Вывод:** **PARTIALLY READY** — код, тесты, документация и safe defaults готовы; production-подтверждение и реальные интеграции — за владельцем/на сервере.

## Быстрый старт (локально)

```sh
cd content-autopilot
npm ci
npm test              # unit + smoke + reliability + HTTP E2E (фейковые API)
npm run network-check # диагностика сети из среды запуска, без токенов
node index.js         # handoff-режим; /health, /ready
```

Для проверки нужен `.env` (см. `.env.example`); секреты не коммитить. Без `PERSISTENT_DATA_DIR` и `PENDING_FILE` внутри него `/ready` вернёт 503.

## Mode A — SMMplanner handoff

1. При `ENABLE_CRON=true` в `CRON_SCHEDULE` (по умолчанию 09:00 Europe/Moscow) сервис ищет публикацию на сегодня. По умолчанию cron выключен; ручной запуск — `POST /check/now` с `Authorization: Bearer $INTERNAL_API_SECRET`.
2. Черновик уходит в личный Telegram владельца с кнопками «Согласовать для SMMplanner» / «Отменить».
3. Владелец нажимает кнопку. Callback проверяется по **четырём** признакам: `TELEGRAM_APPROVER_ID`, `TELEGRAM_CHAT_ID`, `chat.type === "private"` и точный `message_id` черновика.
4. Кнопка подтверждается сразу (`answerCallbackQuery`), затем сервис отправляет отдельное copy-ready сообщение с текстом, площадками и ссылкой на SMMplanner.
5. Владелец вручную размещает текст в SMMplanner. Сервис не публикует в каналы и не хранит токены каналов.
6. Тема без готового текста даёт только напоминание.

Безопасность и восстановление:

- `creating_draft`, `handoff_dispatching`, `topic_reminder_dispatching` пишутся на диск **до** внешнего запроса. При рестарте/таймауте состояние становится `needs_review`; автоматического повтора нет.
- Повторное нажатие/рестарт не дублируют handoff: статус и message_id проверяются, `resolving` защищает от параллельной обработки.
- `needs_review` разбирается только вручную: `node scripts/resolve-pending.js status|resolve`.
- Сообщение-черновик обновляется: кнопки снимаются, появляется статус «Согласовано»; при отмене — «отменён».
- Длинный текст handoff автоматически делится на сообщения ≤4096 символов; кнопка SMMplanner — в последнем.

## Mode B — direct autoposter (opt-in, внутренний)

Публикует посты из плана `/data/content-plan.json` в Telegram-канал и/или VK-сообщество. **По умолчанию выключен и dry-run.**

```env
ENABLE_AUTOPOST=true
AUTOPOST_DRY_RUN=true      # сначала только лог
AUTOPOST_REQUIRE_APPROVAL=true
TELEGRAM_CHANNEL_ID=@channel
VK_TOKEN=...
VK_USER_TOKEN=...          # только для загрузки фото VK
VK_GROUP_ID=...
```

Формат плана:

```json
{
  "timezone": "Europe/Moscow",
  "posts": [{
    "id": "2026-12-22-p4",
    "publishAt": "2026-12-22T12:00:00+03:00",
    "channels": ["telegram", "vk"],
    "text": "Текст поста до 2000 символов",
    "media": ["2026-12-22/cover.png"],
    "status": "approved"
  }]
}
```

Правила:

- `publishAt` обязан содержать часовой пояс (`Z` или `±hh:mm`); время без пояса отклоняется, чтобы сервер в UTC не понял его неверно.
- `id`: буквы/цифры/точка/дефис/подчёркивание, до 48 символов (влезает в callback_data ≤64 байт).
- Медиа: до 10 файлов, только внутри `AUTOPOST_MEDIA_DIR` (path traversal запрещён).
- Текст: до 2000 символов. Подпись к фото >1024 уходит отдельным сообщением; альбом 2–10 фото; >10 отклоняется.
- `status=approved` и время в пределах 6 часов → при `AUTOPOST_REQUIRE_APPROVAL=true` отправляется превью владельцу; без ответа пост ждёт сколько нужно, не публикуется и не отменяется.
- Кнопки: `ap:pub:<id>` / `ap:cancel:<id>`. Callback проверяется по владельцу, private chat, message_id превью и статусу поста. Нажатие подтверждается сразу; публикация идёт после.
- **Двойная публикация исключена:** in-memory lock + сериализация операций + статус `publishing` + `operationId` (UUID) сохраняются до отправки; повторное/устаревшее нажатие не запускает публикацию. После успеха/ошибки превью обновляется, кнопки снимаются.
- **Частичная ошибка:** если Telegram вышел, а VK упал, статус `failed`, `partial: true`, `results` и `errors` сохранены; повторно не публикуется.
- **VK-фото:** без `VK_USER_TOKEN` пост с медиа выходит текстом, `results.vk.mediaSkipped=true`, `partial: true`, в лог и статус владельцу идёт предупреждение. Это сохранённое поведение PR #31; для полноценных фото нужен `VK_USER_TOKEN`.
- **Падение во время публикации:** при рестарте `publishing` → `needs_review`; автоповтора нет; владелец получает уведомление; разбор — `node scripts/resolve-autopost.js status|resolve ... --note`.
- `AUTOPOST_DRY_RUN=true` не вызывает сеть и не меняет статусы.
- UTC/локальное время: сравнение идёт по абсолютному времени; `timezone` — справочное поле плана (проверяется на валидность), расписание cron — в `TIMEZONE`.

### VK-токены

- `VK_TOKEN` — ключ сообщества с правами `photos` и `wall` (текст и `wall.post`).
- `VK_USER_TOKEN` — пользовательский токен для `photos.getWallUploadServer` / `photos.saveWallPhoto`. Без него фото не загружаются (см. выше).
- Права проверяются на реальном сообществе только владельцем; в тестах VK-запросы идут на фейковый сервер. Токены не логируются и вырезаются из ошибок.

## Telegram: webhook или polling

- По умолчанию **webhook**: `POST /telegram/webhook`, заголовок `X-Telegram-Bot-Api-Secret-Token` сравнивается за постоянное время с `TELEGRAM_WEBHOOK_SECRET`.
- **Polling** включается `TELEGRAM_POLLING=true`; webhook-маршрут при этом отвечает 409. Polling использует `getUpdates` с ограниченным retry и backoff.
- Polling **не удаляет существующий webhook молча**: если `getWebhookInfo` показывает URL, polling не стартует. Удаление — только при явном `TELEGRAM_POLLING_ALLOW_DELETE_WEBHOOK=true` после согласования.
- **Нельзя использовать одного бота для двух сервисов**: у бота один webhook. Для Content Autopilot нужен отдельный бот, не `@taina_sales_bot`. Регистрация нового webhook — только после `/health`, `/ready` и отдельного «да» владельца.
- Polling и webhook одновременно запрещены; конфликт webhook → 409/отказ polling, понятная запись в лог.

## Хранение, readiness, один экземпляр

- `PERSISTENT_DATA_DIR` — обязателен; `PENDING_FILE` — внутри него. `/ready` проверяет запись и вложенность.
- При `ENABLE_AUTOPOST=true` `/ready` дополнительно требует: план, лог и медиа внутри `PERSISTENT_DATA_DIR`; план читается и валиден; каталог лога доступен на запись; каталог медиа существует.
- Запись `pending.json` и `content-plan.json` — атомарная (temp + fsync + rename). `autopost-log.jsonl`, `decisions.jsonl` — append-only.
- **Один экземпляр:** JSON-состояние не имеет распределённой блокировки. При старте берётся lock-файл `<PERSISTENT_DATA_DIR>/.taina-smm.lock`; второй процесс с тем же каталогом завершается с ошибкой. Устаревший lock (другой host/PID/возраст) заменяется.
- Потеря/повреждение плана при включённом автопостере → `/ready` 503, ошибка в лог, уведомление владельцу; сервис не создаёт пустой план и не публикует «наугад».

## Сеть и proxy

- `npm run network-check` проверяет DNS/HTTPS до Telegram Bot API, VK API и GitHub из **среды запуска**; токены не нужны.
- VPN на компьютере владельца не исправляет сеть сервера. Проверять на сервере/в контейнере.
- HTTP-таймауты: Telegram 15 с, VK 20 с, polling 30 с. Каждая отправка — одна попытка; автоматического повтора отправок нет. Повторяются только безопасные `getUpdates` (bounded backoff).
- Ошибки не содержат URL/токенов; `access_token`, `Bearer`, `bot<token>` вырезаются из сообщений и логов.
- При необходимости proxy: `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY` + `NODE_USE_ENV_PROXY=1` (Node 24+); сначала диагностика, потом изменения. Не задавать proxy наугад.

## Переменные окружения

Полный список — в [.env.example](.env.example). Обязательные для handoff: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_APPROVER_ID`, `INTERNAL_API_SECRET`, `PERSISTENT_DATA_DIR`, `PENDING_FILE`, а для webhook-режима — `TELEGRAM_WEBHOOK_SECRET`. Для polling webhook-секрет не обязателен. Для autoposter добавляются `TELEGRAM_CHANNEL_ID`, `VK_TOKEN`, `VK_GROUP_ID`, пути `AUTOPOST_*`; для фото VK — `VK_USER_TOKEN`.

## API

| Метод | Доступ | Назначение |
|---|---|---|
| `GET /health` | публично | liveness; режим и `directPublishing` |
| `GET /ready` | публично | readiness без секретов: missing/invalid, storage, telegramMode, autopost |
| `POST /check/now` | Bearer `INTERNAL_API_SECRET` | ручной handoff-черновик |
| `POST /telegram/webhook` | secret header | callback-кнопки; 409 в polling-режиме |
| `GET /autopost/status` | Bearer | статус плана (без секретов) |
| `POST /autopost/run` | Bearer | ручной запуск due-постов |
| `GET /autopost/log` | Bearer | последние 100 записей лога |

## Тесты и CI

```sh
cd content-autopilot
npm test            # run + smoke + autoposter + reliability + e2e
npm run test:unit
npm run test:smoke
npm run test:e2e
npm run network-check
```

- `test/run.js` — авторизация, readiness, календарь, handoff, callback/ack, длинный текст, CLI.
- `test/smoke.js` — запуск приложения, `/health`, `/ready`, защита `/check/now` и webhook.
- `test/autoposter.js` — план, due-посты, dry-run, VK mediaSkipped, подтверждение/отмена, длинные подписи.
- `test/reliability.js` — TZ/id/медиа, атомарная запись, сетевые ошибки/токены, фото/альбом, VK-фото, двойной approve, recovery, lock, CLI.
- `test/e2e.js` — HTTP-level с локальными фейковыми Telegram/VK: handoff, 3 цикла автопоста, отмена, частичная ошибка, падение+рестарт, polling и отказ при активном webhook.
- CI: `.github/workflows/content-autopilot.yml` — `npm test`, `npm audit`, `node --check`, Docker build и smoke контейнера. CI **не** является доказательством production-работы.
- Локально Docker в этой среде недоступен; Docker-сборка/смоук проверяются в CI. Реальные Telegram/VK не вызываются.

## Документация

- [DEPLOYMENT.md](DEPLOYMENT.md) — Docker/Compose, HTTPS, persistent volume, безопасный запуск, backup/restore, rollback.
- [TROUBLESHOOTING.md](TROUBLESHOOTING.md) — типовые ошибки и действия владельца.
- [SMM_CASE_STUDY.md](../SMM_CASE_STUDY.md) — кейс для портфолио.
- [.env.example](.env.example) — все переменные и предупреждения.
- `docker-compose.example.yml`, `Caddyfile.example` — шаблоны для хоста.
- `infra/telegram-relay/` — Cloudflare Worker: relay, webhook-бот, Telegram-автопостинг (пауза), аналитика; см. `infra/telegram-relay/README.md`.
- `scripts/network-check.js`, `scripts/resolve-autopost.js`, `scripts/resolve-pending.js`, `scripts/backup-data.sh`, `scripts/restore-data.sh`.

## Ограничения и что осталось владельцу

1. Выделенный Telegram-бот для Content Autopilot (не переиспользовать токен другого бота), его токен, личный chat ID и approver ID — в env на сервере.
2. Сервер: доступ по SSH, HTTPS-домен/Caddy, persistent volume, ровно один экземпляр; `npm run network-check` на сервере (Telegram может быть недоступен из конкретной сети).
3. Регистрация webhook — только после `/health`/`/ready` и отдельного согласования.
4. VK: `VK_TOKEN` (+ `VK_USER_TOKEN` для фото) с правами community; проверка реальной публикации — только с разрешения владельца.
5. Реальные посты и реальные внешние интеграции не выполнялись в рамках этой работы; см. `SMM_CASE_STUDY.md`.
