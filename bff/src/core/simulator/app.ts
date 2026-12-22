import { captureGeoSchema } from "../contract/capture-context.js";
import { coreHeaders } from "../contract/schemas.js";
import { runWithRequestGeo } from "../../platform/request-geo.js";
import { randomUUID } from "node:crypto";
import Fastify, { LogController, type FastifyBaseLogger, type FastifyRequest } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { mapError, ApplicationError } from "../../platform/errors.js";
import { createLogger } from "../../platform/logger.js";
import { reportSentryError } from "@rd/server-kit/sentry";
import type { SimulatorConfig } from "./config.js";
import { createSimulatorStore, type SimulatorStore } from "./store.js";
import { registerSimulatorRoutes } from "./routes.js";

// Error messages and driver metadata can contain submitted values. Keep the original frames.
function errorFrames(error: unknown): string[] | undefined {
  if (!(error instanceof Error) || !error.stack) return undefined;
  const heading = Error.prototype.toString.call(error);
  if (!error.stack.startsWith(heading + "\n")) return undefined;
  return error.stack
    .slice(heading.length + 1)
    .split("\n")
    .filter((line) => /^ {4}at /.test(line));
}

export async function buildSimulator(config: SimulatorConfig, deps?: { store?: SimulatorStore }) {
  const logger = createLogger(config);
  const app = Fastify({
    loggerInstance: logger as FastifyBaseLogger,
    logController: new LogController({ disableRequestLogging: true }),
    requestIdHeader: false,
    genReqId: (request) => {
      const id = request.headers["x-request-id"];
      return typeof id === "string" && /^[A-Za-z0-9-]{1,64}$/.test(id) ? id : randomUUID();
    },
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
      throw new ApplicationError(404, "NOT_FOUND", "Not found", { reason: "SIM_CONTROL_DISABLED" });
  });
  app.addHook("onRequest", (request, _reply, done) => {
    const raw = request.headers[coreHeaders.agentGeo];
    if (
      raw === undefined ||
      ["GET", "HEAD", "OPTIONS"].includes(request.method) ||
      !request.routeOptions.url?.startsWith("/v1/")
    )
      return done();
    let value: unknown;
    if (typeof raw === "string" && raw.length <= 512) {
      try {
        value = JSON.parse(raw);
      } catch {
        // Treat JSON syntax and schema failures alike without echoing submitted data.
      }
    }
    const parsed = captureGeoSchema.safeParse(value);
    if (!parsed.success)
      return done(
        new ApplicationError(422, "VALIDATION_ERROR", "Invalid agent location metadata.", {
          reason: "SIM_AGENT_GEO_INVALID",
        }),
      );
    runWithRequestGeo(parsed.data, new Date(), done);
  });
  app.setErrorHandler((error, request, reply) => {
    if (!reply.hasHeader("X-Request-ID")) reply.header("X-Request-ID", request.id);
    const problem = mapError(error, request.id);
    const fields = {
      code: problem.code,
      reason: (error instanceof ApplicationError ? error.reason : problem.reason) ?? null,
      requestId: request.id,
      status: problem.status,
    };
    if (problem.status >= 500) {
      request.log.error(
        {
          ...fields,
          errorType: error instanceof Error ? error.constructor.name : typeof error,
          stack: errorFrames(error),
          causeStack: errorFrames(error instanceof Error ? error.cause : undefined),
        },
        "Simulator request failed",
      );
      reportSentryError(error, {
        requestId: request.id,
        code: problem.code,
        reason: (error instanceof ApplicationError ? error.reason : problem.reason) ?? undefined,
        route: request.routeOptions.url ?? "unmatched",
      });
    } else request.log.warn(fields, "Simulator request failed");
    return reply.code(problem.status).type("application/problem+json").send(problem);
  });
  app.setNotFoundHandler(() => {
    throw new ApplicationError(404, "NOT_FOUND", "Not found", { reason: "SIM_ROUTE_NOT_FOUND" });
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
