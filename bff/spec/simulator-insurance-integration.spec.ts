import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { licPaymentSchema, licPolicySchema } from "../src/core/contract/insurance.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";

const docker = await getContainerRuntimeClient().then(
  () => true,
  () => false,
);

describe.skipIf(!docker)("Insurance simulator", () => {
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

  const base = (agent: string) => `/v1/agents/${agent}/insurance`;
  const post = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
  const lookup = (agent: string, policyNumber: string) =>
    post(`${base(agent)}/lic/fetch`, {
      policyNumber,
      email: "customer@example.test",
      dateOfBirth: "1980-01-01",
    });
  const pay = (
    agent: string,
    payload: { clientRef: string; fetchRef: string; expectedTotal: number },
  ) =>
    app.inject({
      method: "POST",
      url: `${base(agent)}/lic/payments`,
      payload,
      headers: { "idempotency-key": payload.clientRef },
    });

  it("holds and debits a pending premium once, even with concurrent requests", async () => {
    const agent = randomUUID();
    const other = randomUUID();
    await post("/_sim/wallets", { agentId: agent, balance: 500000 });
    const policy = licPolicySchema.parse((await lookup(agent, "1234567802")).json());
    const quote = await post(`${base(agent)}/lic/quote`, { fetchRef: policy.fetchRef });
    expect(quote.json()).toMatchObject({ amount: 125000, fee: 500, total: 125500 });
    expect((await post(`${base(other)}/lic/quote`, { fetchRef: policy.fetchRef })).statusCode).toBe(
      422,
    );
    const intent = { clientRef: randomUUID(), fetchRef: policy.fetchRef, expectedTotal: 125500 };
    const [first, second] = await Promise.all([pay(agent, intent), pay(agent, intent)]);
    expect([first.statusCode, second.statusCode].sort()).toEqual([200, 201]);
    const payment = licPaymentSchema.parse(first.json());
    expect(payment.status).toBe("pending");
    expect(second.json().id).toBe(payment.id);
    expect((await pay(agent, { ...intent, clientRef: randomUUID() })).json().code).toBe(
      "LIC_PAYMENT_IN_PROGRESS",
    );
    expect((await pay(agent, { ...intent, expectedTotal: 120000 })).json().code).toBe(
      "IDEMPOTENCY_CONFLICT",
    );
    const wallet = `/v1/agents/${agent}/wallet`;
    expect((await app.inject(wallet)).json()).toMatchObject({ balance: 500000, held: 125500 });
    const status = `${base(agent)}/lic/payments/${payment.id}`;
    await vi.waitFor(
      async () => {
        expect((await app.inject(status)).json().status).toBe("success");
      },
      { timeout: 12000, interval: 250 },
    );
    expect((await app.inject(wallet)).json()).toMatchObject({ balance: 374500, held: 0 });
    expect((await pay(agent, intent)).json()).toMatchObject({ id: payment.id, status: "success" });
    expect((await lookup(other, "1234567802")).json().code).toBe("LIC_ALREADY_PAID");
    expect((await app.inject(`${base(other)}/lic/payments/${payment.id}`)).statusCode).toBe(404);
    const day = new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);
    const list = await app.inject({
      url: `${base(agent)}/lic/payments`,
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
        .items.filter((row: { narration: string }) => row.narration === "LIC premium"),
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
    expect((await lookup(agent, "1234567803")).json().code).toBe("LIC_POLICY_NOT_FOUND");
    expect((await lookup(agent, "1234567804")).json().code).toBe("LIC_ALREADY_PAID");
    const policy = licPolicySchema.parse((await lookup(agent, "1234567801")).json());
    const failed = await pay(agent, {
      clientRef: randomUUID(),
      fetchRef: policy.fetchRef,
      expectedTotal: 125500,
    });
    expect(failed.statusCode).toBe(201);
    expect(failed.json()).toMatchObject({ status: "failed", reason: "PARTNER_DECLINED" });
    expect((await app.inject(`/v1/agents/${agent}/wallet`)).json()).toMatchObject({
      balance: 500000,
      held: 0,
    });
  });

  it("returns renewal partners and https partner redirect URLs", async () => {
    const agent = randomUUID();
    const partners = await app.inject({ url: "/v1/insurance/renewals/partners" });
    expect(partners.statusCode).toBe(200);
    expect(partners.json().items.length).toBeGreaterThanOrEqual(3);

    const renewals = await post(`${base(agent)}/renewals/search`, { limit: 10 });
    expect(renewals.statusCode).toBe(200);
    const first = renewals.json().items[0];
    expect(first).toMatchObject({
      partner: expect.stringMatching(/^(zopper|insurancedekho|gibl)$/),
      vehicleNumber: expect.any(String),
    });

    const redirect = await post(`${base(agent)}/renewals/${first.id}/redirect`, {});
    expect(redirect.statusCode).toBe(200);
    expect(redirect.json().redirectUrl).toMatch(/^https:\/\//);
  });
});
