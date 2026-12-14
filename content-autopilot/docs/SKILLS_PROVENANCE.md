# Внешние навыки: происхождение и проверка

## Instagram / YouTube / карусели

См. `docs/SKILLS_INTEGRATION.md`.

## Маркетинг: coreyhaines31/marketingskills

- Репозиторий: https://github.com/coreyhaines31/marketingskills
- Лицензия: MIT (Copyright 2025 Corey Haines), файл `LICENSE-marketingskills.txt`.
- Commit: `913b9028f33948979784d5fe012f604d42eb9b7c` (14.12.2026).
- Установлено: 53 навыка в `.claude/skills`, синхронизировано в `.dsh/skills`.
- Навыки — markdown-инструкции; скрипты репозитория (eval, проверки README)
  в проект не копировались и не запускались.
- Сеть: навыки могут рекомендовать проверку сайтов/каталогов; никаких
  автопубликаций, токенов и платных сервисов не подключают.
- Назначение: лидогенерация, CRO, оффер, цены, копирайтинг, SEO/AEO,
  аналитика, контент, запуск.

Проверка: `node test/skills-integrity.js` — 82 навыка, frontmatter,
kebab-case, опасные установки и секреты не найдены.
