import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore, type SimulatorStore } from "../src/core/simulator/store.js";

const docker = await getContainerRuntimeClient().then(
  () => true,
  () => false,
);

describe.skipIf(!docker)("Simulator fixtures reset", () => {
  let container: StartedPostgreSqlContainer;
  let store: SimulatorStore;
  let app: Awaited<ReturnType<typeof buildSimulator>>;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    const config = simulatorConfigSchema.parse({
      NODE_ENV: "test",
      SIM_DATABASE_URL: url,
      LOG_LEVEL: "silent",
    });
    store = createSimulatorStore(config);
    app = await buildSimulator(config, { store });
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });

  it("clears only the given agents' rows and keeps global rules and other agents", async () => {
    const [target, other] = [randomUUID(), randomUUID()];
    for (const agentId of [target, other]) {
      expect(
        (await post("/_sim/scenarios", { agentId, service: "recharge", scenario: "failure" }))
          .statusCode,
      ).toBe(201);
      expect((await post("/_sim/upi/scenario", { agentId, scenario: "fail" })).statusCode).toBe(
        204,
      );
    }
    expect((await post("/_sim/scenarios", { scenario: "success" })).statusCode).toBe(201);
    const sql = store.sql;
    const counts = async () => ({
      rules: (await sql`select agent_id from scenario_rules`).map(
        (r) => r.agent_id as string | null,
      ),
      upi: (await sql`select agent_id from upi_scenarios`).map((r) => r.agent_id as string),
    });
    expect((await counts()).rules).toHaveLength(3);
    const res = await post("/_sim/fixtures/reset", { agentIds: [target] });
    expect(res.statusCode).toBe(204);
    const after = await counts();
    expect(after.rules.sort()).toEqual([null, other].sort());
    expect(after.upi).toEqual([other]);
    expect((await post("/_sim/fixtures/reset", { agentIds: [] })).statusCode).toBe(422);
  });
});
