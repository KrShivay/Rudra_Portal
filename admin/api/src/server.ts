import { loadConfig } from "./platform/config.js";
import { installShutdown } from "@rd/server-kit/shutdown";
import { startupDiagnostic } from "./platform/logger.js";
import { initSentry } from "@rd/server-kit/sentry";
import { packageVersion } from "./platform/package-version.js";

let sentry: Awaited<ReturnType<typeof initSentry>>;
async function main() {
  const config = loadConfig();
  sentry = await initSentry({
    service: "rd-admin-api",
    version: packageVersion,
    dsn: config.SENTRY_DSN,
    environment: config.SENTRY_ENVIRONMENT ?? config.DEPLOY_ENV,
    tracesSampleRate: config.SENTRY_TRACES_SAMPLE_RATE,
    fastify: true,
  });
  const [{ buildApp }, { createDatabase }, { createRedis }] = await Promise.all([
    import("./app.js"),
    import("./platform/db.js"),
    import("./platform/redis.js"),
  ]);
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
    installShutdown(async () => {
      try {
        await app.close();
      } finally {
        await sentry?.close();
      }
    }, 10_000);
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

void main().catch(async (error: unknown) => {
  await sentry?.close().catch(() => {});
  process.stderr.write(`Admin API startup failed: ${startupDiagnostic(error)}\n`);
  process.exitCode = 1;
});
