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
        const early = await post(accounts, {
          agentId,
          ...account,
          verificationRef: paid.id,
          holderName: "Asha Fictional",
          otpVerified: false,
        });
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
        holderName: paid.result.verifiedName,
        otpVerified: false,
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

describe.skipIf(!dockerAvailable)("settlement and credit parity in the simulator", () => {
  let container: StartedPostgreSqlContainer;
  let app: Awaited<ReturnType<typeof buildSimulator>>;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    app = await buildSimulator(
      simulatorConfigSchema.parse({
        SIM_DATABASE_URL: url,
        SETTLEMENT_PAYOUT_WAIT_HOURS: 0,
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
      }),
    );
  });

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  const accountPath = "/v1/settlement/accounts";
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  const create = (agentId: string, details: object, service: string, amount: number) => {
    const clientRef = randomUUID();
    return app.inject({
      method: "POST",
      url: "/v1/transactions",
      headers: { "idempotency-key": clientRef },
      payload: {
        clientRef,
        agentId,
        service,
        amount,
        deadline: new Date(Date.now() + 60000).toISOString(),
        details,
      },
    });
  };

  it("requires mismatch OTP attestation and allows immediate payout with zero wait", async () => {
    const agentId = randomUUID();
    const account = { accountNumber: "A12345B", ifsc: "FICT0000001" };
    const result = await create(agentId, { kind: "verify", account }, "settlement", 354);
    expect(result.statusCode, result.body).toBe(201);
    const { verificationRef, verifiedName } = result.json().result;
    const check = { ...account, agentId, verificationRef, holderName: "Different Name" };
    expect((await post(`${accountPath}/check`, check)).json()).toEqual({
      otpFlag: 1,
      verifiedName,
    });
    const same = { ...check, holderName: verifiedName.toLowerCase().replace(" ", "./") };
    expect((await post(`${accountPath}/check`, same)).json().otpFlag).toBe(0);
    expect((await post(accountPath, { ...check, otpVerified: false })).json().code).toBe(
      "VERIFICATION_INVALID",
    );
    const added = await post(accountPath, { ...check, otpVerified: true });
    expect(added.statusCode, added.body).toBe(201);
    const saved = added.json();
    expect(saved).toMatchObject({
      status: "active",
      holderName: verifiedName,
      accountMasked: "XXXXXX345B",
    });
    expect(saved.payoutAllowedAt).toBe(saved.addedAt);
    expect((await post(accountPath, { ...check, otpVerified: true })).json()).toEqual(saved);
    expect(
      (
        await post("/v1/settlement/quote", {
          agentId,
          kind: "payout",
          accountId: saved.id,
          amount: 10000,
          mode: "neft",
        })
      ).statusCode,
    ).toBe(200);
  });

  it("keeps manual accounts pending, handles denial and admission, and returns IFSC directory entries", async () => {
    const agentId = randomUUID();
    const manual = {
      agentId,
      bankName: "Fictional Bank",
      ifsc: "FICT0000001",
      accountNumber: "127111",
      holderName: "Asha Fictional",
      slipId: randomUUID(),
    };
    const failed = await post(`${accountPath}/manual`, {
      ...manual,
      bankName: "Demo Bank of India",
    });
    expect(failed.json().code).toBe("BANK_IFSC_MISMATCH");
    const created = await post(`${accountPath}/manual`, manual);
    expect(created.statusCode, created.body).toBe(201);
    const account = created.json();
    const retry = await post(`${accountPath}/manual`, manual);
    expect(retry.json()).toEqual(account);
    expect(account).toMatchObject({ status: "pending", payoutAllowedAt: null });
    expect(
      (await post(`${accountPath}/manual`, { ...manual, slipId: randomUUID() })).json().code,
    ).toBe("ACCOUNT_EXISTS");
    const quote = (accountId: string) =>
      post("/v1/settlement/quote", {
        agentId,
        kind: "payout",
        accountId,
        amount: 10000,
        mode: "neft",
      });
    expect((await quote(account.id)).json().code).toBe("ACCOUNT_NOT_READY");
    const decide = (id: string, decision: string, remarks?: string) =>
      post(simulatorControlPaths.settlementAccountDecision.replace(":id", id), {
        agentId,
        decision,
        remarks,
      });
    expect((await decide(account.id, "deny", "Slip unclear")).json()).toMatchObject({
      status: "denied",
      remarks: "Slip unclear",
    });
    expect((await decide(account.id, "approve")).json().code).toBe("ALREADY_DECIDED");
    expect((await quote(account.id)).json().code).toBe("ACCOUNT_NOT_READY");
    const replacement = (
      await post(`${accountPath}/manual`, { ...manual, slipId: randomUUID() })
    ).json();
    expect((await decide(replacement.id, "approve")).json().status).toBe("active");
    expect((await quote(replacement.id)).statusCode).toBe(200);
    const list = await app.inject(`${accountPath}?agentId=${agentId}`);
    expect(list.json().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: account.id, status: "denied" }),
        expect.objectContaining({ id: replacement.id, status: "active" }),
      ]),
    );
    expect(
      (
        await app.inject("/v1/settlement/banks/FICT/states/DELHI/districts/NEW_DELHI/branches")
      ).json(),
    ).toEqual({ items: [{ id: "FICT0000001", name: "Main Branch", ifsc: "FICT0000001" }] });
  });

  it("edits credit reconciliation data once and uses the new UTR on approval", async () => {
    const agentId = randomUUID();
    const details = {
      accountRef: "parity_account",
      mode: "neft",
      utr: "PREVREF100",
      depositDate: "2026-12-11",
    };
    const response = await create(agentId, details, "credit", 12000);
    expect(response.statusCode, response.body).toBe(201);
    const request = response.json();
    expect(
      (await create(agentId, { ...details, utr: "DUPLREF100" }, "credit", 13000)).statusCode,
    ).toBe(201);
    const url = `/v1/credit/requests/${request.id}`;
    const edit = { agentId, clientRef: randomUUID(), utr: "EDITREF100", depositDate: "2026-12-12" };
    const patch = (payload: typeof edit, key = payload.clientRef) =>
      app.inject({ method: "PATCH", url, headers: { "idempotency-key": key }, payload });
    expect((await patch(edit, randomUUID())).statusCode).toBe(422);
    expect((await patch({ ...edit, utr: "DUPLREF100" })).json().code).toBe("DUPLICATE_UTR");
    expect((await patch(edit)).statusCode).toBe(204);
    expect((await patch(edit)).statusCode).toBe(204);
    expect((await patch({ ...edit, utr: "EDITREF200" })).json().code).toBe("IDEMPOTENCY_CONFLICT");
    const approved = await post(`/v1/transactions/${request.id}/decision`, {
      decision: "approve",
      decidedBy: randomUUID(),
    });
    expect(approved.json()).toMatchObject({
      state: "success",
      partnerRef: edit.utr,
      amount: 12000,
    });
    expect((await patch(edit)).statusCode).toBe(204);
    expect((await patch({ ...edit, clientRef: randomUUID() })).json().code).toBe("ALREADY_DECIDED");
  });
});
