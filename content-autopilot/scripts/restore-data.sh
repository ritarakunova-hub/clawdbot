#!/bin/sh
# Восстановление /data из архива backup-data.sh. ОПАСНО: затирает том.
# Использовать только после остановки единственного экземпляра сервиса и
# предварительного бэкапа текущего тома. Требуется явное подтверждение.
set -eu

ARCHIVE="${1:-}"
if [ -z "$ARCHIVE" ] || [ ! -f "$ARCHIVE" ]; then
  echo "usage: scripts/restore-data.sh /path/to/smm-data-YYYYMMDD-HHMMSS.tar.gz" >&2
  exit 1
fi
VOLUME="${SMM_VOLUME:-content-autopilot_smm-data}"
BACKUP_DIR="${BACKUP_DIR:-$(dirname "$0")/../backups}"

echo "Архив: $ARCHIVE"
echo "Том:   $VOLUME"
echo "Текущий том будет заменён. Сначала убедитесь, что сервис остановлен,"
echo "а текущий /data сохранён (scripts/backup-data.sh)."
printf "Введите RESTORE для продолжения: "
read -r CONFIRM
[ "$CONFIRM" = "RESTORE" ] || { echo "Отменено."; exit 1; }

mkdir -p "$BACKUP_DIR"
SAFETY="$BACKUP_DIR/safety-before-restore-$(date +%Y%m%d-%H%M%S).tar.gz"
if docker volume inspect "$VOLUME" >/dev/null 2>&1; then
  echo "== safety-бэкап текущего тома: $SAFETY =="
  docker run --rm -v "$VOLUME":/data:ro -v "$BACKUP_DIR":/backup alpine tar czf "/backup/$(basename "$SAFETY")" -C /data .
fi

docker run --rm \
  -v "$VOLUME":/data \
  -v "$(cd "$(dirname "$ARCHIVE")" && pwd)":/restore:ro \
  alpine sh -c 'rm -rf /data/* /data/.[!.]* 2>/dev/null || true; tar xzf "/restore/$(basename "$1")" -C /data' sh "$(basename "$ARCHIVE")"

echo "== восстановлено. Запустите ровно один экземпляр и проверьте /health и /ready =="
echo "== затем проверьте pending.json, content-plan.json, autopost-log.jsonl и медиа =="
echo "== если план содержит publishing/needs_review — не публикуйте автоматически; см. TROUBLESHOOTING.md =="
