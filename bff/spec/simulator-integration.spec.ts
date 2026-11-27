import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getContainerRuntimeClient } from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import postgres from "postgres";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore, resolveDue } from "../src/core/simulator/store.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  dockerAvailable = false;
  console.warn("SKIP simulator integration: Docker/container runtime is unavailable.");
}

describe.skipIf(!dockerAvailable)("simulator HTTP and ledger", () => {
  let container: StartedPostgreSqlContainer;
  let client: ReturnType<typeof postgres>;
  let app: Awaited<ReturnType<typeof buildSimulator>>;
  let store: ReturnType<typeof createSimulatorStore>;
  const agentId = randomUUID();
  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    client = postgres(url);
    const config = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: url,
      NODE_ENV: "test",
      DEPLOY_ENV: "test",
      LOG_LEVEL: "silent",
      SIM_OPENING_BALANCE: 10000,
      SIM_RESOLVE_INTERVAL_MS: 600000,
    });
    store = createSimulatorStore(config);
    app = await buildSimulator(config, { store });
  }, 120000);
  afterAll(async () => {
    await app?.close();
    await client?.end();
    await container?.stop();
  });
  const create = (
    amount: number,
    ref = randomUUID(),
    deadline = new Date(Date.now() + 60000).toISOString(),
  ) => {
    const body = {
      clientRef: ref,
      agentId,
      service: "recharge",
      amount,
      deadline,
      details: { kind: "postpaid" as const, operatorCode: "FICTIONAL", number: "9876543210" },
    };
    return {
      body,
      call: () =>
        app.inject({
          method: "POST",
          url: "/v1/transactions",
          headers: { "idempotency-key": ref },
          payload: body,
        }),
    };
  };
  it("serializes duplicates and rejects conflicts and header mismatches", async () => {
    const input = create(100);
    const results = await Promise.all([input.call(), input.call()]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 201]);
    expect(results[0]?.json().id).toBe(results[1]?.json().id);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/v1/transactions",
          headers: { "idempotency-key": input.body.clientRef },
          payload: { ...input.body, amount: 200 },
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/v1/transactions",
          headers: { "idempotency-key": randomUUID() },
          payload: input.body,
        })
      ).statusCode,
    ).toBe(422);
  });
  it("records failed deadline and insufficient balance without ledger entries", async () => {
    for (const input of [create(100, randomUUID(), "2020-01-01T00:00:00.000Z"), create(100000)]) {
      const response = await input.call();
      expect(response.statusCode).toBe(201);
      expect(response.json().state).toBe("failed");
      const rows =
        await client`select id from ledger_entries where transaction_id=${response.json().id}`;
      expect(rows).toHaveLength(0);
    }
  });
  it("resolves pending and reversal scenarios with balanced ledger and ordered changes", async () => {
    const ids: string[] = [];
    for (const amount of [111, 112, 114]) {
      const r = await create(amount).call();
      expect(r.statusCode).toBe(201);
      ids.push(r.json().id);
    }
    await resolveDue(store, new Date(Date.now() + 10000));
    const states = await Promise.all(
      ids.map((id) => app.inject({ method: "GET", url: `/v1/transactions/${id}` })),
    );
    expect(states.map((r) => r.json().state)).toEqual(["success", "failed", "reversed"]);
    const ledger =
      await client`select transaction_id,sum(case when direction='credit' then amount else -amount end)::int as total from ledger_entries where transaction_id is not null group by transaction_id`;
    expect(ledger.every((row) => row.total === 0)).toBe(true);
    const [w] = await client`select balance,held from wallets where agent_id=${agentId}`;
    const [sum] =
      await client`select coalesce(sum(case when direction='credit' then amount else -amount end),0) as total from ledger_entries where account=${"wallet:" + agentId}`;
    expect(Number(w?.held)).toBe(0);
    expect(Number(w?.balance)).toBe(10000 + Number(sum?.total));
    const feed = await app.inject({
      method: "GET",
      url: "/v1/transactions/changes?after=0&limit=100",
    });
    expect(feed.statusCode).toBe(200);
    for (const id of ids)
      expect(feed.json().items.filter((item: { id: string }) => item.id === id)).toHaveLength(2);
  });
  it("handles unavailable, wallet controls, pagination, and reset", async () => {
    const before = await client`select count(*) from transactions`;
    const unavailable = await create(117).call();
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.headers["retry-after"]).toBe("5");
    expect((await client`select count(*) from transactions`)[0]?.count).toBe(before[0]?.count);
    const rule = await app.inject({
      method: "POST",
      url: "/_sim/scenarios",
      payload: { scenario: "failure", remaining: 1 },
    });
    expect(rule.statusCode).toBe(201);
    expect((await create(200).call()).json().state).toBe("failed");
    expect((await create(200).call()).json().state).toBe("success");
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/_sim/wallets",
          payload: { agentId, balance: 1000 },
        })
      ).statusCode,
    ).toBe(200);
    const query = `from=${encodeURIComponent("2020-01-01T00:00:00.000Z")}&to=${encodeURIComponent(new Date(Date.now() + 1000).toISOString())}&limit=1`;
    // A long window is rejected; use a one-day window for pagination.
    expect(
      (await app.inject({ method: "GET", url: `/v1/agents/${agentId}/statement?${query}` }))
        .statusCode,
    ).toBe(422);
    const recent = `from=${encodeURIComponent(new Date(Date.now() - 86400000).toISOString())}&to=${encodeURIComponent(new Date(Date.now() + 1000).toISOString())}&limit=1`;
    const first = (
      await app.inject({ method: "GET", url: `/v1/agents/${agentId}/statement?${recent}` })
    ).json();
    const second = (
      await app.inject({
        method: "GET",
        url: `/v1/agents/${agentId}/statement?${recent}&cursor=${first.nextCursor}`,
      })
    ).json();
    expect(first.items[0].id).not.toBe(second.items[0].id);
    expect((await app.inject({ method: "POST", url: "/_sim/reset" })).statusCode).toBe(204);
  });
  it("clears daily AePS authentication only for the requested agents", async () => {
    const fixtureId = randomUUID();
    const otherId = randomUUID();
    await client`insert into aeps_agent_auth (agent_id, valid_until) values
      (${fixtureId}, now() + interval '1 hour'), (${otherId}, now() + interval '1 hour')`;

    const reset = () =>
      app.inject({
        method: "POST",
        url: simulatorControlPaths.aepsAgentAuthReset,
        payload: { agentIds: [fixtureId] },
      });
    expect((await reset()).statusCode).toBe(204);
    expect((await reset()).statusCode).toBe(204);
    expect(await client`select agent_id from aeps_agent_auth`).toEqual([{ agent_id: otherId }]);
  });
  it("backdates and resets only the specified agents' settlement records", async () => {
    const fixtureId = randomUUID();
    const otherId = randomUUID();
    const accounts = "/v1/settlement/accounts";
    const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
    const fixtureControl = (url: string, id: string) => post(url, { agentIds: [id] });
    async function setup(agentId: string, pending: boolean) {
      const account = { accountNumber: "123456789042", ifsc: "FICT0000001" };
      const clientRef = randomUUID();
      const deadline = new Date(Date.now() + 60_000).toISOString();
      if (pending)
        expect(
          (
            await post(simulatorControlPaths.scenarios, {
              agentId,
              service: "settlement",
              scenario: "pending_success",
              remaining: 1,
              pendingMs: 0,
            })
          ).statusCode,
        ).toBe(201);
      const create = () =>
        app.inject({
          method: "POST",
          url: "/v1/transactions",
          headers: { "idempotency-key": clientRef },
          payload: {
            agentId,
            clientRef,
            service: "settlement",
            amount: 354,
            deadline,
            details: { kind: "verify", account },
          },
        });
      const response = await create();
      expect(response.statusCode).toBe(201);
      let paid = response.json();
      if (pending) {
        expect(paid).toMatchObject({ state: "pending", result: null });
        const early = await post(accounts, { agentId, ...account, verificationRef: paid.id });
        expect(early.statusCode).toBe(422);
        expect(early.json()).toMatchObject({ code: "VERIFICATION_INVALID" });
        await resolveDue(store, new Date());
        const replay = await create();
        expect(replay.statusCode).toBe(200);
        paid = replay.json();
      }
      expect(paid).toMatchObject({ state: "success", result: { bankRef: paid.partnerRef } });
      const add = await post(accounts, {
        agentId,
        ...account,
        verificationRef: paid.result.verificationRef,
      });
      expect(add.statusCode).toBe(201);
      return add.json().id;
    }
    const fixtureAccount = await setup(fixtureId, true);
    const otherAccount = await setup(otherId, false);
    const prepareQuote = (agentId: string, accountId: string) =>
      post("/v1/settlement/quote", {
        agentId,
        accountId,
        amount: 10_000,
        kind: "payout",
        mode: "neft",
      });
    expect(
      (await fixtureControl(simulatorControlPaths.settlementAccountsBackdate, fixtureId))
        .statusCode,
    ).toBe(204);
    expect((await prepareQuote(fixtureId, fixtureAccount)).statusCode).toBe(200);
    expect((await prepareQuote(otherId, otherAccount)).statusCode).toBe(409);
    expect(
      (await fixtureControl(simulatorControlPaths.settlementAccountsBackdate, otherId)).statusCode,
    ).toBe(204);
    expect((await prepareQuote(otherId, otherAccount)).statusCode).toBe(200);

    for (let i = 0; i < 2; i++)
      expect(
        (await fixtureControl(simulatorControlPaths.settlementAccountsReset, fixtureId)).statusCode,
      ).toBe(204);
    expect(await client`select agent_id from settlement_accounts`).toEqual([{ agent_id: otherId }]);
    expect(await client`select agent_id from settlement_quotes`).toEqual([{ agent_id: otherId }]);
    expect(await client`select agent_id from settlement_verifications`).toEqual([
      { agent_id: otherId },
    ]);
    expect(await client`select agent_id from transactions where agent_id=${fixtureId}`).toEqual([
      { agent_id: fixtureId },
    ]);
  });
  it("refuses reset in production configuration", async () => {
    const config = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: container.getConnectionUri(),
      DEPLOY_ENV: "production",
      LOG_LEVEL: "silent",
    });
    const productionApp = await buildSimulator(config);
    try {
      expect((await productionApp.inject({ method: "POST", url: "/_sim/reset" })).statusCode).toBe(
        404,
      );
    } finally {
      await productionApp.close();
    }
  });
  it("keeps cash credits pending until decided and leaves payment scenario rules available", async () => {
    const creditAgent = randomUUID();
    await store.seed(creditAgent, 0);
    const rule = await app.inject({
      method: "POST",
      url: "/_sim/scenarios",
      payload: { scenario: "unavailable", remaining: 1 },
    });
    expect(rule.statusCode).toBe(201);
    const createCash = async () => {
      const clientRef = randomUUID();
      const response = await app.inject({
        method: "POST",
        url: "/v1/transactions",
        headers: { "idempotency-key": clientRef },
        payload: {
          clientRef,
          agentId: creditAgent,
          service: "credit",
          amount: 100_000_000,
          deadline: new Date(Date.now() + 60_000).toISOString(),
          details: {
            accountRef: "cash-account",
            mode: "cash",
            utr: null,
            depositDate: "2026-01-01",
          },
        },
      });
      expect(response.statusCode).toBe(201);
      expect(response.json().state).toBe("pending");
      return response.json().id as string;
    };
    const id = await createCash();
    const other = await createCash();
    expect(await resolveDue(store, new Date(Date.now() + 600_000))).toBe(0);
    expect(await store.lookup("id", other)).toMatchObject({ state: "pending" });
    expect(await store.getWallet(creditAgent)).toMatchObject({ balance: 0, held: 0 });
    expect((await create(100).call()).statusCode).toBe(503);
    expect((await create(100).call()).statusCode).toBe(201);

    const decision = await app.inject({
      method: "POST",
      url: `/v1/transactions/${id}/decision`,
      payload: { decision: "approve", decidedBy: randomUUID() },
    });
    expect(decision.statusCode).toBe(200);
    expect(decision.json()).toMatchObject({ state: "success", partnerRef: null });
    const ledger = await client`select direction from ledger_entries where transaction_id=${id}`;
    expect(ledger).toEqual([{ direction: "credit" }]);
    expect(await resolveDue(store, new Date(Date.now() + 600_000))).toBe(0);
    expect(await store.lookup("id", id)).toMatchObject({ state: "success", reversedAt: null });

    expect((await app.inject({ method: "POST", url: "/_sim/reset" })).statusCode).toBe(204);
    expect((await app.inject(`/v1/transactions/${id}`)).statusCode).toBe(404);
    expect(await client`select 1 from ledger_entries where transaction_id=${id}`).toHaveLength(0);
  });
});
