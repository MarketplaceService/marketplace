#!/bin/sh
set -e

echo "[entrypoint] Waiting for PostgreSQL at ${DB_HOST:-postgres}:${DB_PORT:-5432}..."
node -e '
const { Client } = require("pg");
const maxAttempts = 30;
(async () => {
  for (let i = 1; i <= maxAttempts; i++) {
    const client = new Client({
      host: process.env.DB_HOST || "postgres",
      port: Number(process.env.DB_PORT || 5432),
      user: process.env.DB_USERNAME || "postgres",
      password: process.env.DB_PASSWORD || "postgres",
      database: process.env.DB_NAME || "marketplace",
      connectionTimeoutMillis: 2000,
    });
    try {
      await client.connect();
      await client.query("SELECT 1");
      await client.end();
      console.log("[entrypoint] PostgreSQL is ready.");
      process.exit(0);
    } catch (err) {
      await client.end().catch(() => {});
      console.log(`[entrypoint] Attempt ${i}/${maxAttempts} failed (${err.message}). Retrying in 2s...`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  console.error("[entrypoint] PostgreSQL did not become ready in time.");
  process.exit(1);
})();
'

echo "[entrypoint] Running TypeORM migrations (dist/config/database/data-source.js)..."
node ./node_modules/typeorm/cli.js migration:run -d dist/config/database/data-source.js

echo "[entrypoint] Running idempotent category seed..."
if [ "$SEED_SAMPLES" = "true" ]; then
  node dist/seeds/seed-categories.js --with-samples
else
  node dist/seeds/seed-categories.js
fi

echo "[entrypoint] Starting NestJS application..."
exec node dist/main
