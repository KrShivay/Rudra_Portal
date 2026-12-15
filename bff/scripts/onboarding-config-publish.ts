import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/postgres-js";
import { Redis } from "ioredis";
import postgres from "postgres";
import { createOnboardingConfigStore } from "../src/modules/onboarding/config-store.js";
import * as schema from "../src/platform/db-schema.js";

const filePath = process.argv[2];
if (!filePath) {
  console.error("Usage: pnpm --filter @rd/bff onboarding-config:publish <file.json>");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const raw = JSON.parse(await readFile(filePath, "utf8")) as unknown;
const pool = postgres(process.env.DATABASE_URL, { max: 1 });
const redis = process.env.REDIS_URL
  ? new Redis(process.env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 })
  : undefined;

try {
  if (redis) {
    await redis.connect().catch(() => {});
  }
  const db = drizzle(pool, { schema });
  const store = createOnboardingConfigStore({
    db,
    redis,
    deployEnv: process.env.DEPLOY_ENV ?? "development",
  });
  const createdBy = process.env.USER ? `cli:${process.env.USER}` : "cli:unknown";
  const published = await store.publish(raw, createdBy);
  console.log(
    JSON.stringify(
      {
        version: published.version,
        status: published.status,
        checksum: published.checksum,
        publishedAt: published.publishedAt,
      },
      null,
      2,
    ),
  );
} finally {
  if (redis) await redis.quit().catch(() => redis.disconnect());
  await pool.end();
}
