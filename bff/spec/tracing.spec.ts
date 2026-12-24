import { trace } from "@opentelemetry/api";
import { createRequire } from "node:module";
import { Socket } from "node:net";
import type * as Http from "node:http";
import { expect, it, vi } from "vitest";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { createLogger } from "../src/platform/logger.js";
import { annotateHttpSpan, startTracing, traceLogFields } from "../src/platform/tracing.js";
import { testConfig } from "./helpers.js";

it("keeps tracing off by default", () => {
  expect(startTracing("rd-bff", {})).toBeUndefined();
  expect(traceLogFields()).toEqual({});
});

it("starts with an endpoint and exports only safe correlated HTTP and Core spans", async () => {
  type Exporter = NonNullable<Parameters<typeof startTracing>[2]>;
  const exported: Parameters<Exporter["export"]>[0] = [];
  const sdk = startTracing(
    "rd-bff",
    { OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318", DEPLOY_ENV: "test" },
    {
      export(spans, callback) {
        exported.push(...spans);
        callback({ code: 0 });
      },
      async shutdown() {},
    },
  );

  try {
    const http = createRequire(import.meta.url)("node:http") as typeof Http;
    const socket = new Socket();
    const request = new http.IncomingMessage(socket);
    request.method = "GET";
    request.url = "/portal/transactions/v1/transactions/private-id?account=private-account";
    const incomingTraceId = "0123456789abcdef0123456789abcdef";
    const incomingSpanId = "0123456789abcdef";
    request.headers = {
      host: "localhost",
      authorization: "Bearer private-token",
      cookie: "sid=private-session",
      traceparent: `00-${incomingTraceId}-${incomingSpanId}-01`,
    };
    const response = new http.ServerResponse(request);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          agentId: "00000000-0000-4000-8000-000000000001",
          currency: "INR",
          balance: 100,
          held: 0,
          available: 100,
          asOf: "2026-01-01T00:00:00Z",
        }),
      ),
    );
    const client = createHttpCoreClient(testConfig(), { fetch: fetcher });
    const write = vi.fn<(line: string) => void>();
    const logger = createLogger({ ...testConfig(), LOG_LEVEL: "info" }, { write });
    let operation: Promise<unknown> | undefined;
    const server = http.createServer(() => {
      annotateHttpSpan("/portal/transactions/v1/transactions/:id");
      logger.info({ authorization: "private-token" }, "Request");
      trace.getActiveSpan()?.setAttribute("http.request.body", "private-body");
      trace.getActiveSpan()?.addEvent("private-session");
      operation = client.getWallet("00000000-0000-4000-8000-000000000001", {
        requestId: "private-id",
        traceparent: request.headers.traceparent as string,
      });
    });
    server.emit("request", request, response);
    await operation;
    response.statusCode = 201;
    response.emit("close");
    socket.destroy();

    expect(sdk).toBeDefined();
    expect(write).toHaveBeenCalledTimes(1);
    const log = JSON.parse(write.mock.calls[0]![0]) as Record<string, unknown>;
    expect(log).toMatchObject({ trace_id: incomingTraceId, authorization: "[REDACTED]" });
    expect(log.span_id).toMatch(/^[0-9a-f]{16}$/);
    await sdk!.shutdown();

    const serverSpan = exported.find((span) => span.name === "HTTP GET");
    expect(serverSpan?.attributes).toEqual({
      "http.request.method": "GET",
      "http.route": "/portal/transactions/v1/transactions/:id",
      "http.response.status_code": 201,
    });
    expect(serverSpan?.parentSpanContext?.spanId).toBe(incomingSpanId);
    expect(serverSpan?.spanContext().spanId).toBe(log.span_id);
    expect(serverSpan?.resource.attributes).toMatchObject({
      "service.name": "rd-bff",
      "service.version": expect.any(String),
      "deployment.environment.name": "test",
    });
    const coreSpan = exported.find((span) => span.name === "getWallet");
    expect(coreSpan?.attributes).toEqual({ "rd.core.service": "wallet" });
    expect(coreSpan?.parentSpanContext?.spanId).toBe(log.span_id);
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("traceparent")).toBe(
      `00-${incomingTraceId}-${coreSpan?.spanContext().spanId}-01`,
    );
    expect(JSON.stringify(exported)).not.toMatch(/private-|00000000-0000-4000-8000/);
  } finally {
    await sdk?.shutdown();
  }
});
