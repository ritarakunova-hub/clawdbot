# Применить relay на сервере.
# Использование: RELAY_URL=https://xxx.workers.dev bash apply.sh
set -e
cd /opt/taina
if [ -z "$RELAY_URL" ]; then
  echo "Нужно: RELAY_URL=https://<worker>.workers.dev bash apply.sh"
  exit 1
fi

cp env/smm.env env/smm.env.bak-$(date +%Y%m%d-%H%M%S)
grep -q '^TELEGRAM_API_BASE=' env/smm.env || echo "TELEGRAM_API_BASE=$RELAY_URL" >> env/smm.env
sed -i "s|^TELEGRAM_API_BASE=.*|TELEGRAM_API_BASE=$RELAY_URL|" env/smm.env
chmod 600 env/smm.env

docker compose up -d --force-recreate smm 2>&1 | tail -3
sleep 18

SECRET=$(grep '^INTERNAL_API_SECRET=' env/smm.env | cut -d= -f2)
echo '--- health ---'
curl -s -H "Authorization: Bearer $SECRET" http://127.0.0.1:3000/health/telegram
echo
echo '--- logs ---'
docker logs taina-smm-1 --tail 12 2>&1
