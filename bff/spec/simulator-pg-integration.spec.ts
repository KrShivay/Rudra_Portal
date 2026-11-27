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
      amount: 50000,
      method: "card",
      bin: "400000",
      expectedFee: 250,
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
    expect((await app.inject(`/v1/agents/${agent}/wallet`)).json().balance).toBe(49750);
    expect((await app.inject(`${base(randomUUID())}/payments/${session.id}`)).statusCode).toBe(404);
    const replay = await create();
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({ id: session.id, redirectUrl: null, status: "success" });
  });

  it("commits wrong OTP attempts and prevents status changes until verification", async () => {
    const root = base(randomUUID());
    const payload = {
      accountNumber: "160000123456",
      holderName: "Demo Account",
      ifsc: "FICT0000001",
    };
    const add = () => app.inject({ method: "POST", url: `${root}/accounts`, payload });
    const first = await add();
    const pending = pgAccountSchema.parse(first.json());
    expect(pending).toMatchObject({ last4: "3456", status: "pending" });
    expect(first.body).not.toContain(payload.accountNumber);
    expect((await add()).json().id).toBe(pending.id);
    const verify = (otp: string) =>
      app.inject({
        method: "POST",
        url: `${root}/accounts/${pending.id}/verify`,
        payload: { otp },
      });
    const change = (status: string) =>
      app.inject({
        method: "PUT",
        url: `${root}/accounts/${pending.id}/status`,
        payload: { status },
      });
    expect((await change("active")).statusCode).toBe(409);
    for (let i = 0; i < 3; i++) expect((await verify("111111")).statusCode).toBe(422);
    expect((await verify("123456")).statusCode).toBe(429);

    const fresh = pgAccountSchema.parse(
      (
        await app.inject({
          method: "POST",
          url: `${root}/accounts`,
          payload: { ...payload, accountNumber: "160000123457" },
        })
      ).json(),
    );
    const verified = await app.inject({
      method: "POST",
      url: `${root}/accounts/${fresh.id}/verify`,
      payload: { otp: "123456" },
    });
    expect(verified.json()).toMatchObject({ status: "active", otpExpiresAt: null });
  });
});
