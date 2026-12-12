# Внешние навыки: происхождение и лицензии

Все три источника — MIT. Установлены в `.claude/skills` в проект.

| Репозиторий | Commit | Лицензия | Изменения |
|---|---|---|---|
| https://github.com/mehulkundu/social-skills | fb51052456dff5dcda993bf9bc4623103cfc55fe | MIT | взяты 10 IG-навыков, без остальных плагинов |
| https://github.com/social-media-skills/instagram-carousel-skill | 00722be062e804f8ff3ea4b031ebf139116b81e4 | MIT | удалены upload_parts.py и woopsocial.md; шаг публикации заменён на ручную передачу |
| https://github.com/Jakeschincariol/youtube-agent-skill | a2feb2104981a375ffd4f87ee04f4f5344ac43c6 | MIT | взяты все 11 yt-* навыков |

## Что не подключено

- WoopSocial, Publora, Postmately и сторонний автопостинг;
- Instagram API, YouTube OAuth/API, автозагрузка видео;
- платные сервисы и прокси;
- передача токенов третьим сторонам.

## Проверено

- `SKILL.md` и скрипты прочитаны;
- сетевые вызовы: только загрузка изображений по URL в renderer и WoopSocial
  (удалён);
- `render_carousel.py` локально отрендерил 2 слайда 1080×1350 без ошибок;
- секретов в навыках нет.
