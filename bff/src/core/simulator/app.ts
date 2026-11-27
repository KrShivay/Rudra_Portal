import { randomUUID } from "node:crypto";
import Fastify, { LogController, type FastifyBaseLogger, type FastifyRequest } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { mapError, ApplicationError } from "../../platform/errors.js";
import { createLogger } from "../../platform/logger.js";
import type { SimulatorConfig } from "./config.js";
import { createSimulatorStore, type SimulatorStore } from "./store.js";
import { registerSimulatorRoutes } from "./routes.js";

export async function buildSimulator(config: SimulatorConfig, deps?: { store?: SimulatorStore }) {
  const logger = createLogger(config);
  const app = Fastify({
    loggerInstance: logger as FastifyBaseLogger,
    logController: new LogController({ disableRequestLogging: true }),
    genReqId: (req) =>
      typeof req.headers["x-request-id"] === "string" && req.headers["x-request-id"]
        ? req.headers["x-request-id"]
        : randomUUID(),
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  const store = deps?.store ?? createSimulatorStore(config);
  const timers = new Set<() => void>();
  const delay = (ms: number, request: FastifyRequest) =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        timers.delete(done);
        request.raw.socket.off("close", done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      timers.add(done);
      request.raw.socket.on("close", done);
    });
  app.addHook("onRequest", async (request, reply) => {
    reply.header("X-Request-ID", request.id);
    if (config.DEPLOY_ENV === "production" && request.url.startsWith("/_sim/"))
      throw new ApplicationError(404, "NOT_FOUND", "Not found");
  });
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    return reply.code(problem.status).type("application/problem+json").send(problem);
  });
  app.setNotFoundHandler((request, reply) => {
    const problem = mapError(new ApplicationError(404, "NOT_FOUND", "Not found"), request.id);
    return reply.code(404).type("application/problem+json").send(problem);
  });
  registerSimulatorRoutes(app, store, config, delay);
  let running: Promise<unknown> | undefined;
  const interval = setInterval(() => {
    if (!running) {
      running = store
        .resolveDue(new Date())
        .catch(() => {
          app.log.error("Simulator resolver failed");
        })
        .finally(() => {
          running = undefined;
        });
    }
  }, config.SIM_RESOLVE_INTERVAL_MS);
  interval.unref();
  app.addHook("preClose", async () => {
    clearInterval(interval);
    for (const done of timers) done();
    await running;
  });
  app.addHook("onClose", async () => {
    try {
      await store.close();
    } finally {
      await logger.closeLogFile();
    }
  });
  return app;
}
export async function startSimulator(
  config: SimulatorConfig,
  options?: { port?: number },
): Promise<{ url: string; close(): Promise<void> }> {
  const app = await buildSimulator(config);
  try {
    const url = await app.listen({ host: config.SIM_HOST, port: options?.port ?? config.SIM_PORT });
    return { url, close: () => app.close() };
  } catch (error) {
    await app.close();
    throw error;
  }
}
