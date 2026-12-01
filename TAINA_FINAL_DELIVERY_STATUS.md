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


## Повторная проверка документационных head’ов — 1 декабря 2026

- Сайт: ветка содержит отчётные документы на head `43e04496fb03f5d0ea9e91a3213c96ee27d56f50`; Actions [#46717355523](https://github.com/ritarakunova-hub/clawdbot/actions/runs/46717355523) — success. Предыдущий функциональный source SHA и Netlify gates указаны выше.
- SMM: `DEPLOYMENT.md` обновлён на head `e517f68e2ba9d3739cac99e9fe1866c77b11c57e`; Actions [#46717419455](https://github.com/ritarakunova-hub/clawdbot/actions/runs/46717419455) — success, включая unit/safety, audit и Docker smoke.
- Knowledge Map: release checklist обновлён на docs-only head `d894a75711954ca034a1634a65cd2773c3d5d18b`; последний полный validate CI для исходников — [#46310540802](https://github.com/ritarakunova-hub/taina-knowledge-map/actions/runs/46310540802) на code head `669b74b7e46e4cbc5d27244f0ab9095899abaefe`; новый документационный коммит код и workflow не менял.
- Дополнительная ручная проверка Knowledge Map в чистом профиле: onboarding, стартовая synthetic карта и сохранение прошли; консольных ошибок/предупреждений не было. Desktop first screen проверен; ширина 390 px и экспорт в этой сессии вручную не проверены. Удаление тестовой карты было отменено на системном подтверждении удаления.


## Дополнительная проверка — 1 декабря 2026, вечер

### Сайт PR #5
- Добавлен root `netlify.toml`: `base = "taina-site"`, `publish = "."`; первоначальный отказ был связан с поиском несуществующего каталога `taina-site-v2`.
- На commit `d114dd3f3948ddd55decee471d8126751b6932f8` GitHub Actions [#46720428875](https://github.com/ritarakunova-hub/clawdbot/actions/runs/46720428875) — success.
- Для commit `d1ac740723f820fc469c2942b15de3e89649e31c` оба Netlify Deploy Preview отмечены success. Ссылки: [exquisite](https://deploy-preview-5--exquisite-genie-ec7145.netlify.app), [dazzling](https://deploy-preview-5--dazzling-jelly-106859.netlify.app).
- На следующем commit `d114dd3f3948ddd55decee471d8126751b6932f8` Actions успешен; оба Netlify статуса success. Production не менялся, PR остаётся Draft.

### SMM PR #10
- Исправлено неверно экранированное выражение ISO-date validation в `content-autopilot/src/posts.js`: корректные даты раньше отклонялись как невалидные.
- Добавлены direct tests на действительную дату, невозможную дату и неверный формат.
- Добавлена отдельная проверка календаря: 39 записей, уникальность дат, валидные ISO dates, актуальные 12 постов, отсутствие заданных устаревших коммерческих формулировок и лимит не более двух публикаций в неделю.
- GitHub Actions [#46726259639](https://github.com/ritarakunova-hub/clawdbot/actions/runs/46726259639) — success: unit/safety tests, dependency audit, Docker build, Docker smoke, JavaScript syntax.
- Последний SMM HEAD: `1dee997ce7cf08dbb737a8d9f6b82f3826d10be2`.
- Live Amvera, Telegram bot/webhook, persistent-volume recovery и фактический handoff в SMMplanner не тестировались.

### Knowledge Map PR #1
- Последний проверенный HEAD: `d894a75711954ca034a1634a65cd2773c3d5d18b`; полный validate CI [#46717472154](https://github.com/ritarakunova-hub/taina-knowledge-map/actions/runs/46717472154) — success.
- Новая вечерняя live/real-host/mobile acceptance не выполнялась. Не выдавать source CI за такую проверку.

### Действия владельца
1. Открыть preview сайта и визуально подтвердить главную и страницу Knowledge Map на desktop/mobile; проверить CTA во VK. Если Netlify показывает Edge Access, поделиться preview-доступом либо согласовать настройки доступа preview.
2. Для SMM отдельно разрешить sandbox: Amvera app с постоянным `/data`, тестовый Telegram bot/chat. Secret values вводит только владелец напрямую в Amvera. Без этого live acceptance невозможна.
3. Для Knowledge Map вручную проверить XLSX/CSV в Excel или LibreOffice и экран 390 px.

Merge, production, DNS/domain, production webhook, реальные публикации и платные API остаются отдельными решениями владельца.
