# Отчёт: SMM-система TAINA

Дата: 14 декабря 2026. Ветка: `feat/social-skills`.

## 1. Какие внешние навыки установлены

Все репозитории MIT, склонированы с фиксацией commit SHA, изучены
`SKILL.md`, скрипты и зависимости. Ничего не запускалось через `curl | bash`.

| Источник | SHA | Что взято |
|---|---|---|
| mehulkundu/social-skills | `fb51052456dff5dcda993bf9bc4623103cfc55fe` | 10 Instagram-навыков: reel, caption, carousel, story, profile, plan, repurpose, viral, audit, human |
| social-media-skills/instagram-carousel-skill | `00722be062e804f8ff3ea4b031ebf139116b81e4` | локальный рендер каруселей (Pillow, без браузера) |
| Jakeschincariol/youtube-agent-skill | `a2feb2104981a375ffd4f87ee04f4f5344ac43c6` | 11 навыков `yt-*` |

Установка: `.claude/skills/` (в проект, не глобально). Claude Code в среде
не установлен, поэтому навыки разложены вручную по стандартной структуре;
команды `/ig-*` и `/yt-*` доступны агентам, читающим `.claude/skills`.

**Отключено:** WoopSocial и любой сторонний постинг. Из навыка карусели
удалены `scripts/upload_parts.py` и `references/woopsocial.md`, шаг публикации
заменён на ручную передачу файлов. Instagram и YouTube — только материалы.

## 2. Какие навыки созданы внутри TAINA

`.claude/skills/`:
- `taina-brand` — позиционирование, аудитория, голос, факты, CTA, запреты;
- `taina-content-strategy` — исследование, цели, рубрики, календарь, серии;
- `taina-cross-platform` — один исходник → разные площадки;
- `vk-content` — самостоятельные VK-посты и карточки;
- `vk-clips` — сценарии VK Клипов;
- `taina-editorial-design` — Dark/Cream, сетки, типографика, QA;
- `taina-content-analytics` — журнал, метрики, еженедельный разбор.

Документы: `docs/SOCIAL_MEDIA_STRATEGY.md`, `docs/TAINA_BRAND_VOICE.md`,
`docs/PLATFORM_RULES.md`, `docs/CONTENT_ANALYTICS.md`,
`docs/CAROUSEL_DESIGN_SYSTEM.md`, `docs/AGENT_WORKFLOW.md`.

## 3. Зависимости

- Python 3 + Pillow — рендер каруселей (уже использовался).
- Node.js — существующий autoposter, без новых npm-зависимостей.
- Внешние навыки — markdown + Python-скрипты, без платных сервисов.

## 4. Как работает Instagram

1. `ig-plan` / `ig-carousel` — идея и структура.
2. `instagram-carousel-skill` — локальный рендер JPEG, contact sheet, manifest
   с alt-текстами (проверено на тесте: 2 слайда, 1080×1350).
3. `ig-caption`, `ig-human` — подпись и проверка естественности.
4. Публикация — вручную. API и WoopSocial не подключены.

## 5. Как работает VK

1. `vk-content` — самостоятельный пост, без копирования Instagram.
2. `vk-clips` — сценарий, раскадровка, субтитры, обложка.
3. Публикация — существующий autoposter после подтверждения владельца.
4. Фото в VK требуют пользовательского токена; без него — текст.

## 6. Как работает YouTube

- `yt-script`, `yt-package`, `yt-edit`, `yt-plan`, `yt-viral`, `yt-retention`,
  `yt-shorts`, `yt-seo`, `yt-chapters`, `yt-comment`, `yt-audit`.
- Только подготовка материалов: сценарии, заголовки, обложки, главы, SEO.
- OAuth, API и загрузка не подключены.

## 7. Что изменилось в каруселях

- Две закреплённые визуальные системы вместо импровизации.
- Один слайд — одна мысль; разные типы композиций.
- Текст локальными шрифтами, не внутри AI-картинки.
- Проверка размеров, обрезки, читаемости и общего preview.
- Структура `output/YYYY-MM-DD-topic/` с исходником, адаптациями и отчётом.

## 8. Тестовые материалы

`output/2026-12-14-ai-system/`:
- Instagram Dark — 6 слайдов;
- Instagram Cream — 6 слайдов;
- VK-пост;
- сценарий VK Клипа;
- сценарий YouTube Shorts;
- план длинного видео и варианты заголовков;
- таблица адаптации;
- `preview/contact-sheet.png`, `preview/preview.html`;
- `content-plan.json` (draft, совместим с autoposter);
- `source.md`, `design-notes.md`.

Проверено: 12 из 12 слайдов 1080×1350, кириллица локальными шрифтами,
обложки и финалы есть, направления не смешаны.

## 9. Что требует ручной работы

- публикация в Instagram и YouTube;
- VK-фото без пользовательского токена;
- метрики Instagram/YouTube — вручную;
- монтаж видео и озвучка;
- финальное «да» владельца.

## 10. Ограничения

- Claude Code в среде нет: `.claude/skills` — переносимая структура, не
  автозагрузка DSH.
- Внешние IG/YT-навыки не прогонялись на полном цикле (кроме рендера карусели).
- Production не менялся: сервер и текущий автопостер не перезапускались.
- Секреты не запрашивались и не передавались.

## 11. Механизм подключения навыков

DSH не читает `.claude/skills`. Рабочий корень — `<projectRoot>/.dsh/skills`.
Добавлен `scripts/install-skills.js` и `npm run skills:install`: копирует
29 навыков в `.dsh/skills`. Проверено основным агентом: каталог DSH показал
все навыки, `skill taina-brand` и `skill taina-editorial-design` загрузились.
Подробно: `docs/SKILLS_INTEGRATION.md`.

## 12. QA и визуальный аудит

- `docs/QA_GATE.md` — обязательные проверки перед выдачей.
- `carousels/qa_check.py` — размеры, имена, дубли, 0 проблем на 12 слайдах.
- `output/2026-12-14-ai-system/visual-audit.md` — разбор каждого слайда.
- `qa-signoff.md` — подписанный чек-лист.
- `composition-library/` — крупный объект и сравнение в двух направлениях.

## 13. Тесты

`npm test` — exit 0, включая `skills-integrity`: 29 навыков, kebab-case,
frontmatter, отсутствие WoopSocial и секретов, синхронизация копии.

Production не менялся, публикация не выполнялась.
