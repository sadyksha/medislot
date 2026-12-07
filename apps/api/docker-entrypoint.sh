#!/bin/sh
set -e

DB_HOST="${DB_HOST:-mysql}"
DB_PORT="${DB_PORT:-3306}"
WAIT_ATTEMPTS="${DB_WAIT_ATTEMPTS:-60}"

echo "Waiting for MySQL at ${DB_HOST}:${DB_PORT}..."
i=0
while [ "$i" -lt "$WAIT_ATTEMPTS" ]; do
  if node -e "
    const net = require('net');
    const socket = net.connect({ host: process.env.DB_HOST || 'mysql', port: Number(process.env.DB_PORT || 3306) }, () => {
      socket.end();
      process.exit(0);
    });
    socket.on('error', () => process.exit(1));
    setTimeout(() => process.exit(1), 2000);
  "; then
    echo "MySQL is reachable."
    break
  fi

  i=$((i + 1))
  if [ "$i" -ge "$WAIT_ATTEMPTS" ]; then
    echo "MySQL did not become ready in time." >&2
    exit 1
  fi

  sleep 2
done

# Idempotent seeds. Defaults are set in docker-compose.staging.yml.
if [ "${RUN_SEED:-false}" = "true" ]; then
  echo "Running Super Admin seed..."
  node dist/database/seeds/seed.js
fi

if [ "${RUN_DEMO_SEED:-false}" = "true" ]; then
  echo "Running full demo seed..."
  node dist/database/seeds/demo.seed.js
fi

exec "$@"
