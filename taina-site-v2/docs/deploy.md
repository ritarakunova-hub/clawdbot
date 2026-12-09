# Деплой TAINA Rich Site — актуальное состояние

Последнее обновление: 04.12.2026.

## Ветка и статус

- Кандидат на релиз: `release/taina-rich-site-clean` (PR #14), head
  `709135a51ac1a4c8713bdda4581d7a242e91a54d`.
- Ветка не слита в default branch (`claude/greeting-fhvuma`) — это не
  опубликованный сайт.
- Проект собирается из `taina-site-v2`: Astro, Node 22, статический вывод
  в `dist`.
- Корневой `netlify.toml` задаёт build base `taina-site-v2`, команду
  `npm run build` и папку публикации `dist`.
- Индексация выключена дважды: `<meta name="robots" content="noindex">` в
  `src/layouts/Layout.astro` и заголовок `X-Robots-Tag: noindex` в
  `netlify.toml`. Снимать только по отдельному решению владельца.

## Что входит в текущую версию

- Графический hero с Three.js, адаптивным качеством и статичным fallback.
- Три направления: «Смыслы», «Образы», «Системы».
- Локальное демонстрационное окно с заранее подготовленными ответами.
- Калькулятор стоимости времени на поиск информации.
- Адаптивная навигация, остановка анимации, reduced-motion.
- Первый коммерческий шаг: AI-разбор процесса — 5 000 ₽, около 60 минут
  онлайн, письменное резюме, до трёх рекомендаций.
- Контакт: переход в VK-сообщество `https://vk.ru/tainastudio`.

## Чего сайт сейчас НЕ делает

- Не отправляет сообщения в живую AI-модель (демо — mock).
- Не собирает заявки формой и не принимает оплату.
- Не продаёт Knowledge Map автоматически.
- Не содержит прежних тарифов 15 000 / 70 000 / 150 000 ₽. Актуальные
  коммерческие данные — `src/content/prices.ts`.

## Проверки CI (файл `.github/workflows/taina-rich-site.yml`)

Workflow запускается на pull request, затрагивающий `taina-site-v2/**`,
`netlify.toml` или сам workflow. Шаги:

1. Валидация корневого TOML.
2. `npm ci` на Node 22.
3. `npm audit` и `npm audit --omit=dev` — 0 уязвимостей.
4. `npm run build`.
5. `npm run check`.
6. `npm run lint`.
7. `npm run contrast`.
8. `npx playwright install --with-deps chromium && npm test`.

## Локальный запуск (Windows)

```powershell
cd taina-site-v2
npm ci
$env:ASTRO_TELEMETRY_DISABLED = "1"   # иначе CLI пишет в домашний каталог
npm run build
npm run preview -- --port 4321
```

Открыть `http://localhost:4321`. Остановить: `Ctrl+C` в окне preview.

## Порядок выпуска

1. Проверить diff PR #14 и зелёные статусы CI на актуальном head.
2. Открыть Netlify Deploy Preview и проверить desktop 1440 px, 390 px,
   калькулятор, меню, ссылку VK, WebGL fallback и reduced-motion.
3. Получить явное подтверждение владельца.
4. После подтверждения — слить PR и при необходимости сменить production
   branch/домен.
5. Убирать `noindex` только после отдельного решения о публичном запуске и
   проверки домена, canonical URL, Open Graph и sitemap.

## Внешние действия, требующие доступа или решения владельца

- Netlify: авторизация, проверка Preview/Production branch, настройки
  домена, причина замечаний `Redirect rules` / `Pages changed`.
- Проверка preview на реальных iPhone и Android.
- Выбор домена и разрешение на индексацию.
- Формы, оплата, живая модель, n8n/webhook, CRM — отдельные интеграции;
  в рамках этого релиза их не добавляем.
