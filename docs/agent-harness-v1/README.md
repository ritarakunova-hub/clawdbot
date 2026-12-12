# TAINA Agent Harness V1

**Статус:** архитектурная основа / Draft  
**Дата фиксации:** 2026-11-26  
**Владелец:** TAINA AI & Automation

## Назначение

TAINA Agent Harness — повторно используемый контрольный слой для выполнения AI-задач. Это не отдельный агент и не CRM. Он задаёт единые правила приёма задач, передачи контекста, вызова моделей и инструментов, проверки результата, согласования действий и журналирования.

Harness должен отделять **общие механизмы исполнения** от **бизнес-логики конкретного продукта**.

## Принцип реализации

1. Не переписывать существующие workflow ради архитектурной чистоты.
2. Сначала подтвердить фактическую конфигурацию и пути выполнения.
3. Вводить общий контракт и проверки небольшими шагами.
4. Не подключать LLM там, где сценарий детерминирован и модель не нужна.
5. Любое внешнее действие выполнять только при наличии явного разрешения.
6. Не повторять неоднозначное внешнее действие вслепую.
7. Не менять production без отдельного разрешения владельца.

## Что подтверждено предварительным GitHub-аудитом

В репозитории ritarakunova-hub/clawdbot найдены две разные реализации TAINA Content Autopilot:

- [PR #6 — Content Autopilot с прямой публикацией после подтверждения](https://github.com/ritarakunova-hub/clawdbot/pull/6). В этой реализации бот отправляет контент в VK и Telegram после ручного подтверждения.
- [PR #7 — Content Review → SMMplanner](https://github.com/ritarakunova-hub/clawdbot/pull/7). В этой реализации бот отправляет черновик владельцу, после согласования возвращает готовый текст для ручного размещения в SMMplanner. Прямой публикации из сервиса нет.

Это разные модели бизнес-процесса. Их нельзя смешивать под одним общим разрешением «публикация». Для них должны существовать разные capability/permission-наборы.

Подробные наблюдения, ограничения и замечания к коду — в [AUDIT-2026-11-26.md](./AUDIT-2026-11-26.md).

## Sprint revalidation — 1 December 2026

The 26 November comparison of PR #6 and PR #7 above is historical. The current sprint also reviewed [PR #10 — owner-approved, fail-closed SMMplanner handoff](https://github.com/ritarakunova-hub/clawdbot/pull/10). For this sprint, PR #10 is the selected SMM direction: after explicit owner approval, the service prepares a manual handoff; SMMplanner remains the only publishing destination. No direct VK/Telegram publishing, production dispatch, or runtime deployment is included in this selection. PR #6 (direct publishing after approval) and PR #7 (manual SMMplanner handoff) remain alternatives and must not be conflated under one generic publishing permission.

PR #9 remains documentation/schema only. The Harness must not run a workflow or make an external call before P0 sandbox acceptance; GigaChat and Outscraper calls remain prohibited under the owner's current decision. No production runtime or autonomous action is approved by this document.

## Состав V1

- единый контракт задачи и результата;
- маршрутизация по типу задачи;
- нормализация и валидация входа;
- сбор контекста с происхождением данных;
- адаптер модели (GigaChat — первый кандидат, если сценарий действительно требует LLM);
- реестр инструментов и разрешений;
- проверки результата;
- согласование внешних и необратимых действий;
- учёт идемпотентности и неоднозначных исходов;
- журнал исполнения без секретов;
- тестовые сценарии и инструкция подключения workflow.

## Границы V1

Не входят: автономная мультиагентность, динамическая выдача агентам новых прав, автоматический выбор множества моделей, отдельная CRM, обязательная новая БД, веб-панель управления и автоматическое изменение production.

## Документы

- [Master Prompt — завершение оставшихся автоматизаций](./REMAINING-AUTOMATIONS-PROMPT.md)
- [Архитектура](./ARCHITECTURE.md)
- [Аудит текущих реализаций](./AUDIT-2026-11-26.md)
- [Аудит четырёх n8n workflow](./N8N-WORKFLOW-AUDIT-2026-11-27.md)
- [JSON Schema контракта](./task-contract.schema.json)
- [План реализации](./IMPLEMENTATION-PLAN.md)
- [План приёмочных тестов](./TEST-PLAN.md)
- [Предварительный каталог задач и permissions](./TASK-CATALOG.md)
- [Чек-лист безопасной передачи n8n exports](./N8N-AUDIT-INPUT.md)

## Статус аудита n8n на 2026-11-27

Все четыре JSON-экспорта найдены в `ritarakunova-hub/clawdbot1`,
ветка `claude/eager-ptolemy-ktb3lq`, вместе с Apps Script, README и
тестовым payload. Статический аудит: [N8N-WORKFLOW-AUDIT-2026-11-27.md](./N8N-WORKFLOW-AUDIT-2026-11-27.md).

**Текущая реализация находится в Draft PR в исходном репозитории:**
- [clawdbot1 PR #2](https://github.com/ritarakunova-hub/clawdbot1/pull/2) —
  owner-only Telegram approvals, привязка к точной карточке, state validation.
- [clawdbot1 PR #3](https://github.com/ritarakunova-hub/clawdbot1/pull/3) —
  Netlify JWS, consent gate, idempotency, атомарная дедупликация, PII
  minimization, POST-only Apps Script operations, GigaChat output validation.

Latest CI for PR #3 code/test head `89514f5fecc7633f51cf42a66dbaf9e9dcc71c27` passed:
[push #46106766664](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46106766664)
and [PR #46106771446](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46106771446).
Node 24/26 passed Apps Script security/regressions, strict numeric score
validation, malformed Outscraper filtering, prompt-injection checks, HTTP
timeouts across four workflows (30s Outscraper / 45s GigaChat), workflow graph
integrity (unique nodes, valid edges, inactive exports), sender syntax and
workflow JSON parsing, formula-safe Netlify ID fallback with retry deduplication, required Sheet-header checks, workflow-2 and Sales Engine response validation/error routing, bounded Telegram review-card formatting and runbook consistency. Both PRs remain Draft and are not deployed.
Current PR #3 head is `928651e0c7cc1d560dc560749787e1f66308f356`; its only change after the tested source/test head is `automation/README.md` documentation.

**Остаётся проверить live runtime:** версия n8n, фактический список и
active/inactive state workflow, последние executions, credential names/types,
Apps Script deployment, Sheet headers, Netlify webhook and Outscraper account
API. Внутренний `WEBHOOK_TOKEN` передаётся в POST body; ограничьте доступ
к n8n execution history, настройте pruning/retention и не экспортируйте
execution data с подставленным токеном или реальными заявками. Экспорты в
Git имеют `active: false` и placeholders, поэтому production-поведение не
подтверждено.

Ветка `clawdbot1/main` не содержит `automation/`; n8n source находится
именно в feature-ветке `claude/eager-ptolemy-ktb3lq`. Не путать её с
default branch.

Отдельные Node.js PR #11/#12 в репозитории `clawdbot` — legacy/reference
варианты mini-CRM/Sales Engine и не должны развёртываться как замена выбранным
n8n workflow. PR #10 — отдельная self-contained Content Autopilot/SMMplanner
handoff-автоматизация, открытая для code review: unit/safety, HTTP smoke,
npm audit и Docker CI прошли на head `0449e985c4cae3fbecf9a0ecec8620e7556c06be`
([push](https://github.com/ritarakunova-hub/clawdbot/actions/runs/46105157324),
[PR](https://github.com/ritarakunova-hub/clawdbot/actions/runs/46105161563)).
Approvals reject non-private Telegram chats and non-positive/group chat IDs.
The Netlify preview for `exquisite-genie-ec7145` still fails; its deploy
log must be inspected in the owner's Netlify account. A separate preview for
`dazzling-jelly-106859` is now ready at
[deploy-preview-10--dazzling-jelly-106859.netlify.app](https://deploy-preview-10--dazzling-jelly-106859.netlify.app).
This does not clear the failing project check or authorize production promotion.
PR #10 does not perform direct social publishing and is not an Amvera production rollout.

**Блокер реальных заявок:** проверенная форма
`clawdbot/taina-site/index.html` пока не содержит явного consent checkbox
и ссылки на утверждённую privacy policy. Пока юридические условия и текст
согласия не утверждены и checkbox не добавлен, workflow-1 отклонит реальные
заявки без `consent=yes`. Это намеренный fail-closed режим.


## Current n8n source snapshot — 1 December 2026

The latest selected source is clawdbot1 PR #4 head `9074bf0644cf8881168c1884049528ec5c219e1b`, based on PR #3 `a8be0a73ed427f95ff102c81c143a9285942f687`. Node 24/26 Actions run [#46705568963](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46705568963) passed. The regression now asserts Workflow 3's 09:00 `Europe/Moscow` schedule; exports remain inactive and paid API access remains default-off. These checks do not prove that the exports are imported into a target n8n instance or that integrations work end to end.

Workflow 3 is inactive and fail-closed: `enablePaidApis=false`; its `gigachatScope` default is `CHOOSE_SCOPE`, and an allowlist validator stops the path before Outscraper until the owner sets an account-appropriate documented scope. The Outscraper endpoint was aligned to its current official documentation without a live call. **Paid API calls remain prohibited.** No workflows were imported or activated.

The Harness is still architecture/schema/documentation only. The Task Router, Registry, Tool Gateway, runtime contract validation, live n8n mapping, and sandbox pilot have not been implemented or verified. Keep runtime work deferred until P0 workflow acceptance and test infrastructure are complete.


## n8n source revalidation — 1 December 2026

The latest selected `clawdbot1` PR #4 test head is `4a0144a686488027e33e82de2a81484585b53f22` (workflow alert change `f044083b71401a23363b939e985121b8bf85f958`). Node 24/26 Actions [#46712652201](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46712652201) passed. Workflow 3's failure alerts no longer forward raw provider errors to Telegram; tests assert this. All four exports remain inactive; no live runtime, paid API, or sandbox E2E is verified. Full detail: [latest n8n workflow audit](./N8N-WORKFLOW-AUDIT-2026-11-27.md).


## Current release snapshot — 2 December 2026

This section supersedes earlier SHA/status references above for the current review snapshot.

- **Website candidate:** clawdbot PR #14 is open, non-draft and unmerged at head `709135a51ac1a4c8713bdda4581d7a242e91a54d`. Its selected Contact section has no personal-data form or online payment; it directs to the TAINA VK community.
- **SMMplanner handoff:** clawdbot PR #10 is open, non-draft and unmerged at head `6916d01e7bf24ef0e69fd7b2ea306055bb9d8229`. Docker smoke CI now checks both `/health` and `/ready`, including persistent-storage readiness. Run [#46934914127](https://github.com/ritarakunova-hub/clawdbot/actions/runs/46934914127) passed.
- **n8n release chain:** clawdbot1 PRs #1 → #2 → #3 → #4 are all open Draft and unmerged. `main` does not yet contain `automation/`; PR #1 is the source baseline, and PRs #2–#4 are stacked on it. Current heads: #1 `730f6a664e8d9c3b82d8536bdbd86093a42be270`, #2 `7286af3538a57617773bdf6c5eb6e7bc4b21a6b6`, #3 `bbd09db57ad4e01ab2587102a2cc6febf9f80c0c`, #4 `bdf96c2c8039c2e54e38f76173afeb0cab457bd9`.
- PR #4 was synchronized to the latest PR #3 base (`behind = 0`). Node 24/26 CI passed on its current head in [run #46935550701](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46935550701). PR #2 and #3 also have successful Node 24/26 CI on their current heads.
- **Runtime remains unverified:** the four n8n exports are still `active: false`; there has been no import into a live/test n8n, no sandbox E2E, no Apps Script deployment or test Sheet verification, and no production webhook/configuration change.
- **CRM intake mismatch:** workflow-1 expects Netlify form `taina-diagnostic`, but website PR #14 has no form. Do not connect that old form contract to the selected site without a separate owner decision and approved privacy/consent text.
- **Paid API gate:** Outscraper and GigaChat remain disabled pending explicit owner approval and a spending cap. Do not run paid requests.
- **No release promotion:** no PR was merged and no production environment or outbound channel was changed in this revalidation.

The detailed source and CI evidence is in [N8N-WORKFLOW-AUDIT-2026-11-27.md](./N8N-WORKFLOW-AUDIT-2026-11-27.md); the operating instructions are in [REMAINING-AUTOMATIONS-PROMPT.md](./REMAINING-AUTOMATIONS-PROMPT.md).

## Revalidation — 4 December 2026

Владелец может считать этот раздел самым свежим. Он подтверждает, что
head-коммиты из снимка 2 декабря не изменились, и что security-тесты
clawdbot1 запускались локально на этих же коммитах.

| PR | Head | Локальная проверка 04.12.2026 |
|---|---|---|
| clawdbot #14 | `709135a5` | build/check/lint/contrast — зелёные |
| clawdbot #10 | `6916d01e` | unit 8/8, HTTP smoke 4/4 |
| clawdbot #15 | `4dbad878` | unit 8/8, smoke 4/4, `/ready` → 503 без `PERSISTENT_DATA_DIR` |
| clawdbot1 #1 | `730f6a66` | тестового файла нет (baseline) |
| clawdbot1 #2 | `7286af35` | `approval-security.test.js` — проходит |
| clawdbot1 #3 | `bbd09db5` | `approval-security.test.js` — проходит |
| clawdbot1 #4 | `bdf96c2c` | `approval-security.test.js` — проходит; 4 JSON парсятся, `active:false`, `enablePaidApis=false`, `gigachatScope=CHOOSE_SCOPE` |

Более ранние SHA в разделах «Статус аудита n8n на 2026-11-27» и
«Current n8n source snapshot — 1 December 2026» — исторические. Актуальны
только значения из снимка 2 декабря и этой таблицы.

Ничего не импортировано в n8n, не активировано, не задеплоено; платные API
не вызывались. Harness остаётся архитектурой и контрактами без runtime.

**Инфраструктура (06.12.2026):** Amvera больше не используется TAINA.
Развёртывание — Docker на выбранном хосте по `INFRASTRUCTURE.md` и
`infra/README.md`. Исторические упоминания Amvera в аудитах ниже оставлены
для контекста и не являются инструкцией.
