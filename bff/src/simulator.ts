import { loadSimulatorConfig } from "./core/simulator/config.js";
import { initSentry } from "@rd/server-kit/sentry";
import { packageVersion } from "./platform/package-version.js";
import { installShutdown } from "@rd/server-kit/shutdown";

let sentry: Awaited<ReturnType<typeof initSentry>>;
async function main() {
  const config = loadSimulatorConfig(process.env);
  sentry = await initSentry({
    service: "rd-core-sim",
    version: packageVersion,
    dsn: config.SENTRY_DSN,
    environment: config.SENTRY_ENVIRONMENT ?? config.DEPLOY_ENV,
    tracesSampleRate: config.SENTRY_TRACES_SAMPLE_RATE,
    fastify: true,
  });
  const { startSimulator } = await import("./core/simulator/app.js");
  const server = await startSimulator(config);
  installShutdown(async () => {
    try {
      await server.close();
    } finally {
      await sentry?.close();
    }
  }, config.SHUTDOWN_TIMEOUT_MS);
}
void main().catch(async () => {
  await sentry?.close().catch(() => {});
  process.stderr.write("Simulator startup failed\n");
  process.exitCode = 1;
});
