#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-18555}"
HOST="${HOST:-127.0.0.1}"
DB="${OPENDECK_DB:-/tmp/opendeck-smoke.db}"

rm -f "$DB" "$DB-shm" "$DB-wal"
PORT="$PORT" HOST="$HOST" OPENDECK_DB="$DB" node src/server.js >/tmp/opendeck-smoke.log 2>&1 &
PID=$!
cleanup() { kill "$PID" >/dev/null 2>&1 || true; wait "$PID" >/dev/null 2>&1 || true; }
trap cleanup EXIT

sleep 1
curl -fsS "http://$HOST:$PORT/healthz" >/dev/null
curl -fsS "http://$HOST:$PORT/api/status" >/dev/null
curl -fsS "http://$HOST:$PORT/api/boards" >/dev/null
curl -fsS "http://$HOST:$PORT/" | grep -q "OpenDeck"

echo "smoke ok"
