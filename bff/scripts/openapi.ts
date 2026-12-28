import { readFile, mkdir, writeFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/platform/config.js";
import { createRedis } from "../src/platform/redis.js";

// Contract generation uses fake config and never connects to infrastructure.
const config = loadConfig(
  parseEnv(await readFile(new URL("../.env.example", import.meta.url), "utf8")),
);
const redis = createRedis(config);
const app = await buildApp(config, { database: { ping: async () => {} }, redis });
try {
  await app.ready();
  const directory = new URL("../../contracts/bff-api/", import.meta.url);
  const file = new URL("openapi.json", directory);
  const content = `${JSON.stringify(app.swagger(), null, 2)}\n`;
  if (process.argv.includes("--check")) {
    if ((await readFile(file, "utf8")) !== content) {
      console.error("contracts/bff-api/openapi.json is stale. Run: pnpm --filter @rd/bff openapi");
      process.exitCode = 1;
    }
  } else {
    await mkdir(directory, { recursive: true });
    await writeFile(file, content);
  }
} finally {
  await app.close();
  redis.disconnect();
}
