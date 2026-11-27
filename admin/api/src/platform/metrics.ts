import type { FastifyInstance } from "fastify";
import { clientMetricLabel } from "@rd/server-kit/client-header";
import { securityEventSamples } from "./security-events.js";

const buckets = [0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 0.8, 1, 2.5, 5, 10, Infinity];

// Emit Prometheus text directly so the admin API keeps its own dependency set.
export function registerMetrics(app: FastifyInstance) {
  const samples = new Map<string, { count: number; sum: number; buckets: number[] }>();
  app.addHook("onResponse", async (request, reply) => {
    const route = request.routeOptions.url ?? "unmatched";
    if (route === "/metrics") return;
    const statusClass = `${Math.floor(reply.statusCode / 100)}xx`;
    const client = clientMetricLabel(request.headers["x-client"]);
    const labels = `method=${JSON.stringify(request.method)},route=${JSON.stringify(route)},status_class="${statusClass}",client=${JSON.stringify(client)}`;
    let sample = samples.get(labels);
    if (!sample) {
      sample = { count: 0, sum: 0, buckets: buckets.map(() => 0) };
      samples.set(labels, sample);
    }
    const seconds = reply.elapsedTime / 1000;
    sample.count++;
    sample.sum += seconds;
    // Store sparse bucket counts and cumulate them on scrape.
    const bucket = buckets.findIndex((limit) => seconds <= limit);
    if (bucket >= 0) sample.buckets[bucket]!++;
  });
  app.get("/metrics", { schema: { hide: true } }, async (_request, reply) => {
    const requests = [
      "# HELP admin_http_requests_total Completed admin HTTP requests",
      "# TYPE admin_http_requests_total counter",
    ];
    const durations = [
      "# HELP admin_http_request_duration_seconds Admin HTTP response latency in seconds",
      "# TYPE admin_http_request_duration_seconds histogram",
    ];
    for (const [labels, sample] of samples) {
      requests.push(`admin_http_requests_total{${labels}} ${sample.count}`);
      let cumulative = 0;
      for (const [index, limit] of buckets.entries()) {
        cumulative += sample.buckets[index]!;
        durations.push(
          `admin_http_request_duration_seconds_bucket{${labels},le="${limit === Infinity ? "+Inf" : limit}"} ${cumulative}`,
        );
      }
      durations.push(
        `admin_http_request_duration_seconds_sum{${labels}} ${sample.sum}`,
        `admin_http_request_duration_seconds_count{${labels}} ${sample.count}`,
      );
    }
    return reply
      .type("text/plain; version=0.0.4; charset=utf-8")
      .send([...requests, ...durations, ...securityEventSamples(), ""].join("\n"));
  });
}
