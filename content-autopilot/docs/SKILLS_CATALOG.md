# Каталог навыков TAINA

Все навыки лежат в `.claude/skills` (источник) и синхронизируются в
`.dsh/skills` командой `npm run skills:install`.

Всего: **82 навыка** — 29 TAINA/Instagram/YouTube + 53 маркетинговых
(`coreyhaines31/marketingskills`, MIT).

## Свои навыки

| Навык | Когда вызывать | Результат |
|---|---|---|
| `taina-brand` | перед любым текстом, каруселью, сценарием | позиционирование, голос, факты, CTA, запреты |
| `taina-content-strategy` | план месяца, новая рубрика | цели, рубрики, календарь, серии |
| `taina-cross-platform` | один исходник → несколько площадок | матрица адаптаций, разные тексты |
| `vk-content` | пост или карточки для VK | самостоятельный VK-текст, структура, CTA |
| `vk-clips` | короткий ролик VK | идея, сценарий, раскадровка, субтитры, обложка |
| `taina-editorial-design` | карусель, обложка, финал | сетка, типографика, композиции, QA |
| `taina-content-analytics` | раз в неделю | журнал, метрики, гипотезы |

## Instagram (внешние, MIT)

| Навык | Результат |
|---|---|
| `ig-reel` | хук, сценарий, текст на экране, тайминг |
| `ig-caption` | подпись, первый экран, хэштеги, линт |
| `ig-carousel` | структура карусели и тексты слайдов |
| `ig-story` | последовательность Stories, стикеры, CTA |
| `ig-profile` | аудит профиля, био, хайлайты, сетка |
| `ig-plan` | план недели и вовлечение |
| `ig-repurpose` | длинный материал → серия reels/каруселей |
| `ig-viral` | разбор успешных публикаций, swipe file |
| `ig-audit` | разбор метрик и что перестать делать |
| `ig-human` | очистка текста от AI-следов, оценка естественности |
| `instagram-carousel-skill` | локальный рендер JPEG, contact sheet, manifest с alt |

Публикация Instagram — **вручную**. WoopSocial удалён.

## YouTube (внешние, MIT)

| Навык | Результат |
|---|---|
| `yt-script` | хук и полный сценарий с retention-битами |
| `yt-package` | заголовок + обложка как пара, линт |
| `yt-edit` | монтажный план по транскрипту |
| `yt-comment` | ответы на комментарии |
| `yt-plan` | план публикаций |
| `yt-viral` | разбор успешных видео, формула |
| `yt-retention` | где падает удержание и что менять |
| `yt-shorts` | нарезка Shorts из длинного видео |
| `yt-seo` | описание, теги, поисковые запросы |
| `yt-chapters` | главы по правилам YouTube |
| `yt-audit` | аудит канала |

Загрузка YouTube — **вручную**, OAuth/API не подключены.

## Маркетинг (внешние, MIT)

Установлены 53 навыка `coreyhaines31/marketingskills` (commit `913b902`).
Происхождение и проверка — `SKILLS_PROVENANCE.md`.

| Группа | Навыки |
|---|---|
| Стратегия и оффер | `product-marketing`, `marketing-plan`, `offers`, `pricing`, `marketing-ideas`, `marketing-psychology`, `marketing-council`, `launch` |
| CRO и захват | `cro`, `lead-magnets`, `popups`, `free-tools`, `signup`, `onboarding`, `paywalls`, `ab-testing` |
| Копирайтинг | `copywriting`, `copy-editing`, `social`, `emails`, `cold-email`, `sales-enablement` |
| Аналитика | `analytics`, `conversion-tracking`, `attribution`, `revops` |
| Поиск и контент | `seo-audit`, `ai-seo`, `content-strategy`, `schema`, `site-architecture`, `programmatic-seo`, `link-building`, `directory-submissions`, `public-relations`, `competitors`, `competitor-profiling`, `reverse-engineer-marketing`, `customer-research`, `community-marketing`, `co-marketing`, `referrals`, `influencer-marketing`, `events`, `prospecting` |
| Каналы и креатив | `ads`, `ad-creative`, `aso`, `sms`, `video`, `image`, `churn-prevention`, `marketing-loops` |

Аудит и план лидогенерации: `deliverables/marketing-audit-2026-12-15.md`.

## Проверено

- `skills-integrity`: 29 навыков, frontmatter, kebab-case, нет WoopSocial и секретов;
- `taina-brand` и `taina-editorial-design` загружены основным агентом;
- `render_carousel.py` внешнего навыка отрендерил 2 слайда 1080×1350 без ошибок.
