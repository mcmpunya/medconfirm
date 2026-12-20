#!/usr/bin/env bash
# Restarts the full MedConfirm stack (PostgreSQL on 5433 + Next.js on 3000).
# Safe to re-run: starts only what is not already running.
set -u
cd "$(dirname "$0")/.."   # project root (medconfirm/)

# 1. Embedded PostgreSQL
if ! (ss -tln 2>/dev/null | grep -q ':5433'); then
  setsid nohup node scripts/db-start.mjs > .pg.log 2>&1 < /dev/null &
  sleep 8
fi

# 2. Next.js dev server on 0.0.0.0:3000
if ! (ss -tln 2>/dev/null | grep -q ':3000'); then
  setsid nohup npx next dev -H 0.0.0.0 -p 3000 > dev.log 2>&1 < /dev/null &
  sleep 10
fi

echo "--- postgres ---"; ss -tln | grep 5433 || echo "postgres NOT running"
echo "--- next ---";    ss -tln | grep 3000 || echo "next NOT running"
