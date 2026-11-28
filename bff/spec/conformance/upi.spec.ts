import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { walletSchema } from "../../src/core/contract/schemas.js";
import { simulatorControlPaths } from "../../src/core/contract/simulator-control.js";
import {
  upiCollectionPageSchema,
  upiCollectionSchema,
  upiLimitsSchema,
  upiQuoteSchema,
} from "../../src/core/contract/upi.js";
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

describe.skipIf(!runtimeAvailable)("Core UPI conformance", () => {
  const harness = createConformanceHarness({ closeHttpInSuite: true });
  const { call, control, eventually, json, post, problemCode } = harness;
  const base = (agentId: string) => `/v1/agents/${agentId}/upi`;

  it("reads UPI limits and rejects invalid quotes, queries and missing collections", async () => {
    const agent = sandboxAgentId();
    const { body: limits } = await call(`${base(agent)}/limits`, 200, upiLimitsSchema);
    expect(limits.minAmount).toBeLessThanOrEqual(limits.maxAmount);
    expect(limits.quickAmounts.length).toBeGreaterThan(0);

    expect(
      await problemCode(
        `${base(agent)}/quote`,
        422,
        json("POST", { amount: Math.max(1, limits.minAmount - 1), customerMobile: "9876543210" }),
      ),
    ).toBe("AMOUNT_OUT_OF_RANGE");
    expect(
      await problemCode(
        `${base(agent)}/quote`,
        422,
        json("POST", { amount: limits.minAmount, customerMobile: "7777777777" }),
      ),
    ).toBe("UPI_MOBILE_INVALID");
    expect(
      await problemCode(
        `${base(agent)}/quote`,
        422,
        json("POST", { amount: limits.minAmount, customerMobile: "123" }),
      ),
    ).toBe("VALIDATION_ERROR");

    const from = istDaysAgo(40);
    const to = istToday();
    expect(
      await problemCode(`${base(agent)}/collections?${new URLSearchParams({ from, to })}`, 422),
    ).toBe("VALIDATION_ERROR");
    expect(
      await problemCode(
        `${base(agent)}/collections?${new URLSearchParams({ from: to, to, cursor: "bad" })}`,
        422,
      ),
    ).toBe("VALIDATION_ERROR");
    expect(await problemCode(`${base(agent)}/collections/${randomUUID()}`, 404)).toBe(
      "UPI_COLLECTION_NOT_FOUND",
    );
  });

  it.skipIf(missingExternalEnv("CORE_CONTRACT_UPI_MOBILE"))(
    "quotes, creates idempotently, cancels idempotently, enforces ownership and paginates (external requires CORE_CONTRACT_UPI_MOBILE)",
    async () => {
      const agent = sandboxAgentId();
      const other = randomUUID();
      const customerMobile = envVar("CORE_CONTRACT_UPI_MOBILE") ?? "9876543210";
      const limits = (await call(`${base(agent)}/limits`, 200, upiLimitsSchema)).body;

      const quote = (
        await call(
          `${base(agent)}/quote`,
          200,
          upiQuoteSchema,
          json("POST", { amount: limits.minAmount, customerMobile }),
        )
      ).body;
      expect(quote.payable).toBe(quote.amount + quote.fee);
      expect(quote.walletCredit).toBe(quote.payable + quote.commission);

      const intent = {
        clientRef: randomUUID(),
        amount: quote.amount,
        payable: quote.payable,
        customerMobile,
        consent: true as const,
      };
      expect(await problemCode(`${base(agent)}/collections`, 422, post(intent, randomUUID()))).toBe(
        "VALIDATION_ERROR",
      );
      expect(
        await problemCode(
          `${base(agent)}/collections`,
          422,
          post({ ...intent, clientRef: randomUUID(), payable: quote.payable + 1 }),
        ),
      ).toBe("QUOTE_INVALID");

      const created = (
        await call(`${base(agent)}/collections`, 201, upiCollectionSchema, post(intent))
      ).body;
      expect(created.status).toBe("pending");
      const replayed = (
        await call(`${base(agent)}/collections`, 200, upiCollectionSchema, post(intent))
      ).body;
      expect(replayed.id).toBe(created.id);
      expect(
        await problemCode(
          `${base(agent)}/collections`,
          409,
          post({ ...intent, payable: quote.payable + 100 }),
        ),
      ).toBe("IDEMPOTENCY_CONFLICT");
      expect(
        await problemCode(
          `${base(agent)}/collections`,
          409,
          post({ ...intent, clientRef: randomUUID() }),
        ),
      ).toBe("UPI_DUPLICATE_COLLECTION");

      expect(
        (await call(`${base(agent)}/collections/${created.id}`, 200, upiCollectionSchema)).body.id,
      ).toBe(created.id);
      expect(await problemCode(`${base(other)}/collections/${created.id}`, 404)).toBe(
        "UPI_COLLECTION_NOT_FOUND",
      );
      expect(
        await problemCode(`${base(other)}/collections/${created.id}/cancel`, 404, {
          method: "POST",
        }),
      ).toBe("UPI_COLLECTION_NOT_FOUND");

      const cancelled = (
        await call(`${base(agent)}/collections/${created.id}/cancel`, 200, upiCollectionSchema, {
          method: "POST",
        })
      ).body;
      expect(cancelled).toMatchObject({ status: "cancelled", reason: { code: "CANCELLED" } });
      expect(
        (
          await call(`${base(agent)}/collections/${created.id}/cancel`, 200, upiCollectionSchema, {
            method: "POST",
          })
        ).body.status,
      ).toBe("cancelled");

      const secondAmount =
        limits.quickAmounts.find((amt) => amt !== limits.minAmount && amt <= limits.maxAmount) ??
        Math.min(limits.maxAmount, limits.minAmount + limits.step);
      const secondQuote = (
        await call(
          `${base(agent)}/quote`,
          200,
          upiQuoteSchema,
          json("POST", { amount: secondAmount, customerMobile }),
        )
      ).body;
      const second = (
        await call(
          `${base(agent)}/collections`,
          201,
          upiCollectionSchema,
          post({
            clientRef: randomUUID(),
            amount: secondQuote.amount,
            payable: secondQuote.payable,
            customerMobile,
            consent: true as const,
          }),
        )
      ).body;
      await call(`${base(agent)}/collections/${second.id}/cancel`, 200, upiCollectionSchema, {
        method: "POST",
      });

      const day = istToday();
      const page1 = (
        await call(
          `${base(agent)}/collections?${new URLSearchParams({ from: day, to: day, limit: "1" })}`,
          200,
          upiCollectionPageSchema,
        )
      ).body;
      expect(page1.items).toHaveLength(1);
      expect(page1.nextCursor).not.toBeNull();
      const page2 = (
        await call(
          `${base(agent)}/collections?${new URLSearchParams({
            from: day,
            to: day,
            limit: "1",
            cursor: page1.nextCursor!,
          })}`,
          200,
          upiCollectionPageSchema,
        )
      ).body;
      expect(page2.items).toHaveLength(1);
      expect(page2.items[0]!.id).not.toBe(page1.items[0]!.id);
    },
  );

  describe.skipIf(Boolean(externalUrl))("UPI (simulator fixtures)", () => {
    it("pays on trigger, handles fail/expire/late outcomes and disabled state", async () => {
      const agent = randomUUID();
      await call(
        simulatorControlPaths.wallets,
        200,
        walletSchema,
        json("POST", { agentId: agent, balance: 1_000_000 }),
      );
      const collection = (
        await call(
          `${base(agent)}/collections`,
          201,
          upiCollectionSchema,
          post({
            clientRef: randomUUID(),
            amount: 50_000,
            payable: 50_250,
            customerMobile: "9876543210",
            consent: true,
          }),
        )
      ).body;
      await control(simulatorControlPaths.upiPay, { agentId: agent, id: collection.id });
      const paid = (
        await call(`${base(agent)}/collections/${collection.id}`, 200, upiCollectionSchema)
      ).body;
      expect(paid).toMatchObject({ status: "success", walletCredit: 50_400 });
      expect((await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body.balance).toBe(
        1_050_400,
      );
      expect(
        await problemCode(`${base(agent)}/collections/${collection.id}/cancel`, 409, {
          method: "POST",
        }),
      ).toBe("UPI_STATE_INVALID");

      await control(simulatorControlPaths.upiScenario, {
        agentId: agent,
        scenario: "expire",
        validitySeconds: 1,
      });
      const expiring = (
        await call(
          `${base(agent)}/collections`,
          201,
          upiCollectionSchema,
          post({
            clientRef: randomUUID(),
            amount: 50_000,
            payable: 50_250,
            customerMobile: "9876543200",
            consent: true,
          }),
        )
      ).body;
      const expired = await eventually(
        async (signal) =>
          (
            await call(`${base(agent)}/collections/${expiring.id}`, 200, upiCollectionSchema, {
              signal,
            })
          ).body,
        (item) => item.status === "expired",
      );
      expect(expired.reason?.code).toBe("QR_EXPIRED");
      expect(
        await problemCode(`${base(agent)}/collections/${expiring.id}/cancel`, 409, {
          method: "POST",
        }),
      ).toBe("UPI_QR_EXPIRED");

      await control(simulatorControlPaths.upiScenario, { agentId: agent, scenario: "disabled" });
      expect(await problemCode(`${base(agent)}/limits`, 403)).toBe("UPI_SERVICE_DISABLED");
      await control(simulatorControlPaths.upiScenario, { agentId: agent, scenario: "default" });
    });
  });
});
