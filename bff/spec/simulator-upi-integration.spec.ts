import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getContainerRuntimeClient } from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { statementPageSchema, walletSchema } from "../src/core/contract/schemas.js";
import {
  dynamicQrSchema,
  upiCollectionPageSchema,
  upiCollectionSchema,
  upiLimitsSchema,
  upiQuoteSchema,
} from "../src/core/contract/upi.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore } from "../src/core/simulator/store.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  dockerAvailable = false;
  console.warn("SKIP simulator UPI integration: Docker/container runtime is unavailable.");
}

describe.skipIf(!dockerAvailable)("simulator UPI QR cash withdrawal", () => {
  let container: StartedPostgreSqlContainer;
  let app: Awaited<ReturnType<typeof buildSimulator>>;

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    const config = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: url,
      NODE_ENV: "test",
      DEPLOY_ENV: "test",
      LOG_LEVEL: "silent",
      SIM_RESOLVE_INTERVAL_MS: 600_000,
    });
    app = await buildSimulator(config, { store: createSimulatorStore(config) });
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  const base = (agentId: string) => `/v1/agents/${agentId}/upi`;
  const code = (response: { json: () => { code: string } }) => response.json().code;
  const sim = async (path: string, payload: object) =>
    (await app.inject({ method: "POST", url: path, payload })).statusCode;
  const scenario = (agentId: string, body: object) =>
    sim(simulatorControlPaths.upiScenario, { agentId, ...body });
  const agentWithWallet = async (balance = 1_000_000) => {
    const agentId = randomUUID();
    expect(await sim(simulatorControlPaths.wallets, { agentId, balance })).toBe(200);
    return agentId;
  };
  const balance = async (agentId: string) =>
    walletSchema.parse((await app.inject(`/v1/agents/${agentId}/wallet`)).json()).balance;
  const create = (
    agentId: string,
    overrides: object = {},
    clientRef: string = randomUUID(),
    extra: Record<string, unknown> = {},
  ) =>
    app.inject({
      method: "POST",
      url: `${base(agentId)}/collections`,
      headers: { "idempotency-key": clientRef },
      payload: {
        clientRef,
        amount: 50_000,
        payable: 50_250,
        customerMobile: "9876543210",
        consent: true,
        ...overrides,
        ...extra,
      },
    });
  const read = async (agentId: string, id: string) =>
    upiCollectionSchema.parse((await app.inject(`${base(agentId)}/collections/${id}`)).json());
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

  it("creates a mobile-free merchant QR, settles once, and lists successful payments", async () => {
    const agentId = await agentWithWallet();
    const path = `${base(agentId)}/dynamic-qr`;
    const clientRef = randomUUID();
    const headers = { "idempotency-key": clientRef };
    const payload = { clientRef, amount: 100_000, payable: 100_500 };
    const submit = () => app.inject({ method: "POST", url: path, headers, payload });
    const fresh = await submit();
    expect(fresh.statusCode, fresh.body).toBe(201);
    const qr = dynamicQrSchema.parse(fresh.json());
    expect(qr).toMatchObject({ status: "pending", fee: 500, payable: 100_500 });
    expect(fresh.json()).not.toHaveProperty("customerMobile");
    const replay = await submit();
    expect(replay.statusCode).toBe(200);
    expect(replay.json().id).toBe(qr.id);
    expect(await sim(simulatorControlPaths.upiPay, { agentId, id: qr.id })).toBe(204);
    expect((await app.inject(`${path}/${qr.id}`)).json()).toMatchObject({
      status: "success",
      walletCredit: 100_000,
    });
    expect(await balance(agentId)).toBe(1_100_000);
    const report = await app.inject(`${path}?from=${today()}&to=${today()}`);
    expect(report.json().items).toHaveLength(1);
    expect((await app.inject(`${base(randomUUID())}/dynamic-qr/${qr.id}`)).statusCode).toBe(404);
    const nextRef = randomUUID();
    const retry = await app.inject({
      method: "POST",
      url: path,
      headers: { "idempotency-key": nextRef },
      payload: { ...payload, clientRef: nextRef },
    });
    expect(retry.statusCode).toBe(201);
    expect(retry.json().id).not.toBe(qr.id);
  });

  it("reports the limits and quotes the fee, commission and wallet credit", async () => {
    const agentId = await agentWithWallet();
    const limits = upiLimitsSchema.parse((await app.inject(`${base(agentId)}/limits`)).json());
    expect(limits).toMatchObject({
      minAmount: 10_000,
      maxAmount: 500_000,
      step: 10_000,
      dailyMax: 5_000_000,
      dailyUsed: 0,
      qrValiditySeconds: 120,
    });
    const quote = upiQuoteSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: `${base(agentId)}/quote`,
          payload: { amount: 100_000, customerMobile: "9876543210" },
        })
      ).json(),
    );
    expect(quote).toMatchObject({
      amount: 100_000,
      fee: 500,
      payable: 100_500,
      commission: 300,
      walletCredit: 100_800,
    });
    for (const [amount, mobile, expected] of [
      [5_000, "9876543210", "AMOUNT_OUT_OF_RANGE"],
      [15_000, "9876543210", "AMOUNT_OUT_OF_RANGE"],
      [600_000, "9876543210", "AMOUNT_OUT_OF_RANGE"],
      [10_000, "7777777777", "UPI_MOBILE_INVALID"],
    ] as const) {
      const response = await app.inject({
        method: "POST",
        url: `${base(agentId)}/quote`,
        payload: { amount, customerMobile: mobile },
      });
      expect([response.statusCode, code(response)]).toEqual([422, expected]);
    }
  });

  it("creates idempotently, pays on request and credits the wallet with two statement lines", async () => {
    const agentId = await agentWithWallet();
    const clientRef = randomUUID();
    const created = await create(agentId, {}, clientRef);
    expect(created.statusCode).toBe(201);
    const collection = upiCollectionSchema.parse(created.json());
    expect(collection).toMatchObject({
      status: "pending",
      amount: 50_000,
      fee: 250,
      payable: 50_250,
      commission: 150,
      reason: null,
      utr: null,
      walletCredit: null,
    });
    expect(collection.qrPayload).toMatch(/^upi:\/\/pay\?.*am=502\.50/);
    const replay = await create(agentId, {}, clientRef);
    expect([replay.statusCode, replay.json().id]).toEqual([200, collection.id]);
    const conflict = await create(agentId, { amount: 100_000, payable: 100_500 }, clientRef);
    expect([conflict.statusCode, code(conflict)]).toEqual([409, "IDEMPOTENCY_CONFLICT"]);
    const mismatch = await create(agentId, { customerMobile: "9876543211" }, clientRef);
    expect(mismatch.statusCode).toBe(409);
    const duplicate = await create(agentId);
    expect([duplicate.statusCode, code(duplicate)]).toEqual([409, "UPI_DUPLICATE_COLLECTION"]);
    expect(await balance(agentId)).toBe(1_000_000);
    expect(await sim(simulatorControlPaths.upiPay, { agentId, id: collection.id })).toBe(204);
    const paid = await read(agentId, collection.id);
    expect(paid).toMatchObject({ status: "success", walletCredit: 50_400, reason: null });
    expect(paid.utr).toMatch(/^UPI\d{12}$/);
    expect(paid.paidAt).not.toBeNull();
    expect(paid.completedAt).not.toBeNull();
    expect(await balance(agentId)).toBe(1_050_400);
    const statement = statementPageSchema.parse(
      (
        await app.inject(
          `/v1/agents/${agentId}/statement?from=${new Date(Date.now() - 3_600_000).toISOString()}&to=${new Date(Date.now() + 3_600_000).toISOString()}`,
        )
      ).json(),
    );
    expect(
      statement.items
        .filter(({ narration }) => narration.startsWith("UPI cash withdrawal"))
        .map(({ narration, direction, amount, transactionId }) => [
          narration,
          direction,
          amount,
          transactionId,
        ])
        .sort(([left], [right]) => String(left).localeCompare(String(right))),
    ).toEqual([
      ["UPI cash withdrawal", "credit", 50_250, null],
      ["UPI cash withdrawal commission", "credit", 150, null],
    ]);
    // Reading again, cancelling or paying again never credits twice.
    await read(agentId, collection.id);
    const late = await app.inject({
      method: "POST",
      url: `${base(agentId)}/collections/${collection.id}/cancel`,
    });
    expect([late.statusCode, code(late)]).toEqual([409, "UPI_STATE_INVALID"]);
    expect(await balance(agentId)).toBe(1_050_400);
  });

  it("pays after the default delay and the mobile ending decides the outcome", async () => {
    const agentId = await agentWithWallet();
    expect(await scenario(agentId, { scenario: "success", paySeconds: 1 })).toBe(204);
    const paid = upiCollectionSchema.parse((await create(agentId)).json());
    await wait(1_300);
    expect((await read(agentId, paid.id)).status).toBe("success");
    expect(await scenario(agentId, { scenario: "default" })).toBe(204);
    // 01 is declined by the customer's bank after 8 seconds, so force it faster for the test.
    expect(await scenario(agentId, { scenario: "fail", paySeconds: 1 })).toBe(204);
    const failed = upiCollectionSchema.parse(
      (await create(agentId, { amount: 100_000, payable: 100_500 })).json(),
    );
    await wait(1_300);
    expect(await read(agentId, failed.id)).toMatchObject({
      status: "failed",
      reason: { code: "PAYMENT_DECLINED" },
      walletCredit: null,
    });
    expect(await balance(agentId)).toBe(1_000_000 + 50_400);
  });

  it("expires an unpaid QR, then refuses to cancel it", async () => {
    const agentId = await agentWithWallet();
    expect(await scenario(agentId, { scenario: "expire", validitySeconds: 1 })).toBe(204);
    const collection = upiCollectionSchema.parse((await create(agentId)).json());
    await wait(1_300);
    expect(await read(agentId, collection.id)).toMatchObject({
      status: "expired",
      reason: { code: "QR_EXPIRED" },
    });
    const cancel = await app.inject({
      method: "POST",
      url: `${base(agentId)}/collections/${collection.id}/cancel`,
    });
    expect([cancel.statusCode, code(cancel)]).toEqual([409, "UPI_QR_EXPIRED"]);
    expect(await balance(agentId)).toBe(1_000_000);
    // The same customer and amount can start again once the first QR is no longer pending.
    expect((await create(agentId)).statusCode).toBe(201);
  });

  it("handles a payment after expiry as a refund or a wallet credit", async () => {
    const agentId = await agentWithWallet();
    expect(await scenario(agentId, { scenario: "late_payment", validitySeconds: 1 })).toBe(204);
    const refunded = upiCollectionSchema.parse((await create(agentId)).json());
    await wait(1_300);
    expect((await read(agentId, refunded.id)).status).toBe("expired");
    await wait(3_000);
    expect(await read(agentId, refunded.id)).toMatchObject({
      status: "late_refunded",
      reason: { code: "LATE_PAYMENT" },
      walletCredit: null,
    });
    expect(await balance(agentId)).toBe(1_000_000);
    expect(await scenario(agentId, { scenario: "late_credit", validitySeconds: 1 })).toBe(204);
    const credited = upiCollectionSchema.parse(
      (await create(agentId, { customerMobile: "9876543299" })).json(),
    );
    await wait(4_600);
    expect(await read(agentId, credited.id)).toMatchObject({
      status: "late_credited",
      reason: { code: "LATE_PAYMENT" },
      walletCredit: 50_250,
    });
    expect(await balance(agentId)).toBe(1_050_250);
  }, 20_000);

  it("cancels a pending QR once and treats repeats as no-ops", async () => {
    const agentId = await agentWithWallet();
    const collection = upiCollectionSchema.parse((await create(agentId)).json());
    const url = `${base(agentId)}/collections/${collection.id}/cancel`;
    const cancelled = await app.inject({ method: "POST", url });
    expect(upiCollectionSchema.parse(cancelled.json())).toMatchObject({
      status: "cancelled",
      reason: { code: "CANCELLED" },
    });
    expect((await app.inject({ method: "POST", url })).json().status).toBe("cancelled");
    expect(await sim(simulatorControlPaths.upiPay, { agentId, id: collection.id })).toBe(404);
    expect(await balance(agentId)).toBe(1_000_000);
    const missing = await app.inject({
      method: "POST",
      url: `${base(agentId)}/collections/${randomUUID()}/cancel`,
    });
    expect([missing.statusCode, code(missing)]).toEqual([404, "UPI_COLLECTION_NOT_FOUND"]);
    const other = await app.inject(`${base(randomUUID())}/collections/${collection.id}`);
    expect([other.statusCode, code(other)]).toEqual([404, "UPI_COLLECTION_NOT_FOUND"]);
  });

  it("rejects a changed fee, bad amounts, bad mobiles and enforces the daily limit", async () => {
    const agentId = await agentWithWallet();
    const stale = await create(agentId, { payable: 50_000 });
    expect([stale.statusCode, code(stale)]).toEqual([422, "QUOTE_INVALID"]);
    const range = await create(agentId, { amount: 55_000, payable: 55_275 });
    expect([range.statusCode, code(range)]).toEqual([422, "AMOUNT_OUT_OF_RANGE"]);
    const mobile = await create(agentId, { customerMobile: "8888888888" });
    expect([mobile.statusCode, code(mobile)]).toEqual([422, "UPI_MOBILE_INVALID"]);
    const mismatch = await app.inject({
      method: "POST",
      url: `${base(agentId)}/collections`,
      headers: { "idempotency-key": randomUUID() },
      payload: {
        clientRef: randomUUID(),
        amount: 50_000,
        payable: 50_250,
        customerMobile: "9876543210",
        consent: true,
      },
    });
    expect([mismatch.statusCode, code(mismatch)]).toEqual([422, "VALIDATION_ERROR"]);
    // Ten QRs of Rs 5,000 (Rs 5,025 each with the fee) use up most of the Rs 50,000 day.
    const created: string[] = [];
    for (let index = 0; index < 9; index++) {
      const response = await create(agentId, {
        amount: 500_000,
        payable: 502_500,
        customerMobile: `98765000${String(10 + index).padStart(2, "0")}`,
      });
      expect(response.statusCode).toBe(201);
      created.push(upiCollectionSchema.parse(response.json()).id);
    }
    const used = upiLimitsSchema.parse((await app.inject(`${base(agentId)}/limits`)).json());
    expect(used.dailyUsed).toBe(9 * 502_500);
    const over = await create(agentId, {
      amount: 500_000,
      payable: 502_500,
      customerMobile: "9876500099",
    });
    expect([over.statusCode, code(over)]).toEqual([409, "UPI_LIMIT_EXCEEDED"]);
    // A cancelled QR frees its share of the day.
    const cancel = await app.inject({
      method: "POST",
      url: `${base(agentId)}/collections/${created.at(-1)!}/cancel`,
    });
    expect(cancel.statusCode).toBe(200);
    expect(
      (await create(agentId, { amount: 500_000, payable: 502_500, customerMobile: "9876500099" }))
        .statusCode,
    ).toBe(201);
  });

  it("lists successful collections newest first with cursor and IST dates", async () => {
    const agentId = await agentWithWallet();
    const ids: string[] = [];
    for (const mobile of ["9876500001", "9876500002", "9876500003", "9876500004", "9876500005"])
      ids.push(
        upiCollectionSchema.parse((await create(agentId, { customerMobile: mobile })).json()).id,
      );
    for (const id of ids.slice(0, 3))
      expect(await sim(simulatorControlPaths.upiPay, { agentId, id })).toBe(204);
    // History is success-only: a cancelled and a still-pending QR stay out.
    await app.inject({ method: "POST", url: `${base(agentId)}/collections/${ids[3]}/cancel` });
    const query = `from=${today()}&to=${today()}`;
    const first = upiCollectionPageSchema.parse(
      (await app.inject(`${base(agentId)}/collections?${query}&limit=2`)).json(),
    );
    expect(first.items.map(({ id }) => id)).toEqual([ids[2], ids[1]]);
    expect(first.nextCursor).not.toBeNull();
    const second = upiCollectionPageSchema.parse(
      (
        await app.inject(`${base(agentId)}/collections?${query}&limit=2&cursor=${first.nextCursor}`)
      ).json(),
    );
    expect(second.items.map(({ id }) => id)).toEqual([ids[0]]);
    expect(second.nextCursor).toBeNull();
    const bad = await app.inject(`${base(agentId)}/collections?${query}&cursor=nope`);
    expect([bad.statusCode, code(bad)]).toEqual([422, "VALIDATION_ERROR"]);
    const window = await app.inject(`${base(agentId)}/collections?from=2026-01-01&to=2026-03-01`);
    expect(window.statusCode).toBe(422);
    const empty = upiCollectionPageSchema.parse(
      (await app.inject(`${base(agentId)}/collections?from=2020-01-01&to=2020-01-02`)).json(),
    );
    expect(empty.items).toHaveLength(0);
  });

  it("answers 403 UPI_SERVICE_DISABLED for a disabled agent, then recovers", async () => {
    const agentId = await agentWithWallet();
    expect(await scenario(agentId, { scenario: "disabled" })).toBe(204);
    for (const response of [
      await app.inject(`${base(agentId)}/limits`),
      await create(agentId),
      await app.inject(`${base(agentId)}/collections?from=${today()}&to=${today()}`),
    ])
      expect([response.statusCode, code(response)]).toEqual([403, "UPI_SERVICE_DISABLED"]);
    expect(await scenario(agentId, { scenario: "default" })).toBe(204);
    expect((await app.inject(`${base(agentId)}/limits`)).statusCode).toBe(200);
  });
});
