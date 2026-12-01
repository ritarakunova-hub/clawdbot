# TAINA — итоговый статус поставки
Дата среза: 1 декабря 2026

Обозначения: CI — автоматические проверки в указанном run; ручная проверка — только действия, отмеченные ниже. Ни один PR не слит и production не менялся.

## P0 — сайт TAINA
- Репозиторий: [clawdbot](https://github.com/ritarakunova-hub/clawdbot), [PR #5](https://github.com/ritarakunova-hub/clawdbot/pull/5), ветка `feat/taina-knowledge-map-launch-site`.
- Проверенный исходный head: `7edb08ed21b9bee3c85f9584e70931ed266fcef2`; GitHub Actions [#45042243056](https://github.com/ritarakunova-hub/clawdbot/actions/runs/45042243056) — success (Python validator).
- Исходники обеих страниц проверены: формы и ввод данных отсутствуют; локальная навигация, CTA во VK, метаданные и favicon есть; заявленные цена и функции не выходят за пределы V1. Это source review, не полная проверка доступности.
- Deploy preview проекта dazzling отмечен success, но ведёт на экран Netlify Edge Access; preview exquisite отмечен failure. Страницы в браузере на desktop/mobile и фактический переход VK вручную не приняты. [Лог упавшего deploy](https://app.netlify.com/projects/exquisite-genie-ec7145/deploys/6b0313bd45e44c156957671a).
- Статус: код готов к review; visual acceptance и выбор целевого Netlify проекта остаются открытыми.

## P0 — SMM handoff
- Репозиторий: [clawdbot](https://github.com/ritarakunova-hub/clawdbot), [PR #10](https://github.com/ritarakunova-hub/clawdbot/pull/10), ветка `fix/taina-smm-handoff-safety-v1`.
- Проверенный head: `0449e985c4cae3fbecf9a0ecec8620e7556c06be`; GitHub Actions [#46105161563](https://github.com/ritarakunova-hub/clawdbot/actions/runs/46105161563) — success: locked install, unit/safety и HTTP smoke tests, moderate audit, Docker build/container smoke, syntax.
- Source review: root Amvera config использует root Dockerfile и постоянный mount `/data`; требуется одна реплика. Approval связан с владельцем, личным чатом и ID исходного сообщения; webhook secret и bearer auth проверяются; неоднозначные Telegram sends требуют ручной проверки; прямой publishing adapter отсутствует.
- Ручной Amvera/Telegram/SMMplanner запуск и восстановление не выполнялись. Упавший Netlify preview не отменяет зелёный SMM CI.
- Статус: кандидат для review; live acceptance ждёт отдельного sandbox.

## P1 — Knowledge Map V1
- Репозиторий: [taina-knowledge-map](https://github.com/ritarakunova-hub/taina-knowledge-map), [PR #1](https://github.com/ritarakunova-hub/taina-knowledge-map/pull/1), ветка `feat/process-diagnostic-engine`.
- Проверенный head: `669b74b7e46e4cbc5d27244f0ab9095899abaefe`; GitHub Actions [#46310540802](https://github.com/ritarakunova-hub/taina-knowledge-map/actions/runs/46310540802) — success: locked install, high-threshold audit, unit, Playwright, production build.
- Workflow `deploy.yml` деплоит GitHub Pages только при push в `main` или ручном запуске; PR validation не публикует. Никакого deploy/merge не выполнялось.
- Read-only просмотр опубликованной страницы подтвердил загрузку интерфейса и synthetic demo; во второй вкладке отобразилась блокировка редактирования. Полный сценарий приёмки, мобильный размер 390 px, экспортные файлы и поведение на целевом хостинге вручную не подтверждены.
- Статус: код готов к review; целевой hosting/device acceptance остаются открытыми.

## P2 — n8n
- [clawdbot1 PR #4](https://github.com/ritarakunova-hub/clawdbot1/pull/4), head `4a0144a686488027e33e82de2a81484585b53f22`; Actions [#46712652201](https://github.com/ritarakunova-hub/clawdbot1/actions/runs/46712652201) — success на Node 24/26.
- Исправлено redaction четырёх Telegram alerts workflow-3; все четыре exports остаются `active: false`. Платные API и production не запускались.

## Решения, требующие отдельного разрешения
Merge с публикацией, production deploy, Netlify project/domain/DNS binding, production credentials/webhook, реальные сообщения/публикация и платные API.
