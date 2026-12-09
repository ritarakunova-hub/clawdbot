# TAINA Content Review → SMMplanner — deployment

This service prepares and approves TAINA posts, then hands approved copy to the
owner in Telegram. SMMplanner is responsible for scheduling and publishing to
Telegram and VK.

## Hosting: any Docker host with a persistent volume

Amvera is **no longer used** by TAINA. The repository still contains a root
`amvera.yml` for historical reasons; ignore it. The supported deployment is a
Docker host with a persistent disk, following the TAINA infrastructure runbook
(`infra/README.md` in the TAINA workspace) — one server running several
containers behind Caddy.

Requirements for the host:

- Docker and Docker Compose.
- A persistent volume mounted at `/data`.
- Exactly **one** running instance: the JSON pending-state file has no
  distributed lock.
- HTTPS in front (Caddy handles certificates).

The root `Dockerfile` builds only this service and ignores the other
repositories' projects; the root `.dockerignore` keeps secrets, tests and
pending state out of the build context.

## Required secrets and settings

Set these in the host's secret/environment settings. Never commit real values.

| Variable | Required | Notes |
|---|---:|---|
| TELEGRAM_BOT_TOKEN | Yes | Dedicated bot for Content Autopilot; do not reuse the Sales Engine bot token because each bot has one active webhook URL |
| TELEGRAM_CHAT_ID | Yes | Owner's private one-to-one Telegram chat ID |
| TELEGRAM_APPROVER_ID | Yes | Numeric Telegram user ID allowed to approve drafts |
| TELEGRAM_WEBHOOK_SECRET | Yes | Random secret; Telegram sends it in the webhook header |
| INTERNAL_API_SECRET | Yes | Separate random bearer secret for /check/now |
| TIMEZONE | No | Defaults to Europe/Moscow |
| CRON_SCHEDULE | No | Defaults to 0 9 * * * |
| ENABLE_CRON | No | Defaults to false; set true only after the manual handoff is accepted |
| PERSISTENT_DATA_DIR | Yes | Persistent volume root, `/data` |
| PENDING_FILE | Yes | Must be inside PERSISTENT_DATA_DIR, e.g. `/data/pending.json` |
| PORT | No | Defaults to 3000 |
| EMAIL_ENABLED | No | Must remain `false`: no email without documented consent and a lawful basis |

No VK or Telegram channel token is needed here. SMMplanner owns the
social-channel connections and publication schedule.

## Build and run

From the repository root:

```sh
docker build -t taina-content-autopilot .
docker run -d --name smm \
  --env-file /opt/taina/secrets/smm.env \
  -v smm-data:/data \
  -p 3000:3000 \
  taina-content-autopilot
```

In the TAINA compose setup the service is part of the shared stack; see
`infra/docker-compose.example.yml`.

For unit tests:

```sh
cd content-autopilot
npm ci
npm test
```

No social-channel publication, production webhook registration, or real
external integration test is performed by a code merge alone.

## Preflight before webhook registration

1. Build and start the application on the host.
2. Confirm `GET /health` returns HTTP 200 over HTTPS.
3. Confirm `GET /ready` returns HTTP 200 with `storageWritable: true` and
   `persistentStorageDirectoryConfigured: true`. Readiness rejects a
   `PENDING_FILE` outside `PERSISTENT_DATA_DIR` with HTTP 503.
4. Check that the service has exactly one running instance and the `/data`
   volume is mounted.
5. Write the public HTTPS URL down privately. Do not send it together with
   secrets.

## Configure Telegram webhook

Only after /health and /ready pass, set the webhook from a trusted terminal.
Keep the bot token out of shell history where possible; never share a URL
containing it.

```bash
curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://YOUR-PUBLIC-APP-URL/telegram/webhook" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```

Check that the response contains `"ok": true`, then inspect Telegram's
`getWebhookInfo`. Do not put the bot token in screenshots, logs, tickets or
chat.

## Safe pilot sequence

1. Connect the TAINA Telegram channel and VK community to SMMplanner in its own
   account.
2. Let the service send one calendar draft to the owner's private Telegram chat.
3. Confirm the displayed text and date.
4. Approve the draft and confirm that a separate copy-ready message arrives in
   the owner's private chat.
5. Copy the approved text into SMMplanner, select the Telegram and VK
   destinations, set the publication time, and verify the scheduled item in its
   calendar.
6. Run a separate cancellation test and confirm that nothing is handed off to
   SMMplanner.

**SMMplanner is the only publishing scheduler.** This service does not publish
directly to VK or Telegram channels and does not automate SMMplanner login.

## Ambiguous delivery and manual review

Before each Telegram side effect, the service persists an intent state such as
`creating_draft` or `handoff_dispatching`. If the process restarts or Telegram
times out during a send, the state becomes `needs_review`; the service does not
automatically resend. Inspect the private Telegram chat before any manual
recovery. Do not clear `/data/pending.json` or retry an uncertain send until
its outcome is known.

## Rollback and state recovery

Use these steps only for a separately approved sandbox. A production rollout
requires a separate owner decision.

1. Record the deployed image/revision and the time of the issue. Stop the app
   so the cron cannot start another draft. Do not remove the persistent volume.
2. Preserve a copy of `/data/pending.json` using the hosting platform's backup
   method. Do not edit the file by hand.
3. Check the owner's private Telegram chat for every operation that was sending
   when the app stopped. Treat `creating_draft`, `handoff_dispatching` and
   `topic_reminder_dispatching` as ambiguous until the chat confirms the
   outcome.
4. If the image is faulty, restore the last known-good image while keeping the
   same volume. Do not restore an older state file over newer state without
   reviewing lost updates and duplicate-send risk.
5. Start exactly one instance. Confirm `/health` and `/ready` return 200 with
   `storageWritable: true`.
6. If the state file is missing or invalid, stop the app and preserve the
   damaged copy for diagnosis.
7. Record the restored revision, backup timestamp, health result and any
   `needs_review` records.

Never delete the only copy of pending state, clear `needs_review` to force a
send, or change a production webhook as part of this procedure.
