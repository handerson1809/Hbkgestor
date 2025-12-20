#!/data/data/com.termux/files/usr/bin/bash
set -e

cd "$(dirname "$0")" || exit 1

DB="hbkgestor.sqlite"
DIR="backups"
KEEP=10

echo "== HBK Gestor :: BACKUP =="

if [ ! -f "$DB" ]; then
  echo "❌ Banco $DB não encontrado"
  exit 1
fi

mkdir -p "$DIR"

TS="$(date +%Y%m%d-%H%M%S)"
DEST="$DIR/hbkgestor-$TS.sqlite"

echo ">> Criando backup: $DEST"
cp "$DB" "$DEST"

echo ">> Backups existentes:"
ls -1 "$DIR"/*.sqlite 2>/dev/null || true

echo
echo ">> Limpando backups antigos (manter $KEEP)..."
COUNT=$(ls -1 "$DIR"/*.sqlite 2>/dev/null | wc -l)

if [ "$COUNT" -gt "$KEEP" ]; then
  REMOVE=$((COUNT - KEEP))
  ls -1 "$DIR"/*.sqlite | sort | head -n "$REMOVE" | xargs rm -f
fi

echo
echo "✅ Backup concluído"
ls -lh "$DEST"
