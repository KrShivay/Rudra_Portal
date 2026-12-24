import { afterAll, beforeAll, expect, it } from "vitest";
import { setupServer } from "msw/node";
import { createHandlers } from "../src/mocks";
import { createApiStore, createTransaction } from "../src/index";

const origin = "https://api.example.test";
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterAll(() => server.close());

it("requires TPIN on each transaction attempt and returns 503, 201 and 200 for one key", async () => {
  server.resetHandlers(...createHandlers(origin, "transaction-retry"));
  await fetch(origin + "/portal/auth/v1/login", { method: "POST" });
  const store = createApiStore({ apiUrl: origin, onUnauthorized: () => {} });
  const idempotencyKey = crypto.randomUUID();
  const body = {
    service: "recharge",
    amount: 511,
    details: { kind: "postpaid", operatorCode: "FICTIONAL", number: "9876543210" },
  } as const;
  const submit = (tpin: string) =>
    store.dispatch(createTransaction({ body: { ...body, tpin }, idempotencyKey }));
  await expect(submit("000000")).rejects.toMatchObject({
    status: 422,
    data: { code: "TPIN_INVALID", attemptsLeft: 2 },
  });
  await expect(submit("135790")).rejects.toMatchObject({
    status: 503,
    headers: { retryAfter: "1" },
  });
  const created = await submit("135790");
  expect(created).toMatchObject({ service: body.service, amount: body.amount, state: "pending" });
  await expect(submit("000000")).rejects.toMatchObject({ status: 422 });
  await expect(submit("135790")).resolves.toEqual(created);
  expect(store.getState().bffApi.mutations).toEqual({});
});

it.each([
  ["pending-otp", ["otp"], "otp"],
  ["pending-pin", ["otp", "pin"], "pin"],
] as const)("drives a %s login to an active session", async (scenario, methods, factor) => {
  server.resetHandlers(...createHandlers(origin, scenario));
  const post = (path: string, body?: unknown) =>
    fetch(origin + "/portal/auth/v1" + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
  expect((await post("/login")).status).toBe(403);
  expect(await (await fetch(origin + "/portal/auth/v1/2fa")).json()).toEqual({ methods });
  const body =
    factor === "otp"
      ? { id: (await (await post("/2fa/otp")).json()).id, code: "123456" }
      : { code: "123456" };
  expect((await post(`/2fa/${factor}/verify`, body)).status).toBe(200);
  expect((await fetch(origin + "/portal/auth/v1/me")).status).toBe(200);
  expect((await fetch(origin + "/portal/auth/v1/2fa")).status).toBe(409);
});
it("rejects a factor that was not offered", async () => {
  server.resetHandlers(...createHandlers(origin, "pending-otp"));
  await fetch(origin + "/portal/auth/v1/login", { method: "POST" });
  const response = await fetch(origin + "/portal/auth/v1/2fa/pin/verify", {
    method: "POST",
    body: JSON.stringify({ code: "123456" }),
  });
  expect(response.status).toBe(403);
});
it("models first-login setup: /me lists what is required until PIN and TPIN are set", async () => {
  server.resetHandlers(...createHandlers(origin, "first-login"));
  await fetch(origin + "/portal/auth/v1/login", { method: "POST" });
  const me = async () =>
    (await (await fetch(origin + "/portal/auth/v1/me")).json()) as { required: string[] };
  expect((await me()).required).toEqual(["pin_setup", "tpin_setup"]);
  await fetch(origin + "/portal/auth/v1/pin/setup", {
    method: "POST",
    body: JSON.stringify({ pin: "246810" }),
  });
  expect((await me()).required).toEqual(["tpin_setup"]);
  await fetch(origin + "/portal/auth/v1/tpin/setup", {
    method: "POST",
    body: JSON.stringify({ tpin: "135790" }),
  });
  expect((await me()).required).toEqual([]);
});

it("returns rate limits with Retry-After", async () => {
  server.resetHandlers(...createHandlers(origin, "rate-limit"));
  const response = await fetch(origin + "/portal/auth/v1/captcha");
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("60");
});

it.each([
  ["invalid-credentials", 401, "INVALID_CREDENTIALS"],
  ["captcha-invalid", 422, "CAPTCHA_INVALID"],
  ["server-error", 503, "NOT_READY"],
] as const)("models the %s login failure", async (scenario, status, code) => {
  server.resetHandlers(...createHandlers(origin, scenario));
  const response = await fetch(origin + "/portal/auth/v1/login", { method: "POST" });
  expect(response.status).toBe(status);
  expect((await response.json()).code).toBe(code);
});

it.each([
  ["otp-expired", 422, "OTP_EXPIRED"],
  ["otp-limit", 429, "OTP_LIMIT_REACHED"],
] as const)("models %s during OTP", async (scenario, status, code) => {
  server.resetHandlers(...createHandlers(origin, scenario));
  await fetch(origin + "/portal/auth/v1/login", { method: "POST" });
  // OTP_LIMIT_REACHED now means verify attempts are exhausted; send caps use otp-resend-limit.
  const { id } = await (await fetch(origin + "/portal/auth/v1/2fa/otp", { method: "POST" })).json();
  const response = await fetch(origin + "/portal/auth/v1/2fa/otp/verify", {
    method: "POST",
    body: JSON.stringify({ id, code: "000000" }),
  });
  expect(response.status).toBe(status);
  expect((await response.json()).code).toBe(code);
});

it("issues new OTP challenges, invalidates previous IDs and counts down the sends", async () => {
  server.resetHandlers(...createHandlers(origin, "pending-otp"));
  await fetch(origin + "/portal/auth/v1/login", { method: "POST" });
  const issue = async () =>
    (await fetch(origin + "/portal/auth/v1/2fa/otp", { method: "POST" })).json();
  const verify = (id: string) =>
    fetch(origin + "/portal/auth/v1/2fa/otp/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, code: "123456" }),
    });
  const first = await issue();
  const second = await issue();
  const last = await issue();
  expect(new Set([first.id, second.id, last.id]).size).toBe(3);
  expect([first.sendsLeft, second.sendsLeft, last.sendsLeft]).toEqual([2, 1, 0]);
  expect(last).toMatchObject({ expiresIn: 300, resendIn: null });
  const stale = await verify(first.id);
  expect(stale.status).toBe(422);
  expect(await stale.json()).toMatchObject({ code: "OTP_EXPIRED" });
  expect((await verify(last.id)).status).toBe(200);
  const captchaBody = await (await fetch(origin + "/portal/auth/v1/captcha")).json();
  expect(captchaBody).toMatchObject({ length: 5, expiresIn: 300 });
  expect(captchaBody.image).toMatch(/^data:image\/png;base64,/);
  expect(captchaBody).not.toHaveProperty("challenge");
});
it("models otp-resend-limit as an issue response with no resends left", async () => {
  server.resetHandlers(...createHandlers(origin, "otp-resend-limit"));
  await fetch(origin + "/portal/auth/v1/login", { method: "POST" });
  const response = await fetch(origin + "/portal/auth/v1/2fa/otp", { method: "POST" });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ resendIn: null, sendsLeft: 0 });
});
