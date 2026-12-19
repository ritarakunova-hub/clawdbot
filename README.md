# TAINA — монорепозиторий

Проекты TAINA Studio: сайт, контент-автоматизация, продажи и Knowledge Map.

## SMM / Content Autopilot

- Сервис: [content-autopilot](content-autopilot/) — согласование контента и автопубликация.
- Документация: [README](content-autopilot/README.md), [DEPLOYMENT](content-autopilot/DEPLOYMENT.md), [TROUBLESHOOTING](content-autopilot/TROUBLESHOOTING.md).
- Кейс для портфолио: [SMM_CASE_STUDY.md](SMM_CASE_STUDY.md).
- Быстрый старт: `cd content-autopilot && npm ci && npm test`.
- Текущий статус: **PARTIALLY READY** — код и локальные тесты готовы; production-интеграция и реальные публикации не подтверждены.

Фактический режим сервиса — **Mode A (SMMplanner handoff)**; **Mode B (direct autoposter)** — opt-in внутренний инструмент, выключен по умолчанию. Режимы не смешиваются.

## Другие каталоги

- `taina-site-v2/` — сайт (Astro, Cloudflare Pages).
- `sales-engine/`, `mini-crm/`, `taina-knowledge-base/`, `taina-site/` — смежные проекты.
- `legacy`/исторические материалы и Amvera: не используются; см. `docs/deprecate-amvera` и `content-autopilot/DEPLOYMENT.md`.

Секреты, токены и реальные `.env` в репозиторий не коммитятся. Публикации и регистрация webhook — только с отдельного разрешения владельца.
