// Test server only: create (or with --reset, restore) the fictional fixture agents.
import { loadConfig } from "../platform/config.js";
import { createDatabase, type Database } from "../platform/db.js";
import { createRedis, redisPrefix } from "../platform/redis.js";
import { eq } from "drizzle-orm";
import { simulatorControlPaths } from "../core/contract/simulator-control.js";
import { agents, testAgents } from "../platform/db-schema.js";
import {
  testFixtures,
  type TestFixture,
  assertTestAuth,
  assertTestAuthHost,
  TestAuthError,
  testAuthDiagnostic,
  fixtureCredentialsSchema,
  provisionTestAgents,
} from "../modules/test-auth/test-auth.js";

// Reviewed fictional distributor: role is set here; the simulator manager row comes from /_sim/subagents/seed.
export const distributorFixture: TestFixture = {
  fixture: "distributor",
  mobile: "9999000006",
  status: "active",
  pin: true,
  tpin: true,
};

// Opening balance in paise (₹50,000) so a full phone run covers DMT split, AePS and PG.
const fixtureOpeningBalance = 5_000_000;

type FixtureRow = { agentId: string; fixture: string; mobile: string };

function simulatorFixturePost(config: ReturnType<typeof loadConfig>) {
  return async (path: string, body: unknown, label: string, ok = 204) => {
    const response = await fetch(new URL(path, config.CORE_BASE_URL), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.CORE_READ_TIMEOUT_MS),
      redirect: "error",
    }).catch(() => {
      throw new TestAuthError(`Could not set fixture ${label} in the simulator`);
    });
    if (response.status !== ok)
      throw new TestAuthError(`Could not set fixture ${label} in the simulator`);
  };
}

// Simulator state the P6 suites need: eKYC reset, a sub-agent manager and its partner KYC items.
async function resetSimulatorState(
  config: ReturnType<typeof loadConfig>,
  database: Database,
  redis: ReturnType<typeof createRedis>,
  rows: FixtureRow[],
  post: ReturnType<typeof simulatorFixturePost>,
) {
  const ids = (names: string[]) =>
    rows.filter((row) => names.includes(row.fixture)).map((row) => row.agentId);
  // Per-agent rate-limit counters (rl:<service>:<bucket>:<agentId>) and the eKYC lock, so reruns
  // start clean. SCAN returns physical keys, DEL adds the client prefix itself.
  const prefix = redisPrefix(config);
  for (const { agentId } of rows) {
    for (const match of [`${prefix}rl:*:${agentId}`, `${prefix}kyc:lock:${agentId}`]) {
      let cursor = "0";
      do {
        const [next, keys] = await redis.scan(cursor, "MATCH", match, "COUNT", 100);
        cursor = next;
        if (keys.length) await redis.del(...keys.map((key) => key.slice(prefix.length)));
      } while (cursor !== "0");
    }
  }
  if (rows.length) {
    const agentIds = rows.map((row) => row.agentId);
    await post(simulatorControlPaths.fixturesReset, { agentIds }, "simulator rows");
    // Back to the opening balance, so one suite's wallet seed cannot leak into the next.
    for (const agentId of agentIds)
      await post(
        simulatorControlPaths.wallets,
        { agentId, balance: fixtureOpeningBalance },
        "wallet",
        200,
      );
  }
  const kycIds = ids(["ready", "distributor"]);
  if (kycIds.length)
    await post(simulatorControlPaths.kycState, { agentIds: kycIds, state: "reset" }, "eKYC state");
  const ready = ids(["ready"])[0];
  const readyMobile = testFixtures.find(({ fixture }) => fixture === "ready")!.mobile;
  await ensureDistributorFixtures(database, rows, post, ready, readyMobile);
}

async function ensureDistributorFixtures(
  database: Database,
  rows: FixtureRow[],
  post: ReturnType<typeof simulatorFixturePost>,
  ready: string | undefined,
  readyMobile: string,
) {
  for (const agentId of rows
    .filter((row) => row.fixture === "distributor")
    .map((row) => row.agentId)) {
    await database.db.update(agents).set({ role: "distributor" }).where(eq(agents.id, agentId));
    await post(
      simulatorControlPaths.subAgentsSeed,
      { agentId, ...(ready ? { networkFixture: { id: ready, mobile: readyMobile } } : {}) },
      "sub-agents",
    );
    await post(simulatorControlPaths.kycPartners, { agentId }, "partner KYC");
  }
}

async function main() {
  const config = loadConfig();
  assertTestAuth(config);
  assertTestAuthHost(config);
  const credentials = fixtureCredentialsSchema.safeParse(process.env);
  // Report key names only: values are credentials.
  if (!credentials.success)
    throw new TestAuthError(
      `Invalid fixture credentials: ${credentials.error.issues.map((i) => i.path.join(".")).join(", ")}`,
    );
  const database = createDatabase(config),
    redis = createRedis(config);
  try {
    await redis.connect();
    const reset = process.argv.includes("--reset");
    const results = await provisionTestAgents(config, database, redis, credentials.data, {
      reset,
      fixtures: [...testFixtures, distributorFixture],
    });
    const rows = await database.db
      .select({ agentId: testAgents.agentId, fixture: testAgents.fixture, mobile: agents.mobile })
      .from(testAgents)
      .innerJoin(agents, eq(agents.id, testAgents.agentId));
    const post = simulatorFixturePost(config);
    if (reset) {
      await resetSimulatorState(config, database, redis, rows, post);
    } else {
      const ready = rows.find((row) => row.fixture === "ready")?.agentId;
      const readyMobile = testFixtures.find(({ fixture }) => fixture === "ready")!.mobile;
      await ensureDistributorFixtures(database, rows, post, ready, readyMobile);
      for (const { agentId } of rows)
        await post(
          simulatorControlPaths.wallets,
          { agentId, balance: fixtureOpeningBalance },
          "wallet",
          200,
        );
    }
    const fixtureAgents = rows.filter(({ mobile }) => /^999900000[1-6]$/.test(mobile));
    if (fixtureAgents.length)
      await post(
        simulatorControlPaths.kycReviewSeed,
        {
          agents: fixtureAgents.map(({ agentId, mobile }) => ({
            agentId,
            mobile,
            status:
              mobile === distributorFixture.mobile ? ("approved" as const) : ("pending" as const),
          })),
        },
        "KYC reviews",
      );
    for (const { fixture, action } of results) process.stdout.write(`${fixture}: ${action}\n`);
  } finally {
    redis.disconnect();
    await database.close();
  }
}
void main().catch((error: unknown) => {
  process.stderr.write(`test-agents failed: ${testAuthDiagnostic(error)}\n`);
  process.exitCode = 1;
});
