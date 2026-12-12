# Ежедневная работа с SMM

## 1. Проверить связь

```bash
curl -s http://127.0.0.1:3000/health
curl -s http://127.0.0.1:3000/health/telegram
```

`/health/telegram` возвращает `{"ok":true,"latencyMs":...}`.
Если `ok:false` — сервер не видит Telegram, публикация невозможна.

## 2. Дать тему

Пример: «Почему AI без системы ускоряет хаос».
Агент готовит:
- текст;
- карусель (Dark или Cream);
- превью;
- запись в `content-plan.json` со статусом `approved`.

## 3. Проверить превью

В Telegram приходит альбом + кнопки:
- **Опубликовать** — публикация в канал/сообщество;
- **Отменить** — пост не выходит.

Без ответа пост ждёт; время публикации не отменяет его.

## 4. Результат

После нажатия бот присылает:
- «Опубликовано»;
- при ошибке — «Не опубликовано: …» с причиной.

Статус и ссылки — в `content-plan.json` и `autopost-log.jsonl`.

## 5. Если Telegram недоступен

Симптом: `poll failed: fetch failed`, `/health/telegram` → 503.

1. Проверить с сервера:
   ```bash
   curl -4 -s https://api.telegram.org/bot<token>/getMe
   ```
2. Если ответа нет — сеть сервера блокирует Telegram.
   Решение: relay/прокси и `TELEGRAM_API_BASE=https://<relay>`.
3. Перезапустить:
   ```bash
   docker compose up -d --force-recreate smm
   docker logs taina-smm-1 --tail 20
   ```
4. Убедиться, что нет второго poller'а:
   ```bash
   docker ps --format '{{.Names}}' | grep smm
   ```
   Должен быть ровно один контейнер.

## 6. VK

- Текст публикуется групповым токеном.
- Фото — только с `VK_USER_TOKEN`; иначе `mediaSkipped`.
- Публикация в VK идёт после подтверждения в Telegram.

## 7. Что не публикуется автоматически

Instagram, YouTube, Дзен — только материалы для ручной загрузки.
