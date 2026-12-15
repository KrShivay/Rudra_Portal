import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { createOnboardingConfigStore } from "../src/modules/onboarding/config-store.js";
import * as schema from "../src/platform/db-schema.js";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const pool = postgres(process.env.DATABASE_URL, { max: 1 });
try {
  const db = drizzle(pool, { schema });
  const store = createOnboardingConfigStore({
    db,
    deployEnv: process.env.DEPLOY_ENV ?? "development",
  });
  const versionArg = process.argv[2];
  const snapshot = versionArg
    ? await store.getByVersion(Number(versionArg))
    : await store.getPublished();
  console.log(
    JSON.stringify(
      {
        version: snapshot.version,
        status: snapshot.status,
        checksum: snapshot.checksum,
        createdBy: snapshot.createdBy,
        publishedAt: snapshot.publishedAt,
        config: snapshot.config,
      },
      null,
      2,
    ),
  );
} finally {
  await pool.end();
}
