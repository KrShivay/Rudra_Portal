import Fastify from "fastify";
import swagger from "@fastify/swagger";
import { describe, expect, it } from "vitest";
import { createCoreMetrics } from "../src/core/metrics.js";
import { registerMetrics } from "../src/platform/metrics.js";
import { createRedisMetrics } from "../src/platform/redis-metrics.js";

describe("BFF metrics", () => {
  it("uses route templates and status classes and hides metrics from OpenAPI", async () => {
    const app = Fastify();
    try {
      await app.register(swagger, { openapi: { info: { title: "BFF", version: "1.0" } } });
      const { registry, sse } = registerMetrics(app, {
        poolStats: async () => ({ total: 5, idle: 1, waiting: 2 }),
      });
      createCoreMetrics(registry).inFlight?.("bc", 1);
      createRedisMetrics(registry);
      sse.inc();

      app.get("/portal/transactions/v1/transactions/:id", async () => ({ ok: true }));
      app.post("/portal/transactions/v1/transactions", async (_request, reply) =>
        reply.code(201).send({}),
      );
      app.post("/portal/credit/v1/requests", async (_request, reply) => reply.code(429).send({}));
      await app.inject("/portal/transactions/v1/transactions/private-id?account=private-data");
      await app.inject({
        url: "/portal/transactions/v1/transactions/private-id",
        headers: { "x-client": "portal-web/dmt@2026.11.26-1" },
      });
      await app.inject("/unmatched/private-data");
      await app.inject({
        method: "POST",
        url: "/portal/transactions/v1/transactions",
        payload: { service: "bc" },
      });
      await app.inject({
        method: "POST",
        url: "/portal/transactions/v1/transactions",
        payload: { service: "private-data" },
      });
      await app.inject({ method: "POST", url: "/portal/credit/v1/requests" });

      const response = await app.inject("/metrics");
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("text/plain; version=0.0.4");
      expect(response.body).toContain(
        'bff_http_requests_total{method="GET",route="/portal/transactions/v1/transactions/:id",status_class="2xx",client="unknown"} 1',
      );
      expect(response.body).toContain(
        'bff_http_requests_total{method="GET",route="/portal/transactions/v1/transactions/:id",status_class="2xx",client="portal-web/dmt"} 1',
      );
      expect(response.body).toContain('route="unmatched",status_class="4xx",client="unknown"} 1');
      expect(response.body).not.toContain("2026.11.26-1");
      expect(response.body).toContain("# TYPE bff_http_request_duration_seconds histogram");
      expect(response.body).toContain('bff_money_creates_total{service="bc",outcome="created"} 1');
      expect(response.body).toContain(
        'bff_money_creates_total{service="unknown",outcome="created"} 1',
      );
      expect(response.body).toContain('bff_money_creates_total{service="credit",outcome="4xx"} 1');
      expect(response.body).toContain('bff_rate_limit_rejections_total{scope="money"} 1');
      expect(response.body).toContain("bff_sse_connections 1");
      expect(response.body).toContain('bff_core_bulkhead_in_flight{key="bc"} 1');
      expect(response.body).toContain('bff_core_breaker_open{key="bc"} 0');
      expect(response.body).toContain('bff_postgres_pool_connections{state="waiting"} 2');
      expect(response.body).toContain("bff_idempotency_lock_contention_total 0");
      for (const name of [
        "process_resident_memory_bytes",
        "nodejs_heap_size_used_bytes",
        "nodejs_eventloop_lag_seconds",
      ]) {
        expect(response.body.match(new RegExp(`^# TYPE ${name} `, "gm"))).toHaveLength(1);
      }
      expect(response.body).not.toMatch(/private-|route="\/metrics"/);
      expect(app.swagger().paths).not.toHaveProperty("/metrics");
    } finally {
      await app.close();
    }
  });
});
