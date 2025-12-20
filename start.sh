#!/data/data/com.termux/files/usr/bin/bash
set -e

cd "$(dirname "$0")" || exit 1

echo "== HBK Gestor :: START =="

echo ">> Parando servidor antigo..."
if [ -f server.pid ]; then
  OLD_PID="$(cat server.pid 2>/dev/null || true)"
  if [ -n "$OLD_PID" ]; then
    kill "$OLD_PID" 2>/dev/null || true
  fi
  rm -f server.pid
fi
pkill -f "node server.js" 2>/dev/null || true
sleep 1

echo ">> Limpando log..."
rm -f server.log

echo ">> Subindo (nohup)..."
nohup node server.js > server.log 2>&1 &
PID=$!
echo "$PID" > server.pid
disown 2>/dev/null || true

sleep 2

ps -p "$PID" >/dev/null 2>&1 && echo "✅ Node ativo (PID $PID)" || { echo "❌ Node não subiu"; tail -n 120 server.log || true; exit 1; }

echo ">> PING:"
curl -m 2 -s http://127.0.0.1:8080/api/ping; echo

echo ">> LOG:"
tail -n 30 server.log || true

echo "URLs:"
echo "  http://127.0.0.1:8080/login.html"
echo "  http://127.0.0.1:8080/dashboard.html"
echo "  http://127.0.0.1:8080/admin.html"
