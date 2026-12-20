import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  cmsBillersSchema,
  cmsDepositionSchema,
  cmsEmployeeSchema,
  cmsHistorySchema,
  cmsPaymentSchema,
  cmsQuoteSchema,
  cmsReferenceSchema,
} from "../../src/core/contract/cms.js";
import { coreProblemSchema, walletSchema } from "../../src/core/contract/schemas.js";
import { simulatorControlPaths } from "../../src/core/contract/simulator-control.js";
import {
  createConformanceHarness,
  envJson,
  envVar,
  externalUrl,
  istDaysAgo,
  istToday,
  missingExternalEnv,
  runtimeAvailable,
  sandboxAgentId,
} from "./harness.js";

describe.skipIf(!runtimeAvailable)("Core CMS conformance", () => {
  const harness = createConformanceHarness({ closeHttpInSuite: true });
  const { call, eventually, json, post, problemCode } = harness;
  const base = (agentId: string) => `/v1/agents/${agentId}/cms`;

  it("lists CMS billers and rejects invalid fetch, history and unknown payment reads", async () => {
    const agent = sandboxAgentId();
    const { body: billers } = await call(`${base(agent)}/billers`, 200, cmsBillersSchema);
    expect(billers.items.length).toBeGreaterThan(0);

    expect(
      await problemCode(
        `${base(agent)}/fetch`,
        404,
        json("POST", { billerId: "unknown_biller_xyz", fields: { mobile: "9000000080" } }),
      ),
    ).toBe("CMS_BILLER_NOT_FOUND");
    expect(
      await problemCode(
        `${base(agent)}/fetch`,
        422,
        json("POST", { billerId: billers.items[0]!.id, fields: {} }),
      ),
    ).toBe("VALIDATION_ERROR");

    const from = istDaysAgo(40);
    const to = istToday();
    expect(
      await problemCode(`${base(agent)}/payments?${new URLSearchParams({ from, to })}`, 422),
    ).toBe("VALIDATION_ERROR");
    expect(
      await problemCode(
        `${base(agent)}/payments?${new URLSearchParams({ from: to, to, cursor: "not-a-uuid" })}`,
        422,
      ),
    ).toBe("VALIDATION_ERROR");
    expect(await problemCode(`${base(agent)}/payments/${randomUUID()}`, 404)).toBe(
      "CMS_PAYMENT_NOT_FOUND",
    );
  });

  it.skipIf(missingExternalEnv("CORE_CONTRACT_CMS_BILLER", "CORE_CONTRACT_CMS_FIELDS"))(
    "fetches, quotes, pays idempotently, enforces ownership and paginates (external requires CORE_CONTRACT_CMS_BILLER & CORE_CONTRACT_CMS_FIELDS)",
    async () => {
      const agent = sandboxAgentId();
      const other = randomUUID();
      const billerId = envVar("CORE_CONTRACT_CMS_BILLER") ?? "company";
      const fields = envJson<Record<string, string>>("CORE_CONTRACT_CMS_FIELDS", {
        mobile: "9000000080",
      });

      const fetchRef = async () =>
        (
          await call(
            `${base(agent)}/fetch`,
            200,
            cmsReferenceSchema,
            json("POST", { billerId, fields }),
          )
        ).body;
      const fetched = await fetchRef();
      const amount =
        fetched.amountRule.kind === "fixed"
          ? fetched.amountRule.amount
          : Math.min(Math.max(fetched.amountRule.minAmount, 15_000), fetched.amountRule.maxAmount);
      const invalidAmount =
        fetched.amountRule.kind === "fixed"
          ? fetched.amountRule.amount + 1
          : fetched.amountRule.minAmount > 1
            ? fetched.amountRule.minAmount - 1
            : fetched.amountRule.maxAmount + 1;

      expect(
        await problemCode(
          `${base(other)}/quote`,
          422,
          json("POST", { fetchRef: fetched.fetchRef, amount }),
        ),
      ).toBe("QUOTE_INVALID");
      expect(
        await problemCode(
          `${base(agent)}/quote`,
          422,
          json("POST", { fetchRef: fetched.fetchRef, amount: invalidAmount }),
        ),
      ).toBe("CMS_AMOUNT_MISMATCH");

      const { body: quote } = await call(
        `${base(agent)}/quote`,
        200,
        cmsQuoteSchema,
        json("POST", { fetchRef: fetched.fetchRef, amount }),
      );
      expect(quote.total).toBe(quote.amount + quote.fee);

      const intent = {
        clientRef: randomUUID(),
        fetchRef: fetched.fetchRef,
        amount: quote.amount,
        expectedTotal: quote.total,
      };
      expect(await problemCode(`${base(agent)}/payments`, 422, post(intent, randomUUID()))).toBe(
        "VALIDATION_ERROR",
      );

      const created = (await call(`${base(agent)}/payments`, 201, cmsPaymentSchema, post(intent)))
        .body;
      const settled =
        created.status === "pending"
          ? await eventually(
              async (signal) =>
                (
                  await call(`${base(agent)}/payments/${created.id}`, 200, cmsPaymentSchema, {
                    signal,
                  })
                ).body,
              (item) => item.status !== "pending",
            )
          : created;
      expect(["success", "failed"]).toContain(settled.status);

      const replayed = (await call(`${base(agent)}/payments`, 200, cmsPaymentSchema, post(intent)))
        .body;
      expect(replayed.id).toBe(settled.id);
      expect(
        await problemCode(
          `${base(agent)}/payments`,
          409,
          post({ ...intent, expectedTotal: quote.total + 1 }),
        ),
      ).toBe("IDEMPOTENCY_CONFLICT");

      expect(await problemCode(`${base(other)}/payments/${settled.id}`, 404)).toBe(
        "CMS_PAYMENT_NOT_FOUND",
      );

      if (fetched.amountRule.kind === "range") {
        const secondFetch = await fetchRef();
        const secondQuote = (
          await call(
            `${base(agent)}/quote`,
            200,
            cmsQuoteSchema,
            json("POST", { fetchRef: secondFetch.fetchRef, amount }),
          )
        ).body;
        await call(
          `${base(agent)}/payments`,
          201,
          cmsPaymentSchema,
          post({
            clientRef: randomUUID(),
            fetchRef: secondFetch.fetchRef,
            amount: secondQuote.amount,
            expectedTotal: secondQuote.total,
          }),
        );
      }

      const day = istToday();
      const firstPage = (
        await call(
          `${base(agent)}/payments?${new URLSearchParams({ from: day, to: day, limit: "1" })}`,
          200,
          cmsHistorySchema,
        )
      ).body;
      // History is success-only.
      if (settled.status === "success") expect(firstPage.items.length).toBeGreaterThan(0);
      expect(firstPage.items.every((item) => item.status === "success")).toBe(true);
      if (firstPage.nextCursor) {
        const secondPage = (
          await call(
            `${base(agent)}/payments?${new URLSearchParams({
              from: day,
              to: day,
              limit: "1",
              cursor: firstPage.nextCursor,
            })}`,
            200,
            cmsHistorySchema,
          )
        ).body;
        expect(secondPage.items[0]?.id).not.toBe(firstPage.items[0]?.id);
      }
    },
  );

  describe.skipIf(Boolean(externalUrl))("CMS (simulator fixtures)", () => {
    it("issues an employee challenge and includes settled cash pickup in CMS history", async () => {
      const agent = randomUUID();
      const url = base(agent);
      const clientRef = randomUUID();
      await call(
        simulatorControlPaths.wallets,
        200,
        walletSchema,
        json("POST", { agentId: agent, balance: 500_000 }),
      );
      expect(
        (await call(`${url}/employees/1234567`, 200, cmsEmployeeSchema)).body.maskedMobile,
      ).toMatch(/^\*{6}\d{4}$/);
      const input = { employeeCode: "1234567", rupees: 1000, expectedTotal: 100_000, clientRef };
      const { body: pending } = await call(
        `${url}/depositions`,
        201,
        cmsDepositionSchema,
        post(input),
      );
      expect(pending.kind).toBe("cash_pickup");
      expect(pending.challenge?.attemptsLeft).toBe(3);
      const result = await call(
        `${url}/depositions/${pending.id}/verify`,
        200,
        cmsDepositionSchema,
        json("POST", {
          challengeId: pending.challenge!.challengeId,
          attemptsLeft: 3,
          otp: "123456",
        }),
      );
      expect(result.body.status).toBe("success");
      const date = istToday();
      const { body } = await call(`${url}/payments?from=${date}&to=${date}`, 200, cmsHistorySchema);
      expect(body.items).toContainEqual(
        expect.objectContaining({ id: pending.id, kind: "cash_pickup" }),
      );
    });

    const fetchLoan = (agentId: string, loanRef: string) =>
      call(
        `${base(agentId)}/fetch`,
        200,
        cmsReferenceSchema,
        json("POST", { billerId: "loan", fields: { loan_ref: loanRef, mobile: "9000000000" } }),
      );

    it("holds and settles pending loan collections, enforces fixed-due lock and deterministic declines", async () => {
      const agent = randomUUID();
      const other = randomUUID();
      await call(
        simulatorControlPaths.wallets,
        200,
        walletSchema,
        json("POST", { agentId: agent, balance: 500_000 }),
      );

      const pendingRef = (await fetchLoan(agent, "1234567802")).body.fetchRef;
      const pendingIntent = {
        clientRef: randomUUID(),
        fetchRef: pendingRef,
        amount: 125_000,
        expectedTotal: 125_500,
      };
      const pending = (
        await call(`${base(agent)}/payments`, 201, cmsPaymentSchema, post(pendingIntent))
      ).body;
      expect(pending.status).toBe("pending");
      expect((await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body).toMatchObject({
        balance: 500_000,
        held: 125_500,
      });
      expect(
        await problemCode(
          `${base(agent)}/payments`,
          409,
          post({ ...pendingIntent, clientRef: randomUUID() }),
        ),
      ).toBe("CMS_PAYMENT_IN_PROGRESS");

      const paid = await eventually(
        async (signal) =>
          (await call(`${base(agent)}/payments/${pending.id}`, 200, cmsPaymentSchema, { signal }))
            .body,
        (item) => item.status === "success",
      );
      expect(paid.providerRef).toBeTruthy();
      expect((await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body).toMatchObject({
        balance: 374_500,
        held: 0,
      });
      expect(
        await problemCode(
          `${base(other)}/fetch`,
          409,
          json("POST", {
            billerId: "loan",
            fields: { loan_ref: "1234567802", mobile: "9000000000" },
          }),
        ),
      ).toBe("CMS_ALREADY_PAID");

      expect(
        await problemCode(
          `${base(agent)}/fetch`,
          404,
          json("POST", {
            billerId: "loan",
            fields: { loan_ref: "1234567803", mobile: "9000000000" },
          }),
        ),
      ).toBe("CMS_REFERENCE_NOT_FOUND");

      const mismatchRef = (await fetchLoan(agent, "1234567804")).body.fetchRef;
      expect(
        await problemCode(
          `${base(agent)}/quote`,
          422,
          json("POST", { fetchRef: mismatchRef, amount: 125_000 }),
        ),
      ).toBe("CMS_AMOUNT_MISMATCH");

      const declineRef = (await fetchLoan(agent, "1234567801")).body.fetchRef;
      const declined = (
        await call(
          `${base(agent)}/payments`,
          201,
          cmsPaymentSchema,
          post({
            clientRef: randomUUID(),
            fetchRef: declineRef,
            amount: 125_000,
            expectedTotal: 125_500,
          }),
        )
      ).body;
      expect(declined).toMatchObject({ status: "failed", reason: "PARTNER_DECLINED" });

      const poor = randomUUID();
      await call(
        simulatorControlPaths.wallets,
        200,
        walletSchema,
        json("POST", { agentId: poor, balance: 100 }),
      );
      const poorRef = (await fetchLoan(poor, "1234567805")).body.fetchRef;
      const insufficient = (
        await call(
          `${base(poor)}/payments`,
          201,
          cmsPaymentSchema,
          post({
            clientRef: randomUUID(),
            fetchRef: poorRef,
            amount: 125_000,
            expectedTotal: 125_500,
          }),
        )
      ).body;
      expect(insufficient).toMatchObject({ status: "failed", reason: "INSUFFICIENT_BALANCE" });
      expect(
        (await call(`${base(agent)}/payments/${pending.id}`, 200, cmsPaymentSchema)).body.id,
      ).toBe(pending.id);
      expect(
        (await call(`${base(poor)}/payments/${pending.id}`, 404, coreProblemSchema)).body.code,
      ).toBe("CMS_PAYMENT_NOT_FOUND");
    });
  });
});
