import { expect, it, vi } from "vitest";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { commissionPlanSchema, createTransactionSchema } from "../src/core/contract/schemas.js";
import {
  commissionFor,
  getCommissionPlan,
  seedAgentReports,
} from "../src/core/simulator/agent-reports.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { loadSimulatorConfig } from "../src/core/simulator/config.js";
import type { SimulatorStore } from "../src/core/simulator/store.js";

const agentId = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";

it("assigns stable simulated plan tiers by agent and applies inclusive slab boundaries", () => {
  const plan = commissionPlanSchema.parse(getCommissionPlan(agentId));
  const billPayments = plan.items.find(({ service }) => service === "bbps")!;
  expect(commissionFor(billPayments.slabs, 50_000)).toBe(125);
  expect(commissionFor(billPayments.slabs, 50_001)).toBe(150);
  expect(commissionFor(billPayments.slabs, 900_000)).toBe(1000);
  const moneyTransfer = plan.items.find(({ service }) => service === "bc")!;
  expect(commissionFor(moneyTransfer.slabs, 50_000)).toBe(0);
  expect(getCommissionPlan(other)).not.toEqual(plan);
});

it("seeds valid existing transaction scenarios with fixed per-agent references", async () => {
  vi.useFakeTimers({ now: new Date("2026-11-21T10:00:00Z") });
  try {
    const create = vi.fn<SimulatorStore["create"]>().mockResolvedValue({ unavailable: true });
    // No seeded rows yet; BBPS quotes are stored through the same fake.
    const sql = Object.assign(
      vi.fn(async () => []),
      { json: (value: unknown) => value },
    ) as unknown as SimulatorStore["sql"];
    await expect(seedAgentReports({ create, sql }, agentId)).rejects.toMatchObject({
      status: 503,
    });
    create.mockResolvedValue({} as Awaited<ReturnType<SimulatorStore["create"]>>);
    await seedAgentReports({ create, sql }, agentId);
    await seedAgentReports({ create, sql }, agentId);
    await seedAgentReports({ create, sql }, other);
    const parsed = create.mock.calls
      .slice(1)
      .map(([input]) => createTransactionSchema.parse(input));
    // Each seed run asks for a fresh BBPS quote; compare everything else.
    expect(
      parsed
        .filter(({ service }) => service === "bbps")
        .every(({ details }) => "quoteRef" in details && details.quoteRef),
    ).toBe(true);
    const inputs = parsed.map((input) =>
      input.service === "bbps"
        ? { ...input, details: { ...input.details, quoteRef: undefined } }
        : input,
    );
    expect(inputs.slice(0, 4)).toEqual(inputs.slice(4, 8));
    expect(inputs[0]?.clientRef).not.toBe(inputs[8]?.clientRef);
    expect(inputs.slice(0, 4).map(({ amount }) => amount % 100)).toEqual([14, 12, 0, 0]);
  } finally {
    vi.useRealTimers();
  }
});

it("serves the fixture plan and rejects bad refund ranges and seed requests", async () => {
  const app = await buildSimulator(
    loadSimulatorConfig({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      SIM_RESOLVE_INTERVAL_MS: "600000",
      SIM_DATABASE_URL: "postgres://test:test@127.0.0.1:5432/test",
    }),
  );
  try {
    const prefix = `/v1/agents/${agentId}`;
    const plan = await app.inject(`${prefix}/commission/plan`);
    expect(plan.statusCode).toBe(200);
    expect(plan.json()).toEqual(getCommissionPlan(agentId));
    expect((await app.inject(`${prefix}/refunds?from=2026-01-01&to=2026-02-01`)).statusCode).toBe(
      422,
    );
    expect(
      (
        await app.inject({
          method: "POST",
          url: simulatorControlPaths.agentReportsSeed,
          payload: { agentId: "invalid" },
        })
      ).statusCode,
    ).toBe(422);
  } finally {
    await app.close();
  }
});
