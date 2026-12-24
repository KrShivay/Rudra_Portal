import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { createHandlers } from "../src/mocks";

const origin = "https://api.example.test";
const api = origin + "/portal";
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const write = (path: string, body: object, method = "POST", key = crypto.randomUUID()) =>
  fetch(api + path, {
    method,
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify(body),
  });
const pay = (amount: number, details: object) =>
  write("/transactions/v1/transactions", {
    service: "settlement",
    amount,
    details,
    tpin: "135790",
  });

it("verifies, adds and deletes an account with the same guards as the BFF", async () => {
  server.use(...createHandlers(origin));
  expect((await fetch(api + "/settlement/v1/accounts")).status).toBe(401);
  expect((await write("/auth/v1/login", {})).status).toBe(200);
  const account = { accountNumber: "700012340003", ifsc: "FICT0000001" };
  const quote = await write("/settlement/v1/quote", { kind: "verify" });
  expect(quote.status).toBe(200);
  const verification = await pay((await quote.json()).total, { kind: "verify", account });
  expect(verification.status).toBe(201);
  const { id } = await verification.json();
  const detail = await fetch(api + "/transactions/v1/transactions/" + id);
  const { settlementReceipt } = await detail.json();
  expect(settlementReceipt).toMatchObject({
    ...account,
    verifiedName: "Fictional Agent",
    fee: 300,
    gst: 54,
  });
  const added = await write("/settlement/v1/accounts", {
    ...account,
    verificationRef: settlementReceipt.verificationRef,
    holderName: "Fictional Agent",
  });
  expect(added.status).toBe(201);
  const { id: accountId, payoutAllowedAt } = await added.json();
  const blocked = await write("/settlement/v1/quote", {
    kind: "payout",
    accountId,
    amount: 10_000,
    mode: "imps",
  });
  expect(blocked.status).toBe(409);
  expect(await blocked.json()).toMatchObject({
    code: "ACCOUNT_NOT_READY",
    availableAt: payoutAllowedAt,
  });
  const key = crypto.randomUUID();
  expect(
    (await write("/settlement/v1/accounts/" + accountId, { tpin: "654321" }, "DELETE", key)).status,
  ).toBe(422);
  for (let attempt = 0; attempt < 2; attempt++)
    expect(
      (await write("/settlement/v1/accounts/" + accountId, { tpin: "135790" }, "DELETE", key))
        .status,
    ).toBe(204);
  const listed = await fetch(api + "/settlement/v1/accounts");
  expect((await listed.json()).items).toContainEqual(
    expect.objectContaining({ id: accountId, ...account, status: "deleted" }),
  );
});

it("tracks pending payouts, receipts, daily usage and reports", async () => {
  const now = Date.parse("2026-11-19T08:00:00Z");
  const clock = vi.spyOn(Date, "now").mockReturnValue(now);
  server.use(...createHandlers(origin));
  await write("/auth/v1/login", {});
  const listed = await fetch(api + "/settlement/v1/accounts");
  const { items } = await listed.json();
  const account = items.find(
    ({ payoutAllowedAt }: { payoutAllowedAt: string }) => Date.parse(payoutAllowedAt) <= now,
  );
  const quote = await write("/settlement/v1/quote", {
    kind: "payout",
    accountId: account.id,
    amount: 20_011,
    mode: "imps",
  });
  const { quoteRef, total } = await quote.json();
  const details = { kind: "payout", quoteRef, accountId: account.id, mode: "imps" };
  const payout = await pay(total, details);
  expect(payout.status).toBe(201);
  const { id, state } = await payout.json();
  expect(state).toBe("pending");
  expect((await pay(total, details)).status).toBe(422);
  expect((await (await fetch(api + "/settlement/v1/accounts")).json()).limits.dailyUsedPaise).toBe(
    20_011,
  );
  clock.mockReturnValue(now + 2000);
  const settled = await fetch(api + "/transactions/v1/transactions/" + id);
  expect(await settled.json()).toMatchObject({
    state: "success",
    settlementReceipt: {
      mode: "imps",
      amount: 20_011,
      accountNumber: account.accountNumber,
      utr: expect.any(String),
    },
  });
  const report = await fetch(
    api + "/reports/v1/reports?service=settlement&from=2026-11-19&to=2026-11-19",
  );
  expect(await report.json()).toMatchObject({
    items: [{ id, state: "success", fee: 600, gst: 108, amount: 20_011 }],
  });
});
