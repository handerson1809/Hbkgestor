#!/data/data/com.termux/files/usr/bin/bash
set -e

BASE="http://127.0.0.1:8080"

echo "== PING =="
curl -m 3 -s "$BASE/api/ping"; echo

echo
echo "== LOGIN ADMIN (token) =="
TOKEN=$(curl -m 3 -s -X POST "$BASE/api/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@hbk.com","senha":"123456"}' \
  | sed -n 's/.*"token":"\([^"]*\)".*/\1/p')

echo "TOKEN_LEN=$(echo -n "$TOKEN" | wc -c)"
echo "$TOKEN" | head -c 30; echo

echo
echo "== ME =="
curl -m 3 -s "$BASE/api/me" -H "Authorization: Bearer $TOKEN"; echo

echo
echo "== RESUMO =="
curl -m 3 -s "$BASE/api/relatorios/resumo" -H "Authorization: Bearer $TOKEN"; echo

echo
echo "== POR DIA =="
curl -m 3 -s "$BASE/api/relatorios/por-dia" -H "Authorization: Bearer $TOKEN"; echo

echo
echo "== CSV (primeiras linhas) =="
curl -m 3 -s "$BASE/api/clientes.csv" -H "Authorization: Bearer $TOKEN" | head -n 5
