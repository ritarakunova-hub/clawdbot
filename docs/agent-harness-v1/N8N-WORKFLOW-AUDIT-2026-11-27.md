# TAINA n8n workflows — security and runtime audit

**Date:** 2026-11-27  
**Source:** `ritarakunova-hub/clawdbot1`, branch `claude/eager-ptolemy-ktb3lq`, source commit `730f6a664e8d9c3b82d8536bdbd86093a42be270`.  
**Audit mode:** static review of four exported n8n workflow JSON files, Apps Script and operator README. No live n8n instance, credential values, Google Sheet or Telegram bot was accessed.

## 1. Executive result

The four missing workflow exports were found in the `clawdbot1` repository. They are the selected architecture documented by that repository's `automation/README.md`; it explicitly says the Node.js `mini-crm/` and `sales-engine/` folders in the website repository are an old, unused variant and must not be deployed to Amvera.

All four JSON exports have `active: false`. They contain setup placeholders for webhook path, Apps Script URL/token, Telegram chat/credentials and Outscraper API key. The README says n8n is deployed on Amvera and a GigaChat credential exists, but those are instructions/claims in the repo and were not verified against a live instance. Do not infer production state from the exports.

**Conclusion:** use these four n8n workflows and Apps Script as the current implementation baseline. Treat Node.js mini-CRM / Sales Engine branches in `clawdbot` as an alternative legacy implementation and code-reference only until a deliberate migration decision is made.

## 2. Workflow map

| File | Trigger | Main path | External effects | Export status |
|---|---|---|---|---|
| `mini-crm/workflow-1-new-lead.json` | Netlify POST webhook | Normalize fields → Apps Script append → branch to Telegram success/error | Writes contact data to Google Sheet; sends Telegram message | Inactive; placeholders |
| `mini-crm/workflow-2-reminders.json` | Daily 10:00, `Europe/Moscow` | Apps Script `overdue` → check count → format → Telegram | Reads leads and sends owner reminder | Inactive; placeholders |
| `sales-engine/workflow-3-lead-finder.json` | Manual and daily 09:00 | Outscraper → normalize companies → loop → dedupe check → GigaChat → Apps Script append → Telegram card | Outscraper request, GigaChat request, Sheet append, owner Telegram card | Inactive; placeholders |
| `sales-engine/workflow-4-approval-handler.json` | Telegram `callback_query` | Parse callback → Apps Script status update → edit Telegram card | Changes CRM status and edits original Telegram message | Inactive; placeholders |

The shared data store is the Google Sheet “TAINA — Воронка” through one Apps Script Web App. Credentials are referenced by n8n credential bindings; exports do not supply live credential values.

## 3. Findings — order by risk

### P0 — approval callback has no actor authorization

Workflow 4 parses `callback_query.data` into `action:id`, then maps only the literal `approve` to “Одобрено”; every other value becomes “Отклонено”. It does not verify:
- `callback_query.from.id` against an explicitly configured owner/approver;
- `callback_query.message.chat.id` against the private owner chat;
- `callback_query.message.message_id` against the Telegram card originally issued for this lead;
- that the action is exactly `approve` or `reject`;
- that the lead currently has a state from which this transition is allowed.

Apps Script `updateStatus(id, status)` accepts any non-empty status and writes it to the row. Its token check authenticates the workflow, not the Telegram person who clicked the button. Anyone able to produce a callback event accepted by this bot/workflow may attempt a status change. The flow also doesn't acknowledge callback queries, so Telegram clients may keep showing a spinner.

**Required fix:** reject unknown actions and malformed/non-numeric IDs; validate callback actor and chat; bind callback to the exact stored Telegram message ID; enforce allowed state transitions server-side in Apps Script; acknowledge callback queries on success and rejection. Never rely on a hidden button or an opaque row ID as authorization.

### P0 — public intake webhook has no request authentication

Workflow 1's Webhook node has no authentication configured. A random path placeholder is suggested as an extra obstacle, but that is not sender authentication. The workflow accepts a JSON body and forwards it to Apps Script with a shared token after the request has already passed the public n8n endpoint.

The old Node.js implementation contains a Netlify JWS verification pattern, but it is not present in this n8n workflow.

**Required fix:** verify Netlify's signed webhook against the exact raw body before normalization or persistence, or use another supported sender-authentication mechanism. A random endpoint path is not a substitute for signature verification. Keep the endpoint disabled until verified.

### P1 — personal data is sent to Telegram

Workflow 1 formats the Telegram notification with name, company, contact channel and free-text message. The Apps Script `getOverdue()` response also includes the contact field even though workflow 2's text builder currently omits it.

**Required fix:** minimize Telegram to submission/lead ID, form, timestamp and a neutral status. Keep name, phone, email and free text inside the approved CRM storage. Avoid returning contact fields from the overdue endpoint when the reminder does not need them. Review data-retention and access permissions before processing real leads.

### P1 — credentials are sent in GET query strings

Workflows 2–4 call Apps Script `doGet` with `token=...` in query parameters for overdue lookup, duplicate checks and status updates. Query strings are more likely to be captured in execution histories, request logs and diagnostics than a request body. The token is a bearer secret: anyone obtaining it can invoke read/update operations.

**Required fix:** move state-changing and read operations to POST request bodies, restrict allowed actions, rotate the shared token before production and limit stored execution data. Keep legacy GET routes disabled or compatibility-only after migration. Do not put tokens in webhook URLs.

### P1 — no stable intake idempotency and no atomic row allocation

Workflow 1 does not pass Netlify's stable submission ID to Apps Script. `addNetlifyLead()` assigns `ID = sheet.getLastRow()` and appends a row. Re-delivery of the same Netlify event can create a duplicate.

Sales Engine checks `checkExists(company, site)` before writing, but the check and append are separate operations. Concurrent manual/scheduled runs can both see “not found” and append duplicates. Apps Script does not use `LockService` around ID allocation or append.

**Required fix:** preserve Netlify `payload.id` as a unique submission key; deduplicate within an Apps Script lock around lookup + append. Apply an atomic normalized company/site claim or a lock-protected check-and-append for Sales Engine. Do not treat a preflight GET as an atomic uniqueness guarantee.

### P1 — Sales Engine can leave orphaned review cards

Workflow 3 writes a lead to the sheet before sending its Telegram card. PR #3 now sends a PII-free manual-recovery alert with the lead ID if Telegram delivery fails after the Sheet append. It does not automatically retry or delete the orphaned lead: the operator must reconcile the row/card manually before a re-send. This is a controlled manual-recovery path, not exactly-once Telegram delivery.

**Required fix:** use a delivery state machine and store the exact Telegram `message_id`. Send a card without inline buttons, persist the message ID and ready state, then attach buttons. An ambiguous send outcome must transition to manual review rather than trigger a blind resend. Add a protected operator recovery action.

### P1 — GigaChat response parsing was not schema-safe in the source baseline

В исходном экспорте GigaChat возвращал текстовый шаблон, а workflow извлекал поля регулярными выражениями без полной проверки обязательных значений и границ score. Просьба к модели соблюдать формат сама по себе не являлась runtime-валидацией.

**Подготовленное исправление в Draft PR #3:** перед записью теперь проверяются целый score 0–100, обязательные факты/объяснение/гипотеза/решение/зацепка и лимиты длины. Неполный или некорректный ответ отклоняется, лид не создаётся, владельцу уходит уведомление. Внешние поля Outscraper ограничиваются по длине; телефон не передаётся в GigaChat; prompt запрещает исполнять инструкции, спрятанные во внешних данных. Timeout: Outscraper 30 секунд, GigaChat 45 секунд.

**Что ещё не идеально:** ответ остаётся валидируемым текстовым шаблоном, а не формальным JSON Schema / provider-enforced JSON mode. Это последующее улучшение после runtime-проверки.

### P1 — Apps Script update endpoint accepts arbitrary status values

`updateStatus()` writes any non-empty status and doesn't enforce a finite list or state transition. The callback parser's “anything other than approve means reject” makes this broader than intended.

**Required fix:** allow only exact approved actions mapped to exact statuses; reject unknown states and invalid IDs; enforce a transition matrix (e.g. only “На рассмотрении” → “Одобрено” / “Отклонено”).

### P2 — external API and workflow runtime assumptions are not verified

The README itself warns that the Outscraper endpoint/parameters and response shape were not verified against the account's current API docs. The export also contains a sticky-note reminder to verify Loop Over Items output wiring after import. The JSON contains an explicit daily trigger in workflow 3; it should remain disabled until cost/rate limits and desired cadence are confirmed.

**Required fix:** run one low-cost Outscraper request using the current account docs, validate the actual result shape and loop behavior in a test workflow, and only then enable a limited schedule. No recurring search should be activated by default.

## 4. Apps Script observations — initial source baseline

The following observations describe the original source export before PR #2/#3 changes:
- stores its shared token in Script Properties and compares exact values;
- supports POST for lead creation, but GET for overdue lookup, duplicate checks and status updates;
- uses the first sheet in the spreadsheet;
- allocates IDs using `getLastRow()` and uses `appendRow()` without a script lock;
- returns contact data from `getOverdue()`;
- checks duplicates by normalized company/site but not atomically with insert;
- has no submission ID field for Netlify deduplication;
- writes arbitrary status values.

The original token check was fail-closed when the property was absent. It did not, however, replace per-user approval authorization or server-side input/state validation.

**Mitigations in Draft PR #2/#3:** GET is disabled; internal operations use POST bodies; Telegram actor/chat/card identity and state transitions are enforced server-side; Netlify JWS and consent are checked before parsing/storing; Netlify and Sales Engine dedupe are protected with LockService; external text/score are validated before write; overdue lookup omits contact fields.

## 5. Suggested remediation order

1. **Approval security first:** owner ID + private chat + action/id validation + server-side transition allowlist + callback acknowledgement.
2. **Intake security and privacy:** Netlify JWS verification, stable submission ID, remove PII from Telegram, limit Apps Script response fields.
3. **Storage correctness:** LockService, idempotent intake, atomic Sales Engine dedupe and safe IDs.
4. **Telegram delivery reliability:** message_id persistence, review-card state machine and manual recovery.
5. **LLM validation:** structured JSON schema and fail-closed invalid response handling.
6. **Operational validation:** Outscraper live-account request, workflow import test, timezone and credential binding review, test dataset, then controlled enablement.

## 6. Source-of-truth and deployment boundary

- The n8n exports and Apps Script are the current documented architecture in `clawdbot1/automation`.
- The README for that branch explicitly supersedes the Node.js mini-CRM/Sales Engine folders in `clawdbot`; do not deploy those Node variants as the live automation.
- Node.js PR #11/#12 in `clawdbot` may contain reusable safety patterns, but they are not a replacement for hardening the chosen n8n workflows.
- All four n8n workflow exports are inactive and use placeholders. This audit does not activate, import or change a live n8n instance.
- Live runtime state, credential bindings, Google Sheet contents, Apps Script deployment version, Netlify webhook and production status remain unverified.

## 7. Files audited

- `automation/mini-crm/workflow-1-new-lead.json`
- `automation/mini-crm/workflow-2-reminders.json`
- `automation/sales-engine/workflow-3-lead-finder.json`
- `automation/sales-engine/workflow-4-approval-handler.json`
- `automation/apps-script/Code.gs`
- `automation/README.md`
- `automation/test/test.md`


## 8. Remediation status as of 2026-11-27

The following implementation work exists in separate Draft PRs in
`ritarakunova-hub/clawdbot1`:

- **PR #2 — approval authority and message binding:** validates Telegram owner,
  private chat, action and exact originating `message_id`; persists card ID
  before adding buttons; restricts status transitions. Automated tests cover
  unauthorized owner, group chat, stale message and contradictory decision.
- **PR #3 — signed intake and duplicate safety:** verifies Netlify JWS before
  parsing raw body; enforces consent and field limits; rejects legacy unsigned
  intake; stores stable submission ID; uses LockService around duplicate
  lookup + append; moves Apps Script internal calls from GET to POST; removes
  contact details from Telegram reminders; validates Sales Engine score and
  GigaChat output before appending; uses server-side atomic company/site
  deduplication; bounds untrusted Outscraper fields; excludes phone/contact
  from GigaChat; rejects prompt-injection instructions embedded in source data;
  and adds 30s/45s timeouts for Outscraper/GigaChat; Apps Script also compares
  the internal bearer token using a constant-time helper and rejects malformed
  or overlong values.
- PR #3 code/test head `89514f5fecc7633f51cf42a66dbaf9e9dcc71c27` passed
  Node 24 and Node 26, including Apps Script auth/approval regression tests,
  signed intake, deduplication, GigaChat validation/prompt-injection/timeouts,
  graph integrity, sample sender syntax, JSON parsing for all four exports,
  runbook consistency, formula-safe submission ID fallback + retry deduplication,
  missing-header fail-closed checks, workflow-2/Sales Engine response/error
  routing, and bounded Telegram card text:
  [push CI #46106766664](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46106766664)
  and [PR CI #46106771446](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46106771446).

### Remaining blockers

1. Live n8n version, imported workflow IDs/active flags, execution state and
   credential names/types are not yet confirmed.
2. Apps Script Web App deployment and Sheet schema must be checked against the
   new headers in a test copy.
3. Current site HTML has no explicit consent checkbox/policy link. Real form
   submissions must remain disconnected until reviewed consent text and
   policy are approved and the required unchecked checkbox is added.
4. Outscraper endpoint/response shape still requires one low-cost test against
   the owner's account documentation.
5. Telegram card failure after successful send but before message-ID
   persistence still requires manual operator reconciliation. Do not blindly
   retry.
6. GigaChat uses a validated text template rather than a formal JSON Schema /
   provider-enforced JSON mode. Missing/invalid fields now fail closed; a
   structured JSON response schema remains a future robustness improvement.
7. The shared `WEBHOOK_TOKEN` is sent in internal POST bodies because Apps
   Script Web Apps do not expose arbitrary request headers. Review n8n execution
   data retention/pruning and restrict execution-history access; never export
   actual executions with resolved tokens or real lead data.

All four workflows in the source export remain inactive/placeholders. No
workflow import, activation, webhook registration, Apps Script deployment,
live Sheet mutation, production credential change or outbound message was
performed. The PRs are Draft and must be reviewed and tested in a disposable
environment before any production decision.


## Revalidation — 29 November 2026

The 27 November sections above are a dated source audit; the commit hashes and CI run recorded there are historical snapshot references, not the current PR refs.

- Current selected source PR #3 in `ritarakunova-hub/clawdbot1`: head `a8be0a73ed427f95ff102c81c143a9285942f687`. CI run [#46306432550](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46306432550) passed Node 24/26 after adding an explicit Telegram notification-error branch to workflow 1, a PII-free owner warning, regression assertions and a sandbox fault-injection runbook step. The workflow remains inactive; the sandbox step is documented, not executed.
- Graph cleanup PR #4 is synchronized to PR #3 head `a8be0a73ed427f95ff102c81c143a9285942f687`; current head `72729917a32259e4f7a555c7838e84c5b61384f8`. CI run [#46306897602](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46306897602) passed Node 24/26, including the all-nodes-reachable-from-trigger assertion. PR #4 remains Draft.
- The four exports are still source artifacts, not runtime evidence. No sandbox import/E2E, live n8n identity/version/execution check, production credential change or activation has occurred.
- P0 gates remain: approve consent/privacy wording and add the required checkbox to the public form before intake; provision isolated service accounts and test resources; confirm live n8n identity; agree a spend cap before Outscraper/GigaChat API calls. The audit findings about ambiguous Telegram outcomes remain operational constraints even with the new warning branch.


## Revalidation — 30 November 2026

The 29 November refs above are historical; this revalidation records the current selected-source snapshot.

- PR #3 remains Draft at head `a8be0a73ed427f95ff102c81c143a9285942f687`; CI run [#46306432550](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46306432550) passed Node 24/26.
- PR #4 remains Draft and mergeable, based on current PR #3. Its current head is `1aca4461722f197c21af838a74d28b67895403cb`. Code/test changes at `53e5b04edbca94db3677faa013622d4fc4403241` passed Node 24/26 in [run #46309718896](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46309718896); the final documentation head passed [run #46309947256](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46309947256).
- PR #4 adds a bounded retry (2 attempts total, 1 second apart) only to read-only Apps Script `getOverdue`/`checkExists` and idempotent `saveApprovalMessage` with the exact same Telegram chat/message IDs. Regression tests assert this allowlist; Telegram send/edit, GigaChat, Outscraper and lead writes are excluded. This is source-level configuration only; sandbox fault-injection and import on the target n8n version are still required.
- Paid GigaChat/Outscraper calls remain prohibited by the owner. All four exports remain inactive; no runtime state or production configuration changed.


- Follow-up on 30 November: PR #4 head `1aca4461722f197c21af838a74d28b67895403cb` adds a synthetic Apps Script regression for the current nested Netlify `payload.data.contact` shape, Telegram username mapping, root `created_at`, deterministic hash fallback ID and exact-event deduplication. Node 24/26 CI passed in [run #46311370419](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46311370419). This is not a live form or sandbox E2E; consent and paid API gates remain unchanged.

- Follow-up: PR #4 head `1aca4461722f197c21af838a74d28b67895403cb` also classifies phone numbers entered in the form's shared `contact` field as telephone, with synthetic regression coverage. CI [run #46311741772](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46311741772) passed on Node 24/26. This remains source/CI evidence only; no public intake is enabled.


### Current P0 source sync — 1 December 2026 (latest revalidation)

- Latest clawdbot1 PR #4 head is `9074bf0644cf8881168c1884049528ec5c219e1b`, based on PR #3 head `a8be0a73ed427f95ff102c81c143a9285942f687`. Node 24/26 Actions run [#46705568963](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46705568963) passed. Workflow 3 pins 09:00 to `Europe/Moscow`, and CI asserts the timezone and trigger time. All exports remain inactive and the paid API guard defaults off. This is source/CI evidence, not n8n runtime acceptance.
- Workflow 3 keeps `enablePaidApis=false`. A new `gigachatScope=CHOOSE_SCOPE` parameter and allowlist validator (`GIGACHAT_API_PERS`, `GIGACHAT_API_B2B`, `GIGACHAT_API_CORP`) sit between the explicit paid opt-in gate and Outscraper. Placeholder or invalid scope fails closed before the first paid request. OAuth reads the selected scope from configuration.
- The Outscraper node now uses the documented Google Maps Search GET endpoint with query/limit and `async=false`; the current export and manual runbook reflect that contract. Documentation was checked, but no account-specific credential, billing behavior, or live response was tested. GigaChat scope remains unconfirmed.
- **No paid APIs were called.** The owner instruction remains to avoid paid API execution. All four exports remain `active: false`; there was no import, activation, webhook registration, credential mutation, Sheet write or outbound message.
- Test runtime availability and sandbox E2E are still unverified. Keep the four workflows inactive until isolated test services are supplied and the required synthetic scenarios are completed.


### Follow-up: safe Telegram errors and latest source head — 1 December 2026

- Latest clawdbot1 PR #4 test head is `4a0144a686488027e33e82de2a81484585b53f22`; workflow source change `f044083b71401a23363b939e985121b8bf85f958` removes raw provider error interpolation from Workflow 3's Outscraper, duplicate check, GigaChat and lead-write Telegram alerts. They now direct the operator to inspect the n8n execution and explicitly avoid blind paid calls or writes.
- Node 24/26 Actions [#46712652201](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46712652201) passed the Apps Script/workflow regression suite, sender syntax check and parsing of all four exports. Regression now asserts that those four alert messages do not forward `$json.error`.
- All exports remain inactive; no live n8n, paid API, Telegram delivery, or sandbox fault-injection was performed. W2 `getOverdue` currently returns only ID, company, status, next action, and due date; no contact fields.


## Current release-chain revalidation — 2 December 2026

This section supersedes earlier SHA/status references above for the current release chain. Historical findings remain as dated evidence.

### SMMplanner handoff — clawdbot PR #10

- PR #10 remains **open, non-draft, unmerged** and mergeable. Current head: `6916d01e7bf24ef0e69fd7b2ea306055bb9d8229`.
- Fixed the Docker smoke test so it no longer exits immediately after `/health`. It now also asserts `/ready`, `storageWritable=true`, and `persistentStorageDirectoryConfigured=true`.
- GitHub Actions run [#46934914127](https://github.com/ritarakunova-hub/clawdbot/actions/runs/46934914127) passed on that exact head.
- The selected behaviour remains owner-approved copy handoff to SMMplanner. No direct social publishing, Amvera deployment, Telegram webhook registration or live message was performed.

### n8n source and security chain — clawdbot1 PRs #1–#4

The default branch `main` currently does **not** contain the `automation/` source tree. The base source is still proposed in PR #1. The correct stacked order is:

1. **PR #1** — source baseline, base `main`, head `claude/eager-ptolemy-ktb3lq`, SHA `730f6a664e8d9c3b82d8536bdbd86093a42be270`; open Draft, unmerged.
2. **PR #2** — owner-only approvals and exact Telegram message binding, based on PR #1; head SHA `7286af3538a57617773bdf6c5eb6e7bc4b21a6b6`; open Draft, unmerged. Node 24/26 checks passed in [run #45989359332](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/45989359332).
3. **PR #3** — Netlify JWS/consent gate, intake idempotency, privacy minimisation and API validation, based on PR #2; head SHA `bbd09db57ad4e01ab2587102a2cc6febf9f80c0c`; open Draft, unmerged. Node 24/26 checks passed in [run #46748962433](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46748962433).
4. **PR #4** — workflow recovery, retry allowlist, graph/reliability regressions; based on PR #3; head SHA `bdf96c2c8039c2e54e38f76173afeb0cab457bd9`; open Draft, unmerged. The branch was synchronized to the latest PR #3 head; compare now reports `behind = 0`. Node 24/26 checks passed in [run #46935550701](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46935550701).

PR #4 now includes the latest PR #3 README commit without dropping its own six-file hardening diff. Its CI workflow also includes the PR #4 branch in the push trigger so this branch receives its own regression checks.

**Merge order is strictly #1 → #2 → #3 → #4.** Do not merge a child first or retarget bases casually. PR #1's initial baseline commit did not have a prior-branch CI run because the Actions workflow itself was introduced in that PR; the downstream PR #2/#3/#4 runs validate all four JSON exports and the shared Apps Script regression suite.

### Readiness and hard blockers

- The four JSON exports remain `active: false`; they are not evidence of import or execution in a live n8n instance.
- No live n8n version/workflow IDs/credential bindings, test Apps Script deployment, test Google Sheet, test Telegram chat or synthetic end-to-end execution has been verified.
- The public intake remains blocked until the owner approves privacy/consent wording and a required unchecked consent checkbox is present on the form. Do not bypass the consent gate.
- Outscraper and GigaChat paid calls remain disabled. `enablePaidApis=false` and `gigachatScope=CHOOSE_SCOPE` remain fail-closed until a separate owner decision and explicit spending cap.
- The PR stack is code/CI evidence only. No PR was merged; no workflow imported/activated; no production webhook, credential, Sheet, cron or outbound message was changed.

### Next safe milestone

After the owner supplies an isolated n8n test environment, test Google Sheet, test Apps Script deployment and test Telegram bot/chat (secret values stay in the target accounts), run the synthetic workflow 1–4 acceptance scenarios from `automation/test/test.md`. Only after those pass should an owner decide on PR merges and any later controlled activation.


### Site intake reconciliation — 2 December 2026

The selected new-site candidate is clawdbot PR #14, branch `release/taina-rich-site-clean`. Its current `taina-site-v2/src/sections/Contact.astro` explicitly states that the site has **no personal-data form and no online payment**; the CTA directs visitors to the TAINA VK community. Workflow-1 still expects a signed Netlify form named `taina-diagnostic`.

Therefore workflow-1 is not integrated with the selected new-site candidate. The earlier reference in this audit to `clawdbot/taina-site/index.html` describes a legacy site/form and must not be interpreted as the active form for PR #14. If a form is later added, it requires a separate product/legal decision, approved privacy and consent wording, an unchecked mandatory consent field, matching Netlify form name and synthetic signed-intake E2E before any webhook activation. Keep workflow-1 inactive until then.
