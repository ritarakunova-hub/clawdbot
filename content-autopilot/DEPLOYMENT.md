# TAINA Content Review → SMMplanner — deployment

This service prepares and approves TAINA posts, then hands approved copy to the owner in Telegram. SMMplanner is responsible for scheduling and publishing to Telegram and VK.

## Amvera deployment (repository-root configuration)

The repository is a monorepo. Amvera reads `amvera.yml` from the **repository root**, so deploy this branch/repository from its root; do not point Amvera at `content-autopilot/` as if its nested files were the repository configuration.

The root files are intentionally scoped to this service:
- `amvera.yml` selects the root `Dockerfile`, mounts persistent storage at `/data`, and exposes port `3000`.
- The root `Dockerfile` installs only `content-autopilot` production dependencies and copies only that service.
- The root `.dockerignore` excludes the other projects, local secrets, test files and pending state from the build context.

Amvera's official configuration documentation requires its `amvera.yml` at repository root and supports `build.dockerfile`, `run.persistenceMount` and `run.containerPort`. See:
- https://docs.amvera.ru/applications/configuration/config-file.html
- https://docs.amvera.ru/applications/configuration/docker.html

After connecting the repository/branch in Amvera, verify the build log, then configure the required environment variables below. The application must run as exactly one instance: its JSON pending-state file has no distributed lock.

## Required secrets and settings

Set these only in the Amvera secret/environment-variable settings. Never commit real values.

| Variable | Required | Notes |
|---|---:|---|
| TELEGRAM_BOT_TOKEN | Yes | Dedicated bot for Content Autopilot; do not reuse the Sales Engine bot token because each bot has one active webhook URL |
| TELEGRAM_CHAT_ID | Yes | Owner's private one-to-one Telegram chat ID |
| TELEGRAM_APPROVER_ID | Yes | Numeric Telegram user ID allowed to approve drafts |
| TELEGRAM_WEBHOOK_SECRET | Yes | Random secret; Telegram sends it in the webhook header |
| INTERNAL_API_SECRET | Yes | Separate random bearer secret for /check/now |
| TIMEZONE | No | Defaults to Europe/Moscow |
| CRON_SCHEDULE | No | Defaults to 0 9 * * * |
| PERSISTENT_DATA_DIR | Set by image | Persistent volume root, `/data` |\n| PENDING_FILE | Set by image | Defaults to /data/pending.json |
| PORT | Set by image | Defaults to 3000 |

No VK or Telegram channel token is needed here. SMMplanner owns the social-channel connections and publication schedule.

## Preflight before webhook registration

1. Build and start the application in Amvera.
2. Confirm `GET /health` returns HTTP 200 over HTTPS.
3. Confirm `GET /ready` returns HTTP 200 with `ready: true`, `storageWritable: true` and `persistentStorageDirectoryConfigured: true`. The readiness check rejects `PENDING_FILE` paths outside `PERSISTENT_DATA_DIR`.
4. Check that the service has exactly one running instance and the `/data` persistent mount is active.
5. Write the public HTTPS application URL down privately. Do not send it together with secrets.

The Docker image sets `PERSISTENT_DATA_DIR=/data` and `PENDING_FILE=/data/pending.json`. Keep the state file inside this mount; readiness fails closed when the configured path is outside it. Never point production pending state at the container's ephemeral filesystem.

## Configure Telegram webhook

Only after /health and /ready pass, set the Telegram webhook from a trusted terminal. Keep the bot token out of shell history where possible; never share a URL containing it.

```bash
curl -X POST "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d "url=https://YOUR-PUBLIC-APP-URL/telegram/webhook" \
  -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
```

Check that the response contains `"ok": true`, then inspect Telegram's `getWebhookInfo` method. Do not put the bot token in screenshots, logs, tickets or chat.

## Safe pilot sequence

1. Connect the TAINA Telegram channel and VK community to SMMplanner in its own account.
2. Let the service send one calendar draft to the owner's private Telegram chat.
3. Confirm the displayed text and date.
4. Approve the draft and confirm that a separate copy-ready message arrives in the owner's private chat.
5. Copy the approved text into SMMplanner, select the Telegram and VK destinations, set the publication time, and verify the scheduled item in its calendar.
6. Run a separate cancellation test and confirm that nothing is handed off to SMMplanner.

**SMMplanner is the only publishing scheduler.** This service does not publish directly to VK or Telegram channels, does not store channel credentials and does not automate SMMplanner login/session cookies. The handoff is intentionally manual until SMMplanner provides an official supported API or import contract.

## Ambiguous delivery and manual review

Before each Telegram side effect, the service persists an intent state such as `creating_draft` or `handoff_dispatching`. If the process restarts or Telegram times out during a send, the state becomes `needs_review`; the service does not automatically resend. Inspect the private Telegram chat before any manual recovery. Do not clear `/data/pending.json` or retry an uncertain send until its outcome is known.

## Local checks

From the repository root:

```bash
docker build -t taina-content-autopilot -f Dockerfile .
```

For unit tests:

```bash
cd content-autopilot
npm ci
npm test
```

No social-channel publication, production webhook registration, or real external integration test is performed by a code merge alone.


## Rollback and state recovery

Use these steps only for a separately approved sandbox. A production rollout still requires a separate owner decision.

1. Record the deployed image/revision and the time of the issue. Stop the sandbox app so the cron cannot start another draft. Do not remove the persistent volume.
2. Before changing the app version, preserve a copy of `/data/pending.json` using the hosting platform's supported backup method. Keep the original unchanged; do not edit the file by hand.
3. Check the sandbox owner's private Telegram chat for every operation that was sending when the app stopped. Treat `creating_draft`, `handoff_dispatching`, and `topic_reminder_dispatching` as ambiguous until the chat confirms the outcome. The app converts interrupted operations to `needs_review`; do not retry them blindly.
4. If the application image is faulty, restore the last known-good image/revision while keeping the same persistent `/data` volume. Do not restore an older state file over newer state unless the owner has reviewed the resulting lost updates and duplicate-send risk.
5. Start exactly one instance. Confirm `GET /health` and `GET /ready` return 200 and `storageWritable: true`. Inspect pending records and confirm no draft or handoff was replayed.
6. If the state file is missing or invalid, stop the app and preserve the damaged copy for diagnosis. Restore only a verified backup to a separate sandbox copy first; verify the records and health checks before replacing the active sandbox state.
7. Record the restored revision, backup timestamp, health/readiness result, and any `needs_review` records. Resolve each ambiguous delivery only after checking Telegram manually.

Never delete the only copy of pending state, clear `needs_review` to force a send, or change a production webhook as part of this procedure. If the hosting platform cannot provide a verified persistent-volume backup, treat recovery as blocked and do not use the service for live handoffs.
