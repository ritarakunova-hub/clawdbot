# Вернуть прямой Telegram API.
set -e
cd /opt/taina
cp env/smm.env env/smm.env.bak-$(date +%Y%m%d-%H%M%S)
sed -i 's|^TELEGRAM_API_BASE=.*|TELEGRAM_API_BASE=https://api.telegram.org|' env/smm.env
chmod 600 env/smm.env
docker compose up -d --force-recreate smm 2>&1 | tail -3
sleep 15
SECRET=$(grep '^INTERNAL_API_SECRET=' env/smm.env | cut -d= -f2)
curl -s -H "Authorization: Bearer $SECRET" http://127.0.0.1:3000/health/telegram
echo
