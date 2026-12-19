#!/bin/sh
# Бэкап /data сервиса content-autopilot: pending, план, лог, медиа.
# Запускать на хосте рядом с docker-compose.yml. Секреты в бэкап не входят.
# Восстановление: scripts/restore-data.sh <архив.tar.gz>
set -eu

DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
VOLUME="${SMM_VOLUME:-content-autopilot_smm-data}"

mkdir -p "$BACKUP_DIR"
echo "== бэкап тома $VOLUME =="
docker run --rm \
  -v "$VOLUME":/data:ro \
  -v "$BACKUP_DIR":/backup \
  alpine tar czf "/backup/smm-data-$STAMP.tar.gz" -C /data .

echo "== ротация старше $RETENTION_DAYS дней =="
find "$BACKUP_DIR" -name 'smm-data-*.tar.gz' -mtime +"$RETENTION_DAYS" -delete

echo "== готово: $BACKUP_DIR/smm-data-$STAMP.tar.gz =="
ls -lh "$BACKUP_DIR" | tail -5
echo "Перед восстановлением остановите ровно один сервис, сохраните текущий том и проверьте архив."
