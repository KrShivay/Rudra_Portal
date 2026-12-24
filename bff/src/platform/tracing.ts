import {
  isSpanContextValid,
  SpanKind,
  SpanStatusCode,
  trace,
  type Attributes,
  type Span,
  type SpanContext,
} from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { IORedisInstrumentation } from "@opentelemetry/instrumentation-ioredis";
import { PgInstrumentation } from "@opentelemetry/instrumentation-pg";
import { defaultResource, resourceFromAttributes } from "@opentelemetry/resources";
import { NodeSDK, type NodeSDKConfiguration } from "@opentelemetry/sdk-node";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { ConfigurationError } from "./config.js";

type Exporter = NodeSDKConfiguration["traceExporter"];
type ReadableSpan = Parameters<Exporter["export"]>[0][number];
const require = createRequire(import.meta.url);
const tracer = trace.getTracer("rd");
const metadata = new WeakMap<object, { name?: string; attributes: Attributes }>();

function safeContext({ traceId, spanId, traceFlags, isRemote }: SpanContext): SpanContext {
  return { traceId, spanId, traceFlags, isRemote };
}

function sanitize(span: ReadableSpan): ReadableSpan {
  const details = metadata.get(span);
  const scope = span.instrumentationScope.name;
  const context = safeContext(span.spanContext());
  const name =
    details?.name ??
    (scope === "@opentelemetry/instrumentation-http"
      ? "HTTP"
      : scope === "@opentelemetry/instrumentation-pg"
        ? "postgresql.query"
        : scope === "@opentelemetry/instrumentation-ioredis"
          ? "redis.command"
          : "operation");
  return {
    name,
    kind: span.kind,
    spanContext: () => context,
    parentSpanContext: span.parentSpanContext && safeContext(span.parentSpanContext),
    startTime: span.startTime,
    endTime: span.endTime,
    duration: span.duration,
    status: { code: span.status.code },
    attributes: details?.attributes ?? {},
    links: [],
    events: [],
    ended: span.ended,
    resource: span.resource,
    instrumentationScope: { name: scope, version: span.instrumentationScope.version },
    droppedAttributesCount: span.droppedAttributesCount,
    droppedEventsCount: span.droppedEventsCount,
    droppedLinksCount: span.droppedLinksCount,
  };
}

export function startTracing(
  service: "rd-bff" | "rd-worker",
  env: NodeJS.ProcessEnv = process.env,
  exporter?: Exporter,
) {
  if (!env.OTEL_EXPORTER_OTLP_ENDPOINT) return;
  const url = URL.parse(env.OTEL_EXPORTER_OTLP_ENDPOINT);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new ConfigurationError(["OTEL_EXPORTER_OTLP_ENDPOINT"]);
  url.pathname = url.pathname.replace(/\/$/, "") + "/v1/traces";

  const resource = defaultResource().merge(
    resourceFromAttributes({
      "service.name": service,
      "service.version": (require("../../package.json") as { version: string }).version,
      "deployment.environment.name": ["test", "production"].includes(env.DEPLOY_ENV ?? "")
        ? env.DEPLOY_ENV
        : "local",
    }),
  );
  const sink = exporter ?? new OTLPTraceExporter({ url: url.href });
  const sdk = new NodeSDK({
    resource,
    autoDetectResources: false,
    metricReaders: [],
    logRecordProcessors: [],
    spanLimits: { attributeCountLimit: 0, eventCountLimit: 0, linkCountLimit: 0 },
    traceExporter: {
      export: (spans, callback) => sink.export(spans.map(sanitize), callback),
      shutdown: () => sink.shutdown(),
    },
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: ({ url }) =>
          [
            "/healthz",
            "/readyz",
            "/metrics",
            "/portal/transactions/v1/transactions/events",
          ].includes(url?.split("?", 1)[0] ?? ""),
        requireParentforOutgoingSpans: true,
        requestHook(span, request) {
          const method = request.method ?? "";
          if (/^(GET|HEAD|POST|PUT|DELETE|PATCH|OPTIONS)$/.test(method))
            metadata.set(span, {
              name: `HTTP ${method}`,
              attributes: { "http.request.method": method },
            });
        },
        applyCustomAttributesOnSpan(span, _request, response) {
          const details = metadata.get(span);
          if (details && response.statusCode !== undefined)
            details.attributes["http.response.status_code"] = response.statusCode;
        },
      }),
      new PgInstrumentation({ enhancedDatabaseReporting: false }),
      new IORedisInstrumentation({ dbStatementSerializer: () => "" }),
    ],
  });
  sdk.start();
  // Fastify and ioredis use CommonJS. Load the patched modules before ESM consumers import them.
  require("node:http");
  require("node:https");
  require("ioredis");
  syncBuiltinESMExports();
  return sdk;
}

export function annotateHttpSpan(route: string | undefined) {
  const span = trace.getActiveSpan();
  const details = span && metadata.get(span);
  if (details) details.attributes["http.route"] = route ?? "unmatched";
}

export function traceLogFields() {
  const active = trace.getActiveSpan()?.spanContext();
  if (!active || !isSpanContextValid(active)) return {};
  return { trace_id: active.traceId, span_id: active.spanId };
}

export function activeTraceparent() {
  const active = trace.getActiveSpan()?.spanContext();
  if (!active || !isSpanContextValid(active)) return;
  return `00-${active.traceId}-${active.spanId}-${active.traceFlags.toString(16).padStart(2, "0")}`;
}

export function traceOperation<T>(
  name: string,
  kind: SpanKind,
  run: (span: Span) => Promise<T>,
  attributes: Attributes = {},
) {
  return tracer.startActiveSpan(name, { kind }, async (span) => {
    if (span.isRecording()) metadata.set(span, { name, attributes });
    try {
      return await run(span);
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}
