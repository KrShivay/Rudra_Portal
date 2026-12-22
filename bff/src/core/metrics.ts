import { Counter, Gauge, Histogram, type Registry } from "prom-client";
import type { CoreOperationId } from "./contract/paths.js";
import { serviceCodes, type ServiceCode } from "./contract/schemas.js";

export type CoreKey =
  | "wallet"
  | "transactions"
  | "kyc"
  | "registration"
  | "subagents"
  | "upi"
  | "pg"
  | "insurance"
  | "network"
  | "cms"
  | ServiceCode;
export type CoreOutcome =
  | "success"
  | "problem"
  | "upstream_503"
  | "connect_failed"
  | "timeout"
  | "network"
  | "invalid_response"
  | "caller_abort";
export interface CoreMetrics {
  observe(operation: CoreOperationId, key: CoreKey, outcome: CoreOutcome, seconds: number): void;
  reject(key: CoreKey, reason: "circuit_open" | "bulkhead_full"): void;
  breaker(key: CoreKey, open: boolean): void;
  inFlight?(key: CoreKey, change: number): void;
}

export function createCoreMetrics(registry: Registry): CoreMetrics {
  const duration = new Histogram({
    name: "bff_core_request_duration_seconds",
    help: "Core request duration",
    labelNames: ["operation", "key", "outcome"] as const,
    registers: [registry],
  });
  const rejections = new Counter({
    name: "bff_core_rejections_total",
    help: "Core request rejections",
    labelNames: ["key", "reason"] as const,
    registers: [registry],
  });
  const open = new Gauge({
    name: "bff_core_breaker_open",
    help: "Core circuit breaker state",
    labelNames: ["key"] as const,
    registers: [registry],
  });
  const inFlight = new Gauge({
    name: "bff_core_bulkhead_in_flight",
    help: "In-flight calls holding a Core bulkhead slot",
    labelNames: ["key"] as const,
    registers: [registry],
  });
  for (const key of [
    "wallet",
    "transactions",
    "kyc",
    "registration",
    "subagents",
    "upi",
    "pg",
    "insurance",
    "network",
    "cms",
    ...serviceCodes,
  ]) {
    open.set({ key }, 0);
    inFlight.set({ key }, 0);
  }
  return {
    inFlight: (key, change) => inFlight.inc({ key }, change),
    observe: (operation, key, outcome, seconds) =>
      duration.observe({ operation, key, outcome }, seconds),
    reject: (key, reason) => rejections.inc({ key, reason }),
    breaker: (key, isOpen) => open.set({ key }, Number(isOpen)),
  };
}
