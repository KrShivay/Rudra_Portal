import { randomUUID } from "node:crypto";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { getContainerRuntimeClient } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pgAccountSchema, pgPaymentSchema, pgSessionSchema } from "../src/core/contract/pg.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";

const docker = await getContainerRuntimeClient().then(
  () => true,
  () => false,
);

describe.skipIf(!docker)("PG simulator", () => {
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

  const base = (agent: string) => `/v1/agents/${agent}/pg`;

  it("replays one session and posts net wallet credit once after confirmation", async () => {
    const agent = randomUUID();
    const clientRef = randomUUID();
    const payload = {
      clientRef,
      mode: "settle_later",
      customerMobile: "9000000101",
      category: "TRAVEL",
      last4: "4321",
      amount: 150000,
      method: "card",
      bin: "400000",
      expectedFee: 750,
      accountId: null,
      returnUrl: "https://portal.v2.localhost:8443/pg/return",
    };
    const create = () =>
      app.inject({
        method: "POST",
        url: `${base(agent)}/sessions`,
        headers: { "idempotency-key": clientRef },
        payload,
      });
    const inserted = await create();
    expect(inserted.statusCode).toBe(201);
    const session = pgSessionSchema.parse(inserted.json());
    expect(session.status).toBe("pending");
    expect((await create()).json().id).toBe(session.id);
    const hosted = new URL(session.redirectUrl!).pathname;
    expect((await app.inject(hosted)).body).toContain("Confirm test payment");
    expect((await app.inject(`${base(agent)}/payments/${session.id}`)).json().status).toBe(
      "pending",
    );
    const submit = () =>
      app.inject({
        method: "POST",
        url: hosted,
        headers: { "content-type": "text/plain" },
        payload: "",
      });
    const replies = await Promise.all([submit(), submit()]);
    expect(replies.map((reply) => [reply.statusCode, reply.headers.location])).toEqual(
      Array.from({ length: 2 }, () => [303, `${payload.returnUrl}?id=${session.id}`]),
    );
    const finalized = pgPaymentSchema.parse(
      (await app.inject(`${base(agent)}/payments/${session.id}`)).json(),
    );
    expect(finalized.status).toBe("success");
    expect((await app.inject(`${base(agent)}/wallet`)).json().balance).toBe(149250);
    expect((await app.inject(`${base(randomUUID())}/payments/${session.id}`)).statusCode).toBe(404);
    const replay = await create();
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({ id: session.id, redirectUrl: null, status: "success" });
  });

  it("commits wrong OTP attempts and prevents onboarding state changes before verification", async () => {
    const root = base(randomUUID());
    const customer = (
      await app.inject({
        method: "POST",
        url: `${root}/customers/lookup`,
        payload: { mobile: "9000000101" },
      })
    ).json();
    const path = `${root}/customers/${customer.id}`;
    const send = () =>
      app.inject({ method: "POST", url: `${path}/otp`, payload: { purpose: "onboarding" } });
    const challenge = await send();
    expect(challenge.statusCode).toBe(200);
    expect((await send()).headers["retry-after"]).toBe("30");
    const verify = (otp: string) =>
      app.inject({
        method: "POST",
        url: `${path}/otp/verify`,
        payload: { otp, otpRef: challenge.json().otpRef },
      });
    for (let i = 0; i < 3; i++) expect((await verify("111111")).statusCode).toBe(422);
    expect((await verify("123456")).statusCode).toBe(429);
    expect((await app.inject(path + "/digilocker/status")).json().status).toBe("otp_required");
    expect(
      (
        await app.inject({
          method: "PUT",
          url: path + "/profile",
          payload: { email: "customer@example.test" },
        })
      ).statusCode,
    ).toBe(409);
  });

  it("isolates penny-drop, rejects inactive payout accounts, and paginates success-only rows", async () => {
    const root = base(randomUUID());
    const other = base(randomUUID());
    const post = (url: string, payload: object, clientRef?: string) =>
      app.inject({
        method: "POST",
        url,
        payload,
        ...(clientRef && { headers: { "idempotency-key": clientRef } }),
      });
    const input = { accountNumber: "0123ABC12345", ifsc: "FICT0000001", accountType: "savings" };
    expect(
      (await post(root + "/accounts/penny-drop", { ...input, accountNumber: "012300" })).statusCode,
    ).toBe(422);
    const preview = (await post(root + "/accounts/penny-drop", input)).json();
    expect(
      (await post(other + "/accounts", { verificationId: preview.verificationId })).statusCode,
    ).toBe(404);
    const account = pgAccountSchema.parse(
      (await post(root + "/accounts", { verificationId: preview.verificationId })).json(),
    );
    expect(account).toMatchObject({ ...input, holderName: preview.holderName, status: "active" });
    const status = (status: string) =>
      app.inject({
        method: "PUT",
        url: `${root}/accounts/${account.id}/status`,
        payload: { status },
      });
    expect((await status("inactive")).statusCode).toBe(200);
    expect(
      (await post(root + "/settlement/charges", { accountId: account.id, amount: 100_000 }))
        .statusCode,
    ).toBe(409);
    expect((await status("active")).statusCode).toBe(200);

    const createPayment = async (origin: string, amount: number) => {
      const clientRef = randomUUID();
      const response = await post(
        origin + "/sessions",
        {
          clientRef,
          amount,
          accountId: null,
          expectedFee: amount / 100,
          mode: "settle_later",
          customerMobile: "9000000101",
          category: "UTILITY",
          method: "net_banking",
          returnUrl: "https://portal.example.test/pg/return",
        },
        clientRef,
      );
      expect(response.statusCode, response.body).toBe(201);
      const session = pgSessionSchema.parse(response.json());
      await app.inject({
        method: "POST",
        url: new URL(session.redirectUrl!).pathname,
        headers: { "content-type": "text/plain" },
        payload: "",
      });
      return session.id;
    };
    const successful = await Promise.all([
      createPayment(root, 150000),
      createPayment(root, 150400),
    ]);
    const failed = await createPayment(root, 150100);
    const foreign = await createPayment(other, 150000);
    const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const query = `?from=${date}&to=${date}`;
    const report = root + "/reports/payment-history";
    const first = await app.inject(report + query + "&limit=1");
    expect(first.statusCode, first.body).toBe(200);
    const second = await app.inject(report + query + "&limit=1&cursor=" + first.json().nextCursor);
    expect(second.statusCode, second.body).toBe(200);
    expect(second.json().rows[0]).toEqual(first.json().rows[0]);
    expect([first.json().rows[1][0], second.json().rows[1][0]].sort()).toEqual(successful.sort());
    expect(second.json().nextCursor).toBeNull();
    expect((await app.inject(report + query + "&cursor=" + foreign)).statusCode).toBe(422);
    const csv = (await app.inject(report + "/export" + query)).json().csv;
    for (const id of successful) expect(csv).toContain(id);
    for (const id of [failed, foreign]) expect(csv).not.toContain(id);
    const stats = (await app.inject(root + "/stats?period=daily")).json();
    expect(
      stats.totals.find(({ category }: { category: string }) => category === "UTILITY"),
    ).toMatchObject({ amount: 300400, count: 2 });
    const payout = { accountId: account.id, amount: 180000, expectedCharges: 2124 };
    const settle = () => {
      const clientRef = randomUUID();
      return post(root + "/settlements", { ...payout, clientRef }, clientRef);
    };
    const results = await Promise.all([settle(), settle()]);
    expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([201, 422]);
    expect((await app.inject(root + "/wallet")).json().balance).toBe(115272);
  });

  it("invalidates penny-drop references when the existing fixture reset clears PG accounts", async () => {
    const agent = randomUUID();
    const root = base(agent);
    const preview = await app.inject({
      method: "POST",
      url: root + "/accounts/penny-drop",
      payload: { accountNumber: "0123ABC12345", ifsc: "FICT0000001", accountType: "savings" },
    });
    expect(preview.statusCode, preview.body).toBe(200);
    const add = () =>
      app.inject({
        method: "POST",
        url: root + "/accounts",
        payload: { verificationId: preview.json().verificationId },
      });
    expect((await add()).statusCode).toBe(200);
    const reset = await app.inject({
      method: "POST",
      url: "/_sim/fixtures/reset",
      payload: { agentIds: [agent] },
    });
    expect(reset.statusCode, reset.body).toBe(204);
    expect((await app.inject(root + "/accounts")).json().items).toEqual([]);
    expect((await add()).json().code).toBe("PG_VERIFICATION_EXPIRED");
  });

  it("lists credit-card billers, fetches bills without returning bill details, binds fetchRef, and preserves replay after expiry", async () => {
    const agent = randomUUID();
    const root = base(agent);
    const billers = await app.inject({ method: "GET", url: `${root}/billers` });
    expect(billers.statusCode).toBe(200);
    expect(billers.json().items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "cedar-card", name: "Cedar Card" })]),
    );

    const fetchRes = await app.inject({
      method: "POST",
      url: `${root}/bills/fetch`,
      payload: { billerId: "cedar-card", customerMobile: "9000000102", last4: "4321" },
    });
    expect(fetchRes.statusCode).toBe(200);
    const fetched = fetchRes.json();
    expect(Object.keys(fetched).sort()).toEqual(["expiresAt", "fetchRef"]);

    const clientRef = randomUUID();
    const baseSession = {
      clientRef,
      mode: "settle_later",
      customerMobile: "9000000102",
      category: "TRAVEL",
      last4: "4321",
      amount: 150000,
      method: "card",
      bin: "400000",
      expectedFee: 750,
      accountId: null,
      returnUrl: "https://portal.v2.localhost:8443/pg/return",
    };

    // Wrong last4 or mobile or agent rejects before payment creation
    const mismatch = await app.inject({
      method: "POST",
      url: `${root}/sessions`,
      headers: { "idempotency-key": clientRef },
      payload: {
        ...baseSession,
        last4: "9876",
        billerId: "cedar-card",
        fetchRef: fetched.fetchRef,
      },
    });
    expect(mismatch.statusCode, mismatch.body).toBe(422);
    expect(mismatch.json().code).toBe("PG_BILL_FETCH_INVALID");

    const otherAgent = await app.inject({
      method: "POST",
      url: `${base(randomUUID())}/sessions`,
      headers: { "idempotency-key": clientRef },
      payload: { ...baseSession, billerId: "cedar-card", fetchRef: fetched.fetchRef },
    });
    expect(otherAgent.statusCode).toBe(422);
    expect(otherAgent.json().code).toBe("PG_BILL_FETCH_INVALID");

    // Valid billerId + fetchRef creates session
    const created = await app.inject({
      method: "POST",
      url: `${root}/sessions`,
      headers: { "idempotency-key": clientRef },
      payload: { ...baseSession, billerId: "cedar-card", fetchRef: fetched.fetchRef },
    });
    expect(created.statusCode).toBe(201);
    const createdId = created.json().id;

    // Replay with same key still succeeds even if fetchRef is expired
    const expiredFetch = await app.inject({
      method: "POST",
      url: `${root}/bills/fetch`,
      payload: { billerId: "cedar-card", customerMobile: "9000000102", last4: "9999" },
    });
    expect(expiredFetch.statusCode).toBe(200);
    const expiredClientRef = randomUUID();
    const expiredSession = await app.inject({
      method: "POST",
      url: `${root}/sessions`,
      headers: { "idempotency-key": expiredClientRef },
      payload: {
        ...baseSession,
        clientRef: expiredClientRef,
        last4: "9999",
        billerId: "cedar-card",
        fetchRef: expiredFetch.json().fetchRef,
      },
    });
    expect(expiredSession.statusCode).toBe(409);
    expect(expiredSession.json().code).toBe("PG_BILL_FETCH_EXPIRED");

    // Replay of the earlier created session still returns 200
    const replay = await app.inject({
      method: "POST",
      url: `${root}/sessions`,
      headers: { "idempotency-key": clientRef },
      payload: { ...baseSession, billerId: "cedar-card", fetchRef: fetched.fetchRef },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().id).toBe(createdId);

    // "Other" sends neither billerId nor fetchRef
    const otherRef = randomUUID();
    const otherFlow = await app.inject({
      method: "POST",
      url: `${root}/sessions`,
      headers: { "idempotency-key": otherRef },
      payload: { ...baseSession, clientRef: otherRef },
    });
    expect(otherFlow.statusCode).toBe(201);
  });
});
