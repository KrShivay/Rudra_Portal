import { buildApp } from "./app.js";
import { loadConfig } from "./platform/config.js";
import { createDatabase } from "./platform/db.js";
import { createRedis } from "./platform/redis.js";
import { installShutdown } from "@rd/server-kit/shutdown";
import { startupDiagnostic } from "./platform/logger.js";

async function main() {
  const config = loadConfig();
  const database = createDatabase(config);
  const redis = createRedis(config);
  const closeDependencies = async () => {
    redis.disconnect();
    await database.close();
  };
  try {
    await redis.connect();
    await database.ping();
    const app = await buildApp(config, { database, redis });
    app.addHook("onClose", closeDependencies);
    installShutdown(() => app.close(), 10_000);
    try {
      await app.listen({ host: config.ADMIN_HOST, port: config.ADMIN_PORT });
    } catch (error) {
      await app.close().catch(() => {});
      throw error;
    }
  } catch (error) {
    await closeDependencies().catch(() => {});
    throw error;
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`Admin API startup failed: ${startupDiagnostic(error)}\n`);
  process.exitCode = 1;
});
