import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cmsPaymentSchema, cmsReferenceSchema } from "../src/core/contract/cms.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";

const docker = await getContainerRuntimeClient().then(
  () => true,
  () => false,
);

describe.skipIf(!docker)("Cash collection simulator", () => {
  let container: StartedPostgreSqlContainer;
  let app: Awaited<ReturnType<typeof buildSimulator>>;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    app = await buildSimulator(
      simulatorConfigSchema.parse({
        NODE_ENV: "test",
        SIM_DATABASE_URL: url,
        LOG_LEVEL: "silent",
      }),
    );
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  const base = (agent: string) => `/v1/agents/${agent}/cms`;
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  const lookup = (agent: string, reference: string) =>
    post(`${base(agent)}/fetch`, {
      billerId: "loan",
      fields: { loan_ref: reference, mobile: "9000000000" },
    });
  const pay = (
    agent: string,
    payload: { clientRef: string; fetchRef: string; amount: number; expectedTotal: number },
  ) =>
    app.inject({
      method: "POST",
      url: `${base(agent)}/payments`,
      payload,
      headers: { "idempotency-key": payload.clientRef },
    });

  function initiatePickup(agent: string, clientRef = randomUUID(), rupees = 1000) {
    return app.inject({
      method: "POST",
      url: `${base(agent)}/depositions`,
      headers: { "idempotency-key": clientRef },
      payload: { employeeCode: "1234567", rupees, expectedTotal: rupees * 100, clientRef },
    });
  }

  it("validates pickup limits, rotates the employee challenge and posts a single debit", async () => {
    const agent = randomUUID();
    await post("/_sim/wallets", { agentId: agent, balance: 500000 });
    expect((await app.inject(`${base(agent)}/employees/1234567`)).json().maskedMobile).toBe(
      "******4321",
    );
    expect((await app.inject(`${base(agent)}/employees/1234568`)).json().code).toBe(
      "CMS_EMPLOYEE_INACTIVE",
    );
    expect((await app.inject(`${base(agent)}/employees/1234569`)).json().code).toBe(
      "CMS_EMPLOYEE_NOT_FOUND",
    );
    expect((await initiatePickup(agent, randomUUID(), 5001)).json().code).toBe(
      "CMS_DEPOSITION_AMOUNT_LIMIT",
    );
    const clientRef = randomUUID();
    const first = await initiatePickup(agent, clientRef);
    expect(first.statusCode).toBe(201);
    const { challenge } = first.json();
    expect((await initiatePickup(agent, clientRef)).json().challenge).toEqual(challenge);
    const path = `${base(agent)}/depositions/${clientRef}`;
    const wallet = `/v1/agents/${agent}/wallet`;
    expect((await app.inject(wallet)).json()).toMatchObject({ balance: 500000, held: 0 });
    expect((await app.inject(`${base(randomUUID())}/depositions/${clientRef}`)).statusCode).toBe(
      404,
    );
    expect((await post(`${path}/resend`, { challengeId: challenge.challengeId })).statusCode).toBe(
      429,
    );

    const answer = { challengeId: challenge.challengeId, attemptsLeft: 3, otp: "000000" };
    expect((await post(`${path}/verify`, answer)).json().challenge.attemptsLeft).toBe(2);
    expect((await post(`${path}/verify`, answer)).json().challenge.attemptsLeft).toBe(2);
    const sql = postgres(container.getConnectionUri());
    try {
      await sql`update cms_payments set employee_challenge = jsonb_set(employee_challenge, '{resendAt}',
        to_jsonb('2000-01-01T00:00:00.000Z'::text)) where id=${clientRef}`;
    } finally {
      await sql.end();
    }
    const rotated = (await post(`${path}/resend`, { challengeId: challenge.challengeId })).json()
      .challenge;
    expect(rotated).toMatchObject({ attemptsLeft: 2, resendsLeft: 1 });
    expect(rotated.challengeId).not.toBe(challenge.challengeId);
    expect(
      (await post(`${path}/verify`, { ...answer, attemptsLeft: 2, otp: "123456" })).json().status,
    ).toBe("pending");

    const verified = { challengeId: rotated.challengeId, attemptsLeft: 2, otp: "234567" };
    const results = await Promise.all([
      post(`${path}/verify`, verified),
      post(`${path}/verify`, verified),
    ]);
    for (const response of results)
      expect(response.json()).toMatchObject({ id: clientRef, status: "success", challenge: null });
    expect((await app.inject(wallet)).json()).toMatchObject({ balance: 400000, held: 0 });
    const day = new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);
    const list = await app.inject({
      url: `${base(agent)}/payments`,
      query: { from: day, to: day },
    });
    expect(list.json().items).toEqual([
      expect.objectContaining({ id: clientRef, kind: "cash_pickup" }),
    ]);
  });

  it("requires a new pickup after three incorrect OTPs", async () => {
    const agent = randomUUID();
    const clientRef = randomUUID();
    const { challenge } = (await initiatePickup(agent, clientRef)).json();
    const path = `${base(agent)}/depositions/${clientRef}`;
    const answer = { challengeId: challenge.challengeId, otp: "000000" };
    for (const attemptsLeft of [3, 2, 1])
      expect((await post(`${path}/verify`, { ...answer, attemptsLeft })).statusCode).toBe(200);
    expect(
      (await post(`${path}/verify`, { ...answer, attemptsLeft: 1, otp: "123456" })).json(),
    ).toMatchObject({ status: "failed", reason: "CMS_DEPOSITION_RESTART", challenge: null });
    expect((await initiatePickup(agent)).statusCode).toBe(201);
  });

  it("holds and debits a pending collection once, even with concurrent requests", async () => {
    const agent = randomUUID();
    const other = randomUUID();
    await post("/_sim/wallets", { agentId: agent, balance: 500000 });
    const fetched = cmsReferenceSchema.parse((await lookup(agent, "1234567802")).json());
    const quote = await post(`${base(agent)}/quote`, {
      fetchRef: fetched.fetchRef,
      amount: 125000,
    });
    expect(quote.json()).toMatchObject({ amount: 125000, fee: 500, total: 125500 });
    expect(
      (await post(`${base(other)}/quote`, { fetchRef: fetched.fetchRef, amount: 125000 }))
        .statusCode,
    ).toBe(422);
    const intent = {
      clientRef: randomUUID(),
      fetchRef: fetched.fetchRef,
      amount: 125000,
      expectedTotal: 125500,
    };
    const [first, second] = await Promise.all([pay(agent, intent), pay(agent, intent)]);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 201]);
    const payment = cmsPaymentSchema.parse(first.json());
    expect(payment.status).toBe("pending");
    expect(second.json().id).toBe(payment.id);
    expect((await pay(agent, { ...intent, clientRef: randomUUID() })).json().code).toBe(
      "CMS_PAYMENT_IN_PROGRESS",
    );
    expect((await pay(agent, { ...intent, expectedTotal: 120000 })).json().code).toBe(
      "IDEMPOTENCY_CONFLICT",
    );
    const wallet = `/v1/agents/${agent}/wallet`;
    expect((await app.inject(wallet)).json()).toMatchObject({ balance: 500000, held: 125500 });
    const status = `${base(agent)}/payments/${payment.id}`;
    await vi.waitFor(
      async () => {
        expect((await app.inject(status)).json().status).toBe("success");
      },
      { timeout: 12000, interval: 250 },
    );
    expect((await app.inject(wallet)).json()).toMatchObject({ balance: 374500, held: 0 });
    expect((await pay(agent, intent)).json()).toMatchObject({ id: payment.id, status: "success" });
    expect((await lookup(other, "1234567802")).json().code).toBe("CMS_ALREADY_PAID");
    expect((await app.inject(`${base(other)}/payments/${payment.id}`)).statusCode).toBe(404);
    const day = new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);
    const list = await app.inject({
      url: `${base(agent)}/payments`,
      query: { from: day, to: day },
    });
    expect(list.json().items).toEqual([
      expect.objectContaining({ id: payment.id, status: "success" }),
    ]);
    const statement = await app.inject({
      url: `/v1/agents/${agent}/statement`,
      query: { from: new Date(Date.now() - 60_000).toISOString(), to: new Date().toISOString() },
    });
    expect(
      statement
        .json()
        .items.filter((row: { narration: string }) => row.narration === "Cash collection"),
    ).toEqual([
      expect.objectContaining({
        direction: "debit",
        amount: 125500,
        balanceAfter: 374500,
        transactionId: null,
      }),
    ]);
  });

  it("returns deterministic declines and lookup errors without debiting the wallet", async () => {
    const agent = randomUUID();
    await post("/_sim/wallets", { agentId: agent, balance: 500000 });
    expect((await lookup(agent, "1234567803")).json().code).toBe("CMS_REFERENCE_NOT_FOUND");
    const mismatch = cmsReferenceSchema.parse((await lookup(agent, "1234567804")).json());
    expect(
      (await post(`${base(agent)}/quote`, { fetchRef: mismatch.fetchRef, amount: 125000 })).json()
        .code,
    ).toBe("CMS_AMOUNT_MISMATCH");
    const fetched = cmsReferenceSchema.parse((await lookup(agent, "1234567801")).json());
    const failed = await pay(agent, {
      clientRef: randomUUID(),
      fetchRef: fetched.fetchRef,
      amount: 125000,
      expectedTotal: 125500,
    });
    expect(failed.statusCode).toBe(201);
    expect(failed.json()).toMatchObject({ status: "failed", reason: "PARTNER_DECLINED" });
    expect((await app.inject(`/v1/agents/${agent}/wallet`)).json()).toMatchObject({
      balance: 500000,
      held: 0,
    });
  });

  it("accepts repeat company collections within the amount range, once per fetch", async () => {
    const agent = randomUUID();
    await post("/_sim/wallets", { agentId: agent, balance: 100000 });
    const fetchCompany = async () =>
      cmsReferenceSchema.parse(
        (
          await post(`${base(agent)}/fetch`, {
            billerId: "company",
            fields: { mobile: "9000000080" },
          })
        ).json(),
      );
    const first = await fetchCompany();
    expect(first.amountRule).toEqual({ kind: "range", minAmount: 100, maxAmount: 100000 });
    expect(
      (await post(`${base(agent)}/quote`, { fetchRef: first.fetchRef, amount: 99 })).json().code,
    ).toBe("CMS_AMOUNT_MISMATCH");
    const intent = {
      clientRef: randomUUID(),
      fetchRef: first.fetchRef,
      amount: 15000,
      expectedTotal: 15200,
    };
    expect((await pay(agent, intent)).json().status).toBe("success");
    expect((await pay(agent, { ...intent, clientRef: randomUUID() })).json().code).toBe(
      "QUOTE_INVALID",
    );
    const second = await fetchCompany();
    expect(
      (await pay(agent, { ...intent, fetchRef: second.fetchRef, clientRef: randomUUID() })).json()
        .status,
    ).toBe("success");
    expect((await app.inject(`/v1/agents/${agent}/wallet`)).json()).toMatchObject({
      balance: 69600,
      held: 0,
    });
  });
});
