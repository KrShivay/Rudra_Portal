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
});
