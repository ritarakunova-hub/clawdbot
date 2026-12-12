# TAINA Content Review → SMMplanner

This service prepares TAINA posts from the content calendar, sends each draft to the owner's private Telegram chat, and hands approved copy back to the owner for placement in SMMplanner.

**SMMplanner is the only publishing scheduler.** This app does not publish directly to VK or Telegram channels and does not store channel credentials.

## Workflow

1. Only when ENABLE_CRON=true (default alse): at the configured schedule (09:00 Europe/Moscow) the service looks for a calendar entry for the current date. With the default alse it never sends drafts by itself — use /check/now manually.
2. If the entry contains final copy, the bot sends a review draft to the owner's private Telegram chat.
3. The owner chooses:
   - **Approve for SMMplanner** — the bot sends a separate, copy-ready message containing the approved post, target platforms (Telegram + VK), the planned date, and a link to SMMplanner.
   - **Cancel** — the draft is marked as cancelled and is not handed off.
4. The owner places the approved text in SMMplanner, selects the Telegram and VK pages, and sets the desired publication time.
5. SMMplanner handles scheduling and publication.

If a calendar entry contains only a topic, the bot sends a reminder; nothing is handed to SMMplanner.

## Why the handoff is manual

The public SMMplanner materials document scheduled posting to Telegram and VK, but we did not find an official public developer API for creating scheduled posts from this app. A third-party review updated in September 2026 also reports that no public publication API is available. Therefore this integration deliberately uses a safe copy-ready handoff. It does not call undocumented private endpoints, automate the SMMplanner website, or keep VK/Telegram channel tokens.

If SMMplanner provides an official API or a supported import format, a dedicated adapter can be added later without changing the content calendar or approval logic.

## Safety and state

- The bot's default workflow is review → explicit approval → copy-ready handoff.
- No button triggers direct publication to social channels.
- Approval requires the configured numeric TELEGRAM_APPROVER_ID, a positive numeric TELEGRAM_CHAT_ID, Telegram's `chat.type === private`, and the exact Telegram message_id saved for the draft. Group/supergroup callbacks and callbacks without an explicit private chat type are rejected.
- Telegram webhook requests require TELEGRAM_WEBHOOK_SECRET.
- Every Telegram API request has a 15-second timeout. Transport errors are sanitized so the bot token in the API URL is not copied into application errors.
- Before sending approved copy to the owner, the service persists handoff_dispatching. If the request times out or the process restarts before confirmation, the operation becomes needs_review and is never retried automatically.
- Draft creation is also persisted as creating_draft before the send. An ambiguous send result becomes needs_review instead of deleting the state and silently creating another draft.
- Topic reminders are persisted as topic_reminder_dispatching before delivery; an ambiguous result also moves to needs_review, preventing duplicate reminders.
- /check/now requires a separate bearer secret (INTERNAL_API_SECRET).
- Approved, cancelled and topic-reminder entries are marked for their calendar date so repeated checks do not create duplicate handoffs.
- Pending state is written atomically.
- One app instance is required: the JSON state store has no distributed lock.
- Production state must live on a persistent writable volume. `/ready` also checks that `PENDING_FILE` is located inside `PERSISTENT_DATA_DIR`; the Docker image sets both under `/data`.

## Schedule and deployment

The service checks the current date using TIMEZONE (default Europe/Moscow) and runs on CRON_SCHEDULE (default 0 9 * * *) only when ENABLE_CRON=true.

See DEPLOYMENT.md for Docker and native Node.js setup.

## Environment

| Variable | Required | Purpose |
|---|---:|---|
| TELEGRAM_BOT_TOKEN | Yes | Bot token for private review messages |
| TELEGRAM_CHAT_ID | Yes | Positive numeric ID of the owner's private one-to-one chat; group/supergroup IDs are rejected by preflight |
| TELEGRAM_APPROVER_ID | Yes | Numeric Telegram user ID allowed to approve; separate from the chat setting |
| TELEGRAM_WEBHOOK_SECRET | Yes | Telegram webhook verification secret |
| INTERNAL_API_SECRET | Yes | Bearer secret for /check/now |
| TIMEZONE | No | Defaults to Europe/Moscow |
| CRON_SCHEDULE | No | Defaults to 0 9 * * * |
| ENABLE_CRON | No | Defaults to false; no automatic drafts until set to true |
| PERSISTENT_DATA_DIR | Set by image | Persistent mount root; defaults to `/data` in Docker |
| PENDING_FILE | Yes in production | JSON state file on the persistent volume |
| PORT | Platform-defined | HTTP server port |

## Manual recovery after an ambiguous Telegram result

A record with status `needs_review` is intentionally blocked from approval/retry. Check the private Telegram chat and the SMMplanner handoff manually first. Do not delete the state file or press a stale button to force another send. Record the verified outcome, then resolve the pending record through an explicit, reviewed operational procedure.

### Resolving `needs_review`

Use the CLI, not manual file deletion:

```bash
node scripts/resolve-pending.js status
node scripts/resolve-pending.js resolve --decision=approved  --note="verified in SMMplanner"
node scripts/resolve-pending.js resolve --decision=cancelled --note="client cancelled"
```

The command works only for `needs_review` and requires `--note`. Every decision is
appended to `data/decisions.jsonl` (`DECISION_LOG_FILE` to override) with time,
post id, decision and note; the log is append-only and is not deleted by the
service. Without this step the content flow stays blocked.

The states `creating_draft` and `handoff_dispatching` mean an external send may have started. On process restart they are converted to `needs_review`; no send is replayed.

Handoff mode remains the default: no VK or channel tokens are required for it.
Direct publishing is available only through the opt-in autoposter below, which is
an internal studio tool, not the public product.

## Telegram transport: один режим

```env
TELEGRAM_MODE=webhook   # или polling
```

- `webhook` — updates приходят на `/telegram/webhook`, проверяется secret header.
- `polling` — сервер сам вызывает `getUpdates`, webhook удаляется; в этом режиме
  webhook-эндпоинт отвечает `409`.
- Оба режима одновременно не работают. `TELEGRAM_POLLING=true` поддерживается
  для совместимости и трактуется как `polling`.

Сетевые запросы идут через `src/net.js`: таймаут `NETWORK_TIMEOUT_MS`
(по умолчанию 20 000 мс), long polling — 35 000 мс, backoff при ошибках.
Прокси задаётся на сервере (`HTTPS_PROXY`, `NO_PROXY`); для Node.js 24 —
`NODE_USE_ENV_PROXY=1`. Токены и пароли прокси в логи не пишутся.

## Карусели

Визуальные правила: `docs/CAROUSEL_DESIGN_SYSTEM.md`.
Процесс: `docs/AGENT_WORKFLOW.md`.
Демо-рендер: `carousels/render_demo.py`, результаты в
`output/carousels/YYYY-MM-DD-name/` (`vk/`, `telegram/`, `copy.md`,
`preview.png`, `design-notes.md`).

## Навыки агента

Проектные навыки — `.claude/skills/`:
`taina-brand`, `taina-content-strategy`, `taina-cross-platform`,
`vk-content`, `vk-clips`, `taina-editorial-design`,
`taina-content-analytics`. Внешние (MIT) — Instagram и YouTube,
см. `.claude/skills/EXTERNAL_SKILLS.md`.
Стратегия: `docs/SOCIAL_MEDIA_STRATEGY.md`, голос: `docs/TAINA_BRAND_VOICE.md`,
правила площадок: `docs/PLATFORM_RULES.md`, аналитика: `docs/CONTENT_ANALYTICS.md`.
Интеграция с DSH: `docs/SKILLS_INTEGRATION.md` (`npm run skills:install`).
Контроль качества: `docs/QA_GATE.md`, проверка рендера: `python carousels/qa_check.py <dir>`.
Ежедневная работа: `docs/DAILY_USE.md`, диагностика: `GET /health/telegram`.

## Autoposter (opt-in, internal)

Publishes approved posts from a monthly content plan to Telegram and VK. Off by
default and dry-run by default:

```env
ENABLE_AUTOPOST=false     # включить осознанно
AUTOPOST_DRY_RUN=true     # сначала проверяем без публикации
TELEGRAM_CHANNEL_ID=@channel
VK_TOKEN=...
VK_GROUP_ID=...
```

Plan format (`/data/content-plan.json`):

```json
{
  "timezone": "Europe/Moscow",
  "posts": [
    {
      "id": "2026-12-11-vk",
      "publishAt": "2026-12-11T10:00:00+03:00",
      "channels": ["telegram", "vk"],
      "text": "Текст поста",
      "media": ["2026-12-11/cover.png"],
      "status": "approved"
    }
  ]
}
```

Rules:

- по умолчанию (`AUTOPOST_REQUIRE_APPROVAL=true`) пост сначала приходит владельцу
  в Telegram с кнопками «Опубликовать» / «Отменить»;
- без ответа пост **ждёт сколько нужно** и не публикуется сам и не отменяется;
- ответ приходит позже — публикуем сразу, даже если время поста прошло;
- публикуются только посты со статусом `approved` и временем в пределах 6 часов;
- медиа лежат в `AUTOPOST_MEDIA_DIR`, пути не могут выходить за каталог;
- успех и ошибка пишутся в `AUTOPOST_LOG`, статус поста меняется на `published` / `failed`;
- упавшая публикация не роняет планировщик и не повторяется автоматически;
- `AUTOPOST_DRY_RUN=true` не вызывает сеть и не меняет статусы;
- VK без `VK_USER_TOKEN` публикует текст, а фото пропускает и помечает `mediaSkipped`.

Endpoints (нужен `Authorization: Bearer INTERNAL_API_SECRET`):

- `GET /autopost/status` — включён ли, dry-run, сводка плана;
- `POST /autopost/run` — ручной прогон;
- `GET /autopost/log` — последние 100 записей.

Telegram публикуется от бота, который должен быть администратором канала.
VK публикуется от имени сообщества, токену нужны права `photos` и `wall`.


## Editorial and email

- Content calendar review: docs/editorial-audit-2026-12.md.
- Email is disabled by default (EMAIL_ENABLED=false) and must stay off until documented consent and a lawful basis exist.
