import { createHash } from "node:crypto";
import { amountTriggers, type Scenario, type ScenarioRule } from "../contract/simulator-control.js";
import { aepsIdempotencyDetails, type CreateTransaction } from "../contract/schemas.js";

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, canonical(item)]),
    );
  }
  return value;
}

export function requestHash(
  input:
    | CreateTransaction
    | {
        service: "devices";
        clientRef: string;
        agentId: string;
        amount: number;
        details: unknown;
      },
): string {
  const { clientRef, agentId, service, amount, details } = input;
  const rest = {
    clientRef,
    agentId,
    service,
    amount,
    details: service === "aeps" ? aepsIdempotencyDetails(details) : details,
  };
  return createHash("sha256")
    .update(JSON.stringify(canonical(rest)))
    .digest("hex");
}

export function selectScenario(
  rules: ScenarioRule[],
  agentId: string,
  service: string,
  amount: number,
): ScenarioRule {
  const matched = rules.find(
    (rule) =>
      (!rule.agentId || rule.agentId === agentId) && (!rule.service || rule.service === service),
  );
  if (matched) return matched;
  const scenario: Scenario = amountTriggers[amount % 100] ?? "success";
  return {
    scenario,
    pendingMs: 3000,
    latencyMs: scenario === "timeout" ? 15000 : scenario === "slow" ? 3000 : 0,
  };
}

export function encodeCursor(at: string, id: string): string {
  return Buffer.from(JSON.stringify([at, id])).toString("base64url");
}

export function decodeCursor(cursor: string): [string, string] {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      !Array.isArray(value) ||
      value.length !== 2 ||
      typeof value[0] !== "string" ||
      Number.isNaN(Date.parse(value[0])) ||
      typeof value[1] !== "string" ||
      !/^\d+$/.test(value[1])
    )
      throw new Error();
    return [value[0], value[1]];
  } catch {
    throw new Error("Invalid cursor");
  }
}

export function pidQualityAccepted(pidData: string) {
  const score = /qScore["']?\s*[=:]\s*["']?(\d{1,3})/.exec(pidData)?.[1];
  return Number(score) >= 40;
}
