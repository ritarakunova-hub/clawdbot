# SMM Case Study — TAINA Content Autopilot

**Проект:** автоматизация согласования и публикации контента TAINA Studio
**Репозиторий:** `ritarakunova-hub/clawdbot`, сервис `content-autopilot`
**Период работ:** 19.12.2026
**Статус:** PARTIALLY READY — код, тесты и документация готовы; production-интеграция и реальные публикации не подтверждены.

---

## 1. Бизнес-задача

У TAINA Studio есть контент-план и несколько площадок (Telegram, VK). Нужно было навести порядок в согласовании и публикации, не отдавая владельцу «чёрный ящик» и не нарушая его ограничения:

- владелец утверждает каждый пост до публикации;
- VK-аккаунт владельца не автоматизируется «в обход»: фото и посты в VK — вручную через SMMplanner или явно разрешённый autoposter;
- никаких новых платных сервисов и новых продуктов;
- секреты и токены не попадают в код, логи и переписку;
- реальные публикации — только с отдельного разрешения.

В репозитории исторически существовали два подхода:

- **Mode A — SMMplanner handoff:** черновик → согласование в личном Telegram → copy-ready текст → ручное размещение в SMMplanner. Ничего не публикует сам.
- **Mode B — direct autoposter:** превью → кнопка «Опубликовать» → прямая публикация в Telegram-канал и VK-сообщество.

Задача: определить фактический режим, не смешивать их, исправить подтверждённые проблемы, закрыть тестами и подготовить к запуску на существующем Docker-хосте.

## 2. Что было обнаружено при аудите

Default-ветка: `claude/greeting-fhvuma`. PR #10 (handoff safety) влит; PR #27–32 (autoposter) влиты. Были найдены реальные проблемы:

1. **Повторная публикация.** Autoposter не имел единого `operationId` и статуса `publishing`; два быстрых/параллельных нажатия или падение процесса могли привести к повторной отправке в канал. `runDue` и callback работали без общей сериализации.
2. **Задержанный callback.** Кнопки «Опубликовать»/«Отменить» отвечали `answerCallbackQuery` только после завершения публикации: пользователь видел спиннер, а при ошибке получал сырой текст ошибки.
3. **Сообщение-превью не обновлялось** после решения: кнопки оставались, статус не отображался.
4. **Нет восстановления после падения во время публикации:** при рестарте не было состояния «публикация прервана, нужна ручная проверка».
5. **Хранилище:** план писался неатомарно; `PERSISTENT_DATA_DIR` не был обязательным в `/ready` (PR #15 висел draft-ом поверх уже влитой ветки PR #10 и в default не попал); autopost-пути не проверялись readiness.
6. **Сеть:** отправки Telegram/VK не имели таймаутов; ошибки могли содержать URL/токены; polling бесконечно висел при сетевой проблеме; polling мог молча удалить активный webhook; не было диагностики из среды запуска.
7. **VK-фото:** без `VK_USER_TOKEN` пост с медиа выходил текстом, но статус оставался «published» без явного предупреждения; ошибки VK не имели таймаута.
8. **Один экземпляр:** требование «один процесс на JSON-хранилище» было только в документации, без технической защиты.
9. **Callback data / id:** autopost id не валидировался; `split(':')` ломался бы на id с `:`; `callback_data` мог превысить лимит 64 байта.
10. **Длинный текст:** подпись >1024 обрабатывалась, но copy-ready handoff >4096 не делился; альбом >10 не отклонялся.
11. **Документация** отставала от кода: не были описаны фактические режимы, восстановление, сеть, backup/restore, ограничения.

## 3. Выбранный режим

**Фактический режим сервиса — Mode A (SMMplanner handoff).** Он остаётся default, не требует токенов каналов и соответствует ограничениям владельца. **Mode B (autoposter)** остаётся opt-in внутренним инструментом, по умолчанию выключен и dry-run. Режимы не объединяются.

Фактический текущий контур владельца — Cloudflare Worker (relay, webhook-бот 24/7, приём лидов/фото, Telegram-автопостинг, аналитика, расписание) — сохранён в репозитории в `content-autopilot/infra/telegram-relay` (PR #35, merged 3d566e8). Он публикует только Telegram и стоит на паузе; VK — вручную через SMMplanner. В этом сервисе handoff никогда не публикует, а autoposter не подменяет handoff.

## 4. Архитектура

```
Telegram (личный чат владельца)
        ▲  │ webhook / polling
        │  ▼
┌──────────────────────────────────────────────┐
│ content-autopilot (Node 22, Express)         │
│                                              │
│  Mode A: календарь → черновик → approve/    │
│          cancel → copy-ready handoff         │
│  Mode B: content-plan.json → preview →      │
│          approve/cancel → Telegram/VK        │
│                                              │
│  /health  /ready  /check/now  /autopost/*   │
│  single-instance lock · callback guards      │
│  atomic state · startup recovery             │
└───────────────┬──────────────────────────────┘
                │
        /data (persistent volume)
        pending.json · content-plan.json
        autopost-log.jsonl · decisions.jsonl · media/
                │
        Telegram Bot API · VK API (Mode B)
```

- **Технологии:** Node.js 22, Express 4, node-cron, Telegram Bot API, VK API 5.199, JSON-хранилище на persistent volume, Docker, Caddy (HTTPS), GitHub Actions.
- **Новые платные сервисы не подключались.** Текущий хостинг TAINA — **UFO** (VPS Brachium[RU], `45.12.114.222`); перенос с UFO не предлагается без технической причины; архитектура не менялась без необходимости.
- **Хранилище:** `pending.json` (handoff) и `content-plan.json` (autopost) пишутся атомарно: temp + `fsync` + rename; лог и журнал решений — append-only.
- **Один экземпляр:** lock-файл `<PERSISTENT_DATA_DIR>/.taina-smm.lock`; второй процесс останавливается. Stale lock определяется по hostname/PID/возрасту.

## 5. Автоматизированные процессы

### Mode A — handoff
1. `ENABLE_CRON=true` (по умолчанию false) или `POST /check/now` → черновик на сегодня.
2. Черновик уходит в личный Telegram владельца с кнопками «Согласовать для SMMplanner» / «Отменить».
3. Callback проверяется по approver ID, chat ID, `chat.type === "private"` и точному `message_id`.
4. Кнопка подтверждается сразу; затем отправляется отдельное copy-ready сообщение с текстом, площадками и ссылкой на SMMplanner.
5. Владелец вручную размещает текст в SMMplanner. Сервис не публикует и не хранит токены каналов.
6. Черновик обновляется статусом «Согласовано»/«Отменено»; при отмене copy-ready не отправляется.

### Mode B — direct autoposter
1. План `/data/content-plan.json` содержит посты со статусом `approved` и `publishAt` с часовым поясом.
2. Due-пост (в пределах 6 часов) при `AUTOPOST_REQUIRE_APPROVAL=true` уходит владельцу как превью с кнопками; без ответа ждёт, не публикуется и не отменяется.
3. «Опубликовать» → одна операция с уникальным `operationId`; статус `publishing` сохраняется до отправки; каналы публикуются по очереди, результаты сохраняются после каждого канала.
4. «Отменить» → `cancelled`; кнопка «Опубликовать» после отмены не работает.
5. Успех → `published`; частичная ошибка → `failed` с `partial`, `results`, `errors`; падение процесса → при рестарте `needs_review`, автоповтора нет.
6. Превью обновляется: кнопки снимаются, показывается статус.

## 6. Логика согласования и идемпотентность

- **Право на действие:** только владелец в личном chat, только на сообщении своего превью/черновика. Группы/каналы и чужие пользователи отклоняются.
- **Быстрый отклик:** `answerCallbackQuery` вызывается до сети публикации; webhook отвечает 200 сразу, обработка идёт асинхронно.
- **Один пост — одна операция:** in-memory lock/`resolving` + сериализация операций + статус `publishing` + `operationId` (UUID) сохраняются до внешнего запроса.
- **Повторное нажатие:** при `publishing` — «Уже выполняется»; при `published`/`cancelled`/`failed`/`needs_review` — «Уже обработан/устарел»; новая публикация не запускается.
- **Устаревшие кнопки:** привязаны к `message_id` конкретного превью; после нового превью/рестарта старая кнопка не пройдёт.
- **Неоднозначный результат:** отправка не повторяется автоматически; handoff → `needs_review` и ручной CLI; autoposter → `needs_review` + ручной `resolve-autopost.js` только после проверки каналов.
- **Callback_data:** `approve:<YYYY-MM-DD>` / `cancel:<YYYY-MM-DD>` для handoff; `ap:pub:<id>` / `ap:cancel:<id>` для autopost; id ограничен 48 символами, итог ≤64 байт.

## 7. Обработка ошибок и сеть

- HTTP-таймауты: Telegram 15 с, VK 20 с, polling 30 с.
- Отправки (сообщения, фото, альбомы, wall.post) — **одна попытка**, без автоматических повторов: возможный дубль опаснее ошибки. Повторяются только безопасные `getUpdates` с ограниченным backoff.
- Ошибки безопасны: URL и токены (`bot<token>`, `access_token`, `Bearer`) вырезаются; в callback владельцу не уходят сырые ошибки.
- VK: `VK_USER_TOKEN` для фото; без него — текст с `mediaSkipped`/`partial: true` и предупреждением в статусе/логе (поведение PR #31 сохранено). Ошибка VK после успешного Telegram → `failed` с частичными результатами.
- Polling: не удаляет активный webhook без явного `TELEGRAM_POLLING_ALLOW_DELETE_WEBHOOK=true`; при активном webhook не стартует; webhook-маршрут в polling-режиме отвечает 409.
- `npm run network-check` проверяет DNS/HTTPS до Telegram, VK, GitHub из среды запуска. Proxy: `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY` + `NODE_USE_ENV_PROXY=1` (Node 24+), только после диагностики.
- Диагностика 19.12 из среды агента: Telegram Bot API — таймаут; VK API — 200; GitHub — 200. Это не приговор серверу: проверять на сервере/в контейнере.

## 8. Безопасность

- Секреты только в env/секретах хоста; в Git — `.env.example` без значений; токены не печатаются в логи/ошибки (есть тесты).
- Webhook: сравнение секрета за постоянное время; `INTERNAL_API_SECRET` — отдельный bearer.
- Callback: approver + chat + private type + message_id; отклонение чужих/групповых/устаревших.
- Handoff не требует и не хранит VK/канальные токены; публикация в каналы возможна только в явно включённом Mode B.
- `ENABLE_CRON=false`, `ENABLE_AUTOPOST=false`, `AUTOPOST_DRY_RUN=true`, `AUTOPOST_REQUIRE_APPROVAL=true` — безопасные значения по умолчанию.
- Медиа: только внутри `AUTOPOST_MEDIA_DIR`, path traversal запрещён; лимит 10 файлов; id и publishAt валидируются.
- Один экземпляр на volume; атомарная запись; backup/restore; `needs_review` вместо автоповтора.
- Регистрация webhook — только вручную и с согласованием; код её не выполняет.

## 9. Тестирование

Локально 19.12.2026:

- `node test/run.js` — 18 проверок: авторизация, readiness, календарь, handoff, callback/ack, длинный текст, CLI.
- `node test/smoke.js` — 4 проверки: запуск, `/health`, `/ready`, защита `/check/now` и webhook.
- `node test/autoposter.js` — 11 проверок: план, due, dry-run, VK mediaSkipped, подтверждение/отмена, длинные подписи.
- `node test/reliability.js` — 11 проверок: TZ/id/медиа, атомарная запись, сетевые ошибки/токены, фото/альбом, VK-фото, параллельный approve, recovery, single-instance lock, CLI, частичная ошибка.
- `node test/e2e.js` — 10 HTTP-level сценариев с локальными фейковыми Telegram/VK: handoff + отмена, **3 последовательных цикла** автопоста (preview → approve → Telegram+VK → no duplicate → restart), отмена, частичная ошибка, падение+рестарт, polling, отказ polling при активном webhook.
- Флейк Windows `rename` (EPERM при чтении файла) воспроизведён и исправлен: `src/atomic-write.js` (temp+fsync+rename с bounded-повтором), сохранение вынесено из канала; после фикса — 6 запусков E2E подряд без ошибок.
- `npm audit --audit-level=moderate` — 0 уязвимостей.
- `node --check` — все JS-файлы.
- CI: `.github/workflows/content-autopilot.yml` — unit/smoke/E2E, audit, syntax (включая `infra/telegram-relay`), compose config, Docker build и smoke контейнера. PR #34: [run 50502808725](https://github.com/ritarakunova-hub/clawdbot/actions/runs/50502808725) — success; default после #34: run 50502915634 — success; PR #35: run 50504365320 — success; default после #35: run 50504475165 — success. Локальный Docker в среде агента отсутствует; Docker-проверка выполнена в CI.

**Честные ограничения тестирования:**

- Реальные Telegram Bot API и VK API не вызывались: нет выделенного бота/токенов и разрешения на реальные публикации; Telegram из среды агента недоступен.
- E2E использует локальные фейковые HTTP-сервисы, а не production-интеграцию; это проверка HTTP-слоя, callback-порядка, идемпотентности, хранения и восстановления.
- Сервер TAINA по SSH из среды агента недоступен (timeout); production-развёртывание и реальные публикации не проверялись.
- CI не является доказательством production-работы.

## 10. PR и изменения

- **PR #10** (handoff fail-closed, strict approvals) — проверен, влит в default; его поведение сохранено и покрыто тестами.
- **PR #15** (persistent storage readiness) — проверен: изменение `PERSISTENT_DATA_DIR` в required settings + регрессионный тест; CI PR #15 проходил 02.12; в default изменение не попало (PR был draft поверх уже влитой ветки PR #10). Изменение включено в итоговый PR #34 и покрыто тестами; PR #15 [закрыт как superseded](https://github.com/ritarakunova-hub/clawdbot/pull/15) с объяснением (комментарий от 19.12.2026).
- **PR #27–32** (autoposter, частичный успех, VK-фото, approval, polling) — проверены; поведение сохранено, исправлены найденные дыры.
- **Итоговые PR:** [#34](https://github.com/ritarakunova-hub/clawdbot/pull/34) (код/тесты/CI/Docker Compose/документация/кейс) и [#35](https://github.com/ritarakunova-hub/clawdbot/pull/35) (фактический Cloudflare-контур: relay/бот/автопостинг/аналитика/расписание; README; syntax-check Worker в CI).

## 11. Результаты и что осталось

**Сделано:** аудит, выбран и задокументирован фактический режим, исправлены callback/идемпотентность/двойная публикация, обновление сообщения, таймауты и безопасные ошибки, хранение и recovery, readiness и PR #15, VK-фото/частичные ошибки, polling/webhook conflict, single-instance lock, Docker Compose/Caddy/backup, тесты и HTTP E2E, CI, документация и кейс.

**Не подтверждено в production:** реальные Telegram/VK, работа на сервере, Docker-сборка локально (проверяется в CI), фактические публикации, автотесты Worker. Реальных публикаций через новый автопостинг не было; автопостинг на паузе; VK — вручную.

**Нужно от владельца:** отдельный бот и env на сервере; SSH/HTTPS/volume; `network-check` на сервере; согласование webhook; решение по Mode B и VK-токенам; реальный пилот с разрешения; backup/cron; проверка восстановления. Подробно — `DEPLOYMENT.md`, раздел 10.

**Итоговый статус: PARTIALLY READY.**
