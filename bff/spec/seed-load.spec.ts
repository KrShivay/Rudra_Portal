import { expect, it } from "vitest";
import { settlementAccountRow } from "../scripts/seed-load.js";
import { settlementAccountsSchema } from "../src/core/contract/schemas.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { loadSimulatorConfig } from "../src/core/simulator/config.js";
import { createSimulatorStore, type SimulatorStore } from "../src/core/simulator/store.js";

it("serves a payout-ready load seed account through the settlement contract", async () => {
  const agentId = "110ad000-0000-4000-8000-000000000001";
  const accountId = "110ad002-0000-4000-8000-000000000001";
  const now = Date.parse("2026-11-21T06:00:00Z");
  const row = settlementAccountRow(
    { id: agentId, accountId, accountHash: "unused", number: "919999100001" },
    now,
  );
  const config = loadSimulatorConfig({
    NODE_ENV: "test",
    DEPLOY_ENV: "test",
    LOG_LEVEL: "silent",
    SIM_DATABASE_URL: "postgres://test:test@127.0.0.1:5432/test",
  });
  const store = {
    ...createSimulatorStore(config),
    sql: (async () => [
      { ...row, deleted_at: null, status: "active" },
    ]) as unknown as SimulatorStore["sql"],
    resolveDue: async () => 0,
  };
  const app = await buildSimulator(config, { store });
  try {
    const response = await app.inject(`/v1/settlement/accounts?agentId=${agentId}`);
    expect(response.statusCode, response.body).toBe(200);
    const { items } = settlementAccountsSchema.parse(response.json());
    expect(items).toMatchObject([{ id: accountId, accountMasked: "XXXXXX0001", status: "active" }]);
    expect(Date.parse(items[0]!.payoutAllowedAt!)).toBeLessThan(now);
  } finally {
    await app.close();
  }
});
