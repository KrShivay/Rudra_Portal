import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/platform/config.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";

const config = loadConfig({
  ...parseEnv(await readFile(new URL("../.env.example", import.meta.url), "utf8")),
  ADMIN_BOOTSTRAP_TOKEN: "fictional-token-for-openapi-generation",
});
const database = createDatabase(config);
const redis = createRedis(config);
const app = await buildApp(config, { database, redis });
try {
  await app.ready();
  const directory = new URL("../../../contracts/admin-api/", import.meta.url);
  const destination = new URL("openapi.json", directory);
  const document =
    JSON.stringify(
      app.swagger(),
      (_key, value: unknown) =>
        value && typeof value === "object" && !Array.isArray(value)
          ? Object.fromEntries(
              Object.keys(value)
                .sort()
                .map((key) => [key, (value as Record<string, unknown>)[key]]),
            )
          : value,
      2,
    ) + "\n";
  if (process.argv.includes("--check")) {
    const temp = await mkdtemp(join(tmpdir(), "admin-openapi-"));
    try {
      const generated = join(temp, "openapi.json");
      await writeFile(generated, document);
      const [committed, regenerated] = await Promise.all([
        readFile(destination),
        readFile(generated),
      ]);
      if (!committed.equals(regenerated)) {
        console.error("Admin OpenAPI is stale. Run pnpm --filter @rd/admin-api openapi.");
        process.exitCode = 1;
      }
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  } else {
    await mkdir(directory, { recursive: true });
    await writeFile(destination, document);
  }
} finally {
  await app.close();
  redis.disconnect();
  await database.close();
}
