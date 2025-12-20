#!/data/data/com.termux/files/usr/bin/bash
set -e

cd "$(dirname "$0")" || exit 1

echo "== HBK Gestor :: LAUNCH =="

./start.sh
echo
./teste.sh

echo
echo "✅ LAUNCH OK"
