# Диагностика сети (локальное окружение оператора)

Дата: 12 декабря 2026. Секреты не выводились.

## Что проверено

| Проверка | Результат |
|---|---|
| Node.js | v24.18.0 |
| DNS `api.telegram.org` A | 149.154.166.110 |
| DNS `api.telegram.org` AAAA | 2001:67c:4e8:f004::9 |
| DNS `api.vk.com` A | 87.240.137.208/207/206 |
| DNS `api.vk.com` AAAA | нет записи |
| HTTPS Telegram (`/`) | 200, ~2,5 с |
| HTTPS VK (`getServerTime`) | timeout 10 с |
| HTTP(S)_PROXY | не заданы |
| NODE_USE_ENV_PROXY | не задан |

## Вывод

1. **Telegram доступен**, но медленно; IPv6-адрес есть, IPv4 — рабочий.
   Node по умолчанию может выбрать IPv6 и получить таймаут. Решение:
   `dns.setDefaultResultOrder('ipv4first')` или `--dns-result-order=ipv4first`
   (уже используется в локальных скриптах).
2. **VK API из сети оператора недоступен** (таймаут), хотя с сервера VK
   работает. Это ограничение канала оператора/VPN, а не кода.
3. Бот работает **на сервере**, а не на машине оператора. Внешние проверки
   `https://smm.45-12-114-222.nip.io/health` из РФ и Словении вернули `401`,
   `/telegram/webhook` — `404`: Caddy и Express подняты. Значит, недоступность
   SSH/HTTPS у оператора не останавливает бота.
4. `getWebhookInfo`: URL пуст, `pending_update_count = 0`,
   `allowed_updates = ["callback_query"]` — приложение в polling-режиме.
5. Прокси на сервере не настроен; при необходимости задаётся через
   `HTTPS_PROXY`/`NO_PROXY` и `NODE_USE_ENV_PROXY=1` (Node 24).

## Что не проверено

- Docker-образ локально не собран: Docker в среде оператора не установлен.
- Production-перезапуск не выполнялся: SSH к серверу нестабилен.

## Безопасная конфигурация

- `TELEGRAM_MODE=webhook` или `polling`, не оба;
- `NETWORK_TIMEOUT_MS=20000`, long polling — 35 с;
- IPv4-first для Telegram;
- прокси только на сервере, без записи паролей в логи.
