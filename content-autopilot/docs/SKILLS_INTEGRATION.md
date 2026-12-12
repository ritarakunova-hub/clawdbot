# Интеграция навыков в DSH

`.claude/skills` — формат Claude Code; DSH его **не сканирует**.
DSH ищет навыки в:

| Приоритет | Корень |
|---|---|
| 100 | `<projectRoot>/.dsh/skills` |
| 200 | `<projectRoot>/.agents/skills` |
| 400 | `~/.dsh/skills` |

`projectRoot` — ближайший родитель с `.git`, иначе текущий cwd.

## Рабочий механизм

```bash
node scripts/install-skills.js                 # в git-root проекта
node scripts/install-skills.js --root <path>   # явный корень (например, workspace)
npm run skills:install
```

Скрипт копирует `.claude/skills/*` в `<root>/.dsh/skills`, сохраняя структуру
`<name>/SKILL.md`. После копирования DSH подхватывает навыки на следующем шаге
без перезапуска.

## Проверено основным агентом

- каталог DSH показал 29 навыков: 10 `ig-*`, 11 `yt-*`,
  `instagram-carousel-skill`, 7 TAINA-навыков;
- `skill taina-brand` загрузился, вернул инструкции и base directory;
- `skill taina-editorial-design` загрузился;
- `test/skills-integrity.js` проверяет frontmatter, kebab-case, отсутствие
  WoopSocial, секретов и опасных установок, а также синхронизацию копии.

## Обновление

После правки `.claude/skills` повторить `npm run skills:install`.
Копия в `.dsh/skills` — производная; источник правды `.claude/skills`.
