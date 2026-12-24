import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import type { ListDmtBeneficiariesApiResponse } from "../src/generated-api";
import { createHandlers } from "../src/mocks";

const origin = "https://api.example.test";
const api = origin + "/portal";
const senderMobile = "9876543210";
const beneficiariesUrl = `${api}/dmt/v1/senders/beneficiaries/lookup`;
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

async function listBeneficiaries() {
  const response = await fetch(beneficiariesUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mobile: senderMobile }),
  });
  expect(response.status).toBe(200);
  return ((await response.json()) as ListDmtBeneficiariesApiResponse).items;
}

it.each([
  [300, "success", true],
  [313, "failed", false],
])(
  "updates the saved verification flag after a %i paise transaction",
  async (amount, state, verified) => {
    server.use(...createHandlers(origin));
    expect((await fetch(api + "/auth/v1/login", { method: "POST" })).status).toBe(200);
    const beneficiaryId = "00000000-0000-4000-8000-000000000301";
    const beneficiary = (await listBeneficiaries()).find(({ id }) => id === beneficiaryId);
    expect(beneficiary?.verified).toBe(false);

    const response = await fetch(api + "/transactions/v1/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": "verify-beneficiary" },
      body: JSON.stringify({
        service: "bc",
        amount,
        tpin: "135790",
        details: { kind: "verify", senderMobile, beneficiaryId },
      }),
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ state });
    const beneficiaries = await listBeneficiaries();
    expect(beneficiaries.find(({ id }) => id === beneficiaryId)).toEqual({
      ...beneficiary,
      verified,
      verifiedName: verified ? beneficiary!.name.toUpperCase() : null,
    });
    const maskedOnly = beneficiaries.find(
      ({ id }) => id === "00000000-0000-4000-8000-000000000302",
    );
    expect(maskedOnly).toMatchObject({ name: "Anita Sample", accountMasked: "XXXXXX4321" });
    expect(maskedOnly).not.toHaveProperty("accountNumber");
  },
);
