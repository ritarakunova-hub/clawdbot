# TAINA — release checklist
Срез доказательств: 1 декабря 2026. Все действия в этом списке относятся к отдельному решению о выпуске.

## Сайт — PR #5
- [x] Python validator на исходном head `7edb08ed21b9bee3c85f9584e70931ed266fcef2`, Actions [#45042243056](https://github.com/ritarakunova-hub/clawdbot/actions/runs/45042243056).
- [x] Source review: две страницы, локальные ссылки и CTA, метаданные/favicon; форма и сбор заявок отсутствуют.
- [ ] Получить доступный deploy preview; визуально принять desktop и mobile обеих страниц.
- [ ] Нажать VK CTA и сверить конечное сообщество.
- [ ] Разобрать падение Netlify exquisite; установить целевой Netlify project/branch/build settings без изменения production binding.
- [ ] До включения формы завершить правовую/infrastructure проверку из `taina-site/PERSONAL-DATA-COMPLIANCE.md`.
- [ ] Production release — только после отдельного решения владельца.

## SMM — PR #10
- [x] Actions [#46105161563](https://github.com/ritarakunova-hub/clawdbot/actions/runs/46105161563): unit/safety, HTTP smoke, audit, Docker build/container smoke, JS syntax.
- [x] Проверить root `amvera.yml`/Dockerfile, mount `/data`, одну реплику, auth и отсутствие прямого publishing.
- [ ] В отдельном sandbox пройти health/ready, approval/cancel, отказ чужим и устаревшим callbacks, restart persistence и неоднозначный send recovery по `content-autopilot/DEPLOYMENT.md`.
- [ ] Подтвердить backup/restore постоянного state до любого production rollout.
- [ ] Не менять production webhook/secrets и не публиковать пост.

## Knowledge Map — PR #1
- [x] Actions [#46310540802](https://github.com/ritarakunova-hub/taina-knowledge-map/actions/runs/46310540802): locked install, audit, unit, Playwright, build.
- [x] CI включает Chromium и изолированные IndexedDB commit/abort rollback проверки.
- [ ] На целевом host проверить Pages persistence/security headers и реальное открытие сборки.
- [ ] Пройти user flows и ошибки импорта/пустые/длинные значения; проверить XLSX/CSV в Excel/LibreOffice.
- [ ] Выполнить приёмку на desktop и 390 px; полный multi-tab lifecycle.
- [ ] Только synthetic или отдельно разрешённые обезличенные данные; самостоятельную публичную продажу не включать.

## n8n — P2
- [x] PR #4 Actions [#46712652201](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46712652201) passed Node 24/26.
- [x] Все exports inactive; paid Outscraper/GigaChat calls не запускались.
- [ ] Sandbox fault-injection — позже, если будет нужна live-приёмка; не активировать production workflow.

## Запреты выпуска
До отдельного решения владельца: не merge/deploy в production, не менять DNS/domain/bindings/credentials/webhooks, не включать intake, не отправлять реальные сообщения, не публиковать посты и не запускать платные API.
