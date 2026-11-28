import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  insuranceRenewalsSchema,
  licHistorySchema,
  licPaymentSchema,
  licPolicySchema,
  licQuoteSchema,
} from "../../src/core/contract/insurance.js";
import { walletSchema } from "../../src/core/contract/schemas.js";
import { simulatorControlPaths } from "../../src/core/contract/simulator-control.js";
import {
  createConformanceHarness,
  envVar,
  externalUrl,
  istDaysAgo,
  istToday,
  missingExternalEnv,
  runtimeAvailable,
  sandboxAgentId,
} from "./harness.js";

describe.skipIf(!runtimeAvailable)("Core Insurance conformance", () => {
  const harness = createConformanceHarness({ closeHttpInSuite: true });
  const { call, eventually, json, post, problemCode } = harness;
  const base = (agentId: string) => `/v1/agents/${agentId}/insurance`;

  it("searches insurance renewals with filters and cursor pagination and rejects invalid inputs", async () => {
    const agent = sandboxAgentId();
    const first = (
      await call(
        `${base(agent)}/renewals/search`,
        200,
        insuranceRenewalsSchema,
        json("POST", { limit: 2 }),
      )
    ).body;
    expect(first.items.length).toBeLessThanOrEqual(2);
    if (first.nextCursor) {
      const second = (
        await call(
          `${base(agent)}/renewals/search`,
          200,
          insuranceRenewalsSchema,
          json("POST", { limit: 2, cursor: first.nextCursor }),
        )
      ).body;
      expect(second.items.some(({ id }) => first.items.some((item) => item.id === id))).toBe(false);
    }

    const due = (
      await call(
        `${base(agent)}/renewals/search`,
        200,
        insuranceRenewalsSchema,
        json("POST", { status: "due" }),
      )
    ).body;
    expect(due.items.every(({ status }) => status === "due")).toBe(true);

    expect(
      await problemCode(
        `${base(agent)}/renewals/search`,
        422,
        json("POST", { cursor: randomUUID() }),
      ),
    ).toBe("VALIDATION_ERROR");
    expect(
      await problemCode(
        `${base(agent)}/lic/fetch`,
        422,
        json("POST", { policyNumber: "abc", email: "bad", dateOfBirth: "1980-01-01" }),
      ),
    ).toBe("VALIDATION_ERROR");

    const from = istDaysAgo(40);
    const to = istToday();
    expect(
      await problemCode(`${base(agent)}/lic/payments?${new URLSearchParams({ from, to })}`, 422),
    ).toBe("VALIDATION_ERROR");
    expect(await problemCode(`${base(agent)}/lic/payments/${randomUUID()}`, 404)).toBe(
      "LIC_PAYMENT_NOT_FOUND",
    );
  });

  it.skipIf(
    missingExternalEnv(
      "CORE_CONTRACT_LIC_POLICY",
      "CORE_CONTRACT_LIC_EMAIL",
      "CORE_CONTRACT_LIC_DOB",
    ),
  )(
    "fetches an LIC policy, quotes, pays idempotently and enforces ownership (external requires CORE_CONTRACT_LIC_POLICY, CORE_CONTRACT_LIC_EMAIL, CORE_CONTRACT_LIC_DOB)",
    async () => {
      const agent = sandboxAgentId();
      const other = randomUUID();
      const policyNumber =
        envVar("CORE_CONTRACT_LIC_POLICY") ?? `${String(Date.now()).slice(-8)}00`;
      const email = envVar("CORE_CONTRACT_LIC_EMAIL") ?? "customer@example.test";
      const dateOfBirth = envVar("CORE_CONTRACT_LIC_DOB") ?? "1980-01-01";

      const policy = (
        await call(
          `${base(agent)}/lic/fetch`,
          200,
          licPolicySchema,
          json("POST", { policyNumber, email, dateOfBirth }),
        )
      ).body;

      expect(
        await problemCode(
          `${base(other)}/lic/quote`,
          422,
          json("POST", { fetchRef: policy.fetchRef }),
        ),
      ).toBe("QUOTE_INVALID");

      const quote = (
        await call(
          `${base(agent)}/lic/quote`,
          200,
          licQuoteSchema,
          json("POST", { fetchRef: policy.fetchRef }),
        )
      ).body;
      expect(quote.total).toBe(quote.amount + quote.fee);

      const intent = {
        clientRef: randomUUID(),
        fetchRef: policy.fetchRef,
        expectedTotal: quote.total,
      };
      expect(
        await problemCode(`${base(agent)}/lic/payments`, 422, post(intent, randomUUID())),
      ).toBe("VALIDATION_ERROR");

      const created = (
        await call(`${base(agent)}/lic/payments`, 201, licPaymentSchema, post(intent))
      ).body;
      const settled =
        created.status === "pending"
          ? await eventually(
              async (signal) =>
                (
                  await call(`${base(agent)}/lic/payments/${created.id}`, 200, licPaymentSchema, {
                    signal,
                  })
                ).body,
              (item) => item.status !== "pending",
            )
          : created;
      expect(["success", "failed"]).toContain(settled.status);

      const replayed = (
        await call(`${base(agent)}/lic/payments`, 200, licPaymentSchema, post(intent))
      ).body;
      expect(replayed.id).toBe(settled.id);
      expect(
        await problemCode(
          `${base(agent)}/lic/payments`,
          409,
          post({ ...intent, expectedTotal: quote.total + 1 }),
        ),
      ).toBe("IDEMPOTENCY_CONFLICT");

      expect(await problemCode(`${base(other)}/lic/payments/${settled.id}`, 404)).toBe(
        "LIC_PAYMENT_NOT_FOUND",
      );
      const day = istToday();
      const history = (
        await call(
          `${base(agent)}/lic/payments?${new URLSearchParams({ from: day, to: day })}`,
          200,
          licHistorySchema,
        )
      ).body;
      expect(history.items.some((item) => item.id === settled.id)).toBe(true);
    },
  );

  describe.skipIf(Boolean(externalUrl))("Insurance (simulator fixtures)", () => {
    const fetchPolicy = (agentId: string, policyNumber: string) =>
      call(
        `${base(agentId)}/lic/fetch`,
        200,
        licPolicySchema,
        json("POST", {
          policyNumber,
          email: "customer@example.test",
          dateOfBirth: "1980-01-01",
        }),
      );

    it("holds and debits pending LIC payments, handles declines/already-paid/insufficient balance, and paginates", async () => {
      const agent = randomUUID();
      const other = randomUUID();
      await call(
        simulatorControlPaths.wallets,
        200,
        walletSchema,
        json("POST", { agentId: agent, balance: 500_000 }),
      );

      expect(
        await problemCode(
          `${base(agent)}/lic/fetch`,
          404,
          json("POST", {
            policyNumber: "1234567803",
            email: "customer@example.test",
            dateOfBirth: "1980-01-01",
          }),
        ),
      ).toBe("LIC_POLICY_NOT_FOUND");
      expect(
        await problemCode(
          `${base(agent)}/lic/fetch`,
          409,
          json("POST", {
            policyNumber: "1234567804",
            email: "customer@example.test",
            dateOfBirth: "1980-01-01",
          }),
        ),
      ).toBe("LIC_ALREADY_PAID");

      const pendingPolicy = (await fetchPolicy(agent, "1234567802")).body;
      const pendingIntent = {
        clientRef: randomUUID(),
        fetchRef: pendingPolicy.fetchRef,
        expectedTotal: 125_500,
      };
      const pending = (
        await call(`${base(agent)}/lic/payments`, 201, licPaymentSchema, post(pendingIntent))
      ).body;
      expect(pending.status).toBe("pending");
      expect((await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body).toMatchObject({
        balance: 500_000,
        held: 125_500,
      });
      expect(
        await problemCode(
          `${base(agent)}/lic/payments`,
          409,
          post({ ...pendingIntent, clientRef: randomUUID() }),
        ),
      ).toBe("LIC_PAYMENT_IN_PROGRESS");

      const settled = await eventually(
        async (signal) =>
          (
            await call(`${base(agent)}/lic/payments/${pending.id}`, 200, licPaymentSchema, {
              signal,
            })
          ).body,
        (item) => item.status === "success",
      );
      expect(settled.providerRef).toBeTruthy();
      expect((await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body).toMatchObject({
        balance: 374_500,
        held: 0,
      });
      expect(
        await problemCode(
          `${base(other)}/lic/fetch`,
          409,
          json("POST", {
            policyNumber: "1234567802",
            email: "customer@example.test",
            dateOfBirth: "1980-01-01",
          }),
        ),
      ).toBe("LIC_ALREADY_PAID");

      const declinedPolicy = (await fetchPolicy(agent, "1234567801")).body;
      const declined = (
        await call(
          `${base(agent)}/lic/payments`,
          201,
          licPaymentSchema,
          post({
            clientRef: randomUUID(),
            fetchRef: declinedPolicy.fetchRef,
            expectedTotal: 125_500,
          }),
        )
      ).body;
      expect(declined).toMatchObject({ status: "failed", reason: "PARTNER_DECLINED" });

      const day = istToday();
      const firstPage = (
        await call(
          `${base(agent)}/lic/payments?${new URLSearchParams({ from: day, to: day, limit: "1" })}`,
          200,
          licHistorySchema,
        )
      ).body;
      expect(firstPage.items).toHaveLength(1);
      expect(firstPage.nextCursor).not.toBeNull();
      const secondPage = (
        await call(
          `${base(agent)}/lic/payments?${new URLSearchParams({
            from: day,
            to: day,
            limit: "1",
            cursor: firstPage.nextCursor!,
          })}`,
          200,
          licHistorySchema,
        )
      ).body;
      expect(secondPage.items).toHaveLength(1);
      expect(secondPage.items[0]!.id).not.toBe(firstPage.items[0]!.id);
      expect(secondPage.nextCursor).toBeNull();

      const poor = randomUUID();
      await call(
        simulatorControlPaths.wallets,
        200,
        walletSchema,
        json("POST", { agentId: poor, balance: 100 }),
      );
      const poorPolicy = (await fetchPolicy(poor, "1234567805")).body;
      const insufficient = (
        await call(
          `${base(poor)}/lic/payments`,
          201,
          licPaymentSchema,
          post({ clientRef: randomUUID(), fetchRef: poorPolicy.fetchRef, expectedTotal: 125_500 }),
        )
      ).body;
      expect(insufficient).toMatchObject({ status: "failed", reason: "INSUFFICIENT_BALANCE" });
    });
  });
});
