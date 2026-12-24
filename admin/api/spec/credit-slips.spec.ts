import { createHash } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { createDatabase } from "../src/platform/db.js";
import { createRedis } from "../src/platform/redis.js";
import { sessionCookie } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

const config = testConfig();
const staff = {
  id: "96f7b8d3-9319-449e-9704-6bb79d82b7f5",
  name: "Fictional Staff",
  email: "staff@backoffice.example",
  role: "support",
  generation: 1,
  mustChange: false,
};
const slipId = "8294e146-77f0-4432-a041-e1abf3e21bb3";
const data = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

vi.mock("../src/modules/auth/repository.js", () => ({
  createAuthRepository: () => ({ findUser: async () => staff }),
}));
vi.mock("../src/modules/credit/repository.js", () => ({
  createCreditRepository: () => ({
    findSlipId: async () => slipId,
    readSlip: async () => ({ contentType: "image/png", data }),
  }),
}));

const database = createDatabase(config);
const redis = createRedis(config);
const grants = new Map<string, string>();
const set = vi.fn(async (key: string, value: string) => {
  grants.set(key, value);
  return "OK";
});
let app: Awaited<ReturnType<typeof buildApp>>;
beforeAll(async () => {
  Object.assign(redis, {
    eval: async () =>
      JSON.stringify({
        userId: staff.id,
        generation: staff.generation,
        expiresAt: Date.now() + 60_000,
      }),
    set,
    get: async (key: string) => grants.get(key) ?? null,
  });
  app = await buildApp(config, { database, redis });
});
afterAll(async () => {
  await app?.close();
  redis.disconnect();
  await database.close();
});

it("accepts a session-bound grant in the POST body and serves a sandboxed attachment", async () => {
  const csrf = { origin: config.ADMIN_WEB_ORIGIN, "x-requested-with": "admin" };
  const cookie = `${sessionCookie}=${"a".repeat(43)}`;
  const issue = await app.inject({
    method: "POST",
    url: "/admin/credit/v1/requests/80938c3b-933f-414b-a259-1484619a44b1/slip-url",
    headers: { ...csrf, cookie },
  });
  expect(issue.statusCode).toBe(200);
  const { grant, expiresAt } = issue.json();
  expect(issue.json()).toEqual({ grant: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), expiresAt });
  const key = `credit:slip:${createHash("sha256").update(grant).digest("hex")}`;
  expect(set).toHaveBeenCalledWith(key, expect.any(String), "EX", 300);
  expect(Date.parse(expiresAt) - Date.now()).toBeGreaterThan(295_000);

  const view = (session?: string, payload: object = { grant }) =>
    app.inject({
      method: "POST",
      url: "/admin/credit/v1/slips/view",
      headers: { ...csrf, ...(session ? { cookie: session } : {}) },
      payload,
    });
  const response = await view(cookie);
  expect(response.statusCode).toBe(200);
  expect(response.rawPayload).toEqual(data);
  expect(response.headers).toMatchObject({
    "content-type": "image/png",
    "content-disposition": 'attachment; filename="slip.png"',
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
    "content-security-policy":
      "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
  });
  expect((await view()).statusCode).toBe(401);
  expect((await view(`${sessionCookie}=${"b".repeat(43)}`)).statusCode).toBe(404);
  expect((await view(cookie, {})).statusCode).toBe(422);
  const legacy = await app.inject({ url: `/admin/credit/v1/slips/${grant}`, headers: { cookie } });
  expect(legacy.statusCode).toBe(404);
  expect((await view(cookie)).statusCode).toBe(200);
  grants.delete(key); // Simulate Redis removing the grant at expiry.
  expect((await view(cookie)).statusCode).toBe(404);
});
