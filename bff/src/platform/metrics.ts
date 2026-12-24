import type { FastifyInstance, FastifyRequest } from "fastify";
import { clientMetricLabel } from "@rd/server-kit/client-header";
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from "prom-client";
import { paymentServiceCodeSchema } from "../core/contract/schemas.js";
import type { Database } from "./db.js";
import { createSecurityEventCounter } from "./security-events.js";

const transactionCreate = "/portal/transactions/v1/transactions";
const creditCreate = "/portal/credit/v1/requests";
const eventStream = "/portal/transactions/v1/transactions/events";

export function registerMetrics(app: FastifyInstance, database?: Pick<Database, "poolStats">) {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });
  const countSecurityEvent = createSecurityEventCounter(registry);
  const registers = [registry];
  const labels = ["method", "route", "status_class", "client"] as const;
  const requests = new Counter({
    name: "bff_http_requests_total",
    help: "Completed HTTP requests",
    labelNames: labels,
    registers,
  });
  const latency = new Histogram({
    name: "bff_http_request_duration_seconds",
    help: "HTTP response latency in seconds, excluding open event streams",
    labelNames: labels,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1, 2.5, 5, 10],
    registers,
  });
  const money = new Counter({
    name: "bff_money_creates_total",
    help: "Money create HTTP responses by service and outcome",
    labelNames: ["service", "outcome"] as const,
    registers,
  });
  const rateLimits = new Counter({
    name: "bff_rate_limit_rejections_total",
    help: "Rate-limit rejections by scope",
    labelNames: ["scope"] as const,
    registers,
  });
  const globalRejections = new WeakSet<FastifyRequest>();
  rateLimits.inc({ scope: "global" }, 0);
  const sse = new Gauge({
    name: "bff_sse_connections",
    help: "Open transaction event streams",
    registers,
  });

  registerPoolMetrics(registry, database);
  app.addHook("onResponse", async (request, reply) => {
    const route = request.routeOptions.url ?? "unmatched";
    if (route === "/metrics") return;
    const status = reply.statusCode;
    const values = {
      method: request.method,
      route,
      status_class: `${Math.floor(status / 100)}xx`,
      client: clientMetricLabel(request.headers["x-client"]),
    };
    requests.inc(values);
    if (route !== eventStream || status !== 200) latency.observe(values, reply.elapsedTime / 1000);

    const isMoneyCreate =
      request.method === "POST" && (route === transactionCreate || route === creditCreate);
    if (isMoneyCreate) {
      const service = paymentServiceCodeSchema.safeParse(
        (request.body as { service?: unknown } | null)?.service,
      );
      money.inc({
        service: route === creditCreate ? "credit" : service.success ? service.data : "unknown",
        outcome: status === 201 ? "created" : status === 200 ? "replayed" : values.status_class,
      });
    }
    if (status === 429 && !globalRejections.has(request)) {
      const scope = route === eventStream ? "sse" : isMoneyCreate ? "money" : route;
      rateLimits.inc({ scope });
    }
  });
  app.get(
    "/metrics",
    { schema: { hide: true }, config: { rateLimit: false } },
    async (_request, reply) => reply.type(registry.contentType).send(await registry.metrics()),
  );
  return {
    registry,
    sse,
    countSecurityEvent,
    globalRejection(request: FastifyRequest) {
      globalRejections.add(request);
      rateLimits.inc({ scope: "global" });
    },
  };
}

export function registerPoolMetrics(registry: Registry, database?: Pick<Database, "poolStats">) {
  if (!database) return;
  new Gauge({
    name: "bff_postgres_pool_connections",
    help: "Postgres.js pool connections by state (waiting estimates queued operations)",
    labelNames: ["state"] as const,
    registers: [registry],
    async collect() {
      const stats = await database.poolStats().catch(() => null);
      this.reset();
      if (stats)
        for (const state of ["total", "idle", "waiting"] as const)
          this.set({ state }, stats[state]);
    },
  });
}
