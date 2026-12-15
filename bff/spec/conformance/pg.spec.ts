import { pgTransferOperations } from "../../src/core/contract/pg-transfers.js";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  pgAccountSchema,
  pgBankVerificationSchema,
  pgCustomerSchema,
  pgIfscSchemaResponse,
  pgKycSessionSchema,
  pgOtpChallengeSchema,
  pgOtpResultSchema,
  pgReportCatalogueSchema,
  pgReportDataSchema,
  pgReportExportSchema,
  pgSettlementQuoteSchema,
  pgSettlementSchema,
  pgStatsSchema,
  pgWalletSchema,
  pgAccountsSchema,
  pgCardSchema,
  pgConfigSchema,
  pgHistorySchema,
  pgPaymentSchema,
  pgQuoteSchema,
  pgSessionSchema,
} from "../../src/core/contract/pg.js";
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

describe.skipIf(!runtimeAvailable)("Core PG conformance", () => {
  const harness = createConformanceHarness({ closeHttpInSuite: true });
  const { call, json, post, problemCode, raw } = harness;
  const base = (agentId: string) => `/v1/agents/${agentId}/pg`;
  const payerMobile = envVar("CORE_CONTRACT_PG_CUSTOMER_MOBILE") ?? "9000000123";
  const returnUrl = envVar("CORE_CONTRACT_PG_RETURN_URL") ?? "https://portal.example/pg/return";

  it("drives PG transfer limits from config and validates top-up idempotency and ownership", async () => {
    const agent = sandboxAgentId();
    const path = base(agent);
    const operations = pgTransferOperations;
    const { body: limits } = await call(
      path + "/transfer-config",
      200,
      operations.getPgTransferConfig.responses[200],
    );
    expect(limits.imps.dailyLimit).toBeGreaterThanOrEqual(limits.imps.minAmount);
    expect(limits.intra.fixedBasisPoints).toBeGreaterThanOrEqual(0);
    expect(limits.topUp.step).toBeGreaterThan(0);
    const amount = Math.ceil(limits.topUp.minAmount / limits.topUp.step) * limits.topUp.step;
    expect(amount).toBeLessThanOrEqual(limits.topUp.maxAmount);

    expect(
      await problemCode(
        path + "/add-funds/sessions",
        422,
        post({ clientRef: randomUUID(), amount: limits.topUp.maxAmount + 1, returnUrl }),
      ),
    ).toBe("AMOUNT_OUT_OF_RANGE");
    const input = { clientRef: randomUUID(), amount, returnUrl };
    const status = operations.createPgTopUp.responses[200];
    const { body: checkout } = await call(path + "/add-funds/sessions", 201, status, post(input));
    expect(checkout.status).toBe("pending");
    expect(checkout.redirectUrl).toBeTruthy();
    const { body: replay } = await call(path + "/add-funds/sessions", 200, status, post(input));
    expect(replay.id).toBe(checkout.id);
    expect(
      await problemCode(
        path + "/add-funds/sessions",
        409,
        post({ ...input, amount: amount + limits.topUp.step }),
      ),
    ).toBe("IDEMPOTENCY_CONFLICT");
    await call(path + "/add-funds/sessions/" + checkout.id, 200, status);
    expect(await problemCode(base(randomUUID()) + "/add-funds/sessions/" + checkout.id, 404)).toBe(
      "PG_PAYMENT_NOT_FOUND",
    );
    await call(path + "/imps/banks", 200, operations.listPgImpsBanks.responses[200]);
    await call(
      path + "/imps/transfers?service=VENDOR_TRANSFER",
      200,
      operations.listPgImpsTransfers.responses[200],
    );
    await call(path + "/inter-ft/agents", 200, operations.listPgInterAgents.responses[200]);
    expect(
      await problemCode(
        path + "/imps/senders/lookup",
        422,
        json("POST", { service: "SENDER_TRANSFER", mobile: "123" }),
      ),
    ).toBe("VALIDATION_ERROR");
  });

  it("reads PG config, quotes net banking, and rejects invalid inputs and unknown resources", async () => {
    const agent = sandboxAgentId();
    const { body: config } = await call(`${base(agent)}/config`, 200, pgConfigSchema);
    expect(config.minAmount).toBeLessThanOrEqual(config.maxAmount);
    expect(config.feeSlabs.length).toBeGreaterThan(0);

    const { body: quote } = await call(
      `${base(agent)}/quote`,
      200,
      pgQuoteSchema,
      json("POST", { method: "net_banking", amount: config.minAmount }),
    );
    expect(quote).toMatchObject({
      method: "net_banking",
      amount: config.minAmount,
      card: null,
      settlementAmount: config.minAmount - quote.fee,
    });

    expect(await problemCode(`${base(agent)}/bin`, 422, json("POST", { bin: "12" }))).toBe(
      "VALIDATION_ERROR",
    );
    expect(
      await problemCode(
        `${base(agent)}/quote`,
        422,
        json("POST", { method: "net_banking", amount: 0 }),
      ),
    ).toBe("VALIDATION_ERROR");

    const from = istDaysAgo(40);
    const to = istToday();
    expect(
      await problemCode(`${base(agent)}/payments?${new URLSearchParams({ from, to })}`, 422),
    ).toBe("VALIDATION_ERROR");
    expect(
      await problemCode(
        `${base(agent)}/payments?${new URLSearchParams({ from: to, to, cursor: "bad" })}`,
        422,
      ),
    ).toBe("VALIDATION_ERROR");
    expect(await problemCode(`${base(agent)}/payments/${randomUUID()}`, 404)).toBe(
      "PG_PAYMENT_NOT_FOUND",
    );
    expect(
      await problemCode(
        `${base(agent)}/accounts/${randomUUID()}/status`,
        404,
        json("PUT", { status: "active" }),
      ),
    ).toBe("PG_ACCOUNT_NOT_FOUND");
  });

  it.skipIf(missingExternalEnv("CORE_CONTRACT_PG_BIN"))(
    "looks up card BIN and quotes a card fee (external requires CORE_CONTRACT_PG_BIN)",
    async () => {
      const agent = sandboxAgentId();
      const bin = envVar("CORE_CONTRACT_PG_BIN") ?? "400000";
      const config = (await call(`${base(agent)}/config`, 200, pgConfigSchema)).body;
      const card = (await call(`${base(agent)}/bin`, 200, pgCardSchema, json("POST", { bin })))
        .body;
      expect(["debit", "credit"]).toContain(card.type);

      const quote = (
        await call(
          `${base(agent)}/quote`,
          200,
          pgQuoteSchema,
          json("POST", { method: "card", amount: config.minAmount, bin }),
        )
      ).body;
      expect(quote).toMatchObject({
        method: "card",
        amount: config.minAmount,
        card,
        settlementAmount: config.minAmount - quote.fee,
      });
    },
  );

  it("creates net banking and card sessions idempotently, enforces ownership and paginates payments", async () => {
    const agent = sandboxAgentId();
    const other = randomUUID();
    const config = (await call(`${base(agent)}/config`, 200, pgConfigSchema)).body;
    const category = config.categories[0]!;
    const netQuote = (
      await call(
        `${base(agent)}/quote`,
        200,
        pgQuoteSchema,
        json("POST", { method: "net_banking", amount: category.minAmount, category: category.id }),
      )
    ).body;

    const netPayload = {
      clientRef: randomUUID(),
      category: category.id,
      customerMobile: payerMobile,
      mode: "settle_later" as const,
      method: "net_banking" as const,
      amount: netQuote.amount,
      expectedFee: netQuote.fee,
      accountId: null,
      returnUrl,
    };
    expect(await problemCode(`${base(agent)}/sessions`, 422, post(netPayload, randomUUID()))).toBe(
      "VALIDATION_ERROR",
    );
    expect(
      await problemCode(
        `${base(agent)}/sessions`,
        422,
        post({ ...netPayload, clientRef: randomUUID(), expectedFee: netQuote.fee + 1 }),
      ),
    ).toBe("QUOTE_INVALID");

    const netSession = (
      await call(`${base(agent)}/sessions`, 201, pgSessionSchema, post(netPayload))
    ).body;
    expect(netSession).toMatchObject({ status: "pending", method: "net_banking" });
    expect(netSession.redirectUrl).toBeTruthy();

    const replay = (await call(`${base(agent)}/sessions`, 200, pgSessionSchema, post(netPayload)))
      .body;
    expect(replay.id).toBe(netSession.id);
    expect(
      await problemCode(
        `${base(agent)}/sessions`,
        409,
        post({ ...netPayload, expectedFee: netQuote.fee + 1 }),
      ),
    ).toBe("IDEMPOTENCY_CONFLICT");

    expect(
      (await call(`${base(agent)}/payments/${netSession.id}`, 200, pgPaymentSchema)).body.id,
    ).toBe(netSession.id);
    expect(await problemCode(`${base(other)}/payments/${netSession.id}`, 404)).toBe(
      "PG_PAYMENT_NOT_FOUND",
    );

    const bin = envVar("CORE_CONTRACT_PG_BIN") ?? (externalUrl ? undefined : "400000");
    if (bin) {
      const cardQuote = (
        await call(
          `${base(agent)}/quote`,
          200,
          pgQuoteSchema,
          json("POST", { method: "card", amount: category.minAmount, category: category.id, bin }),
        )
      ).body;
      const cardSession = (
        await call(
          `${base(agent)}/sessions`,
          201,
          pgSessionSchema,
          post({
            clientRef: randomUUID(),
            method: "card",
            bin,
            mode: "settle_later",
            last4: "2345",
            category: category.id,
            customerMobile: payerMobile,
            amount: cardQuote.amount,
            expectedFee: cardQuote.fee,
            accountId: null,
            returnUrl,
          }),
        )
      ).body;
      expect(cardSession).toMatchObject({ status: "pending", method: "card" });
    } else {
      await call(
        `${base(agent)}/sessions`,
        201,
        pgSessionSchema,
        post({ ...netPayload, clientRef: randomUUID() }),
      );
    }

    const day = istToday();
    const page1 = (
      await call(
        `${base(agent)}/payments?${new URLSearchParams({ from: day, to: day, limit: "1" })}`,
        200,
        pgHistorySchema,
      )
    ).body;
    // History is success-only: the open sessions above are not listed.
    expect(page1.items.every((item) => item.status === "success")).toBe(true);
  });

  it.skipIf(missingExternalEnv("CORE_CONTRACT_PG_ACCOUNT_NUMBER", "CORE_CONTRACT_PG_IFSC"))(
    "looks up the bank, confirms penny-drop and scopes the account to its agent",
    async () => {
      const agent = sandboxAgentId();
      const other = randomUUID();
      const accountNumber = envVar("CORE_CONTRACT_PG_ACCOUNT_NUMBER") ?? "160000123456";
      const ifsc = envVar("CORE_CONTRACT_PG_IFSC") ?? "FICT0000001";
      const { body: bank } = await call(
        `${base(agent)}/accounts/ifsc`,
        200,
        pgIfscSchemaResponse,
        json("POST", { ifsc }),
      );
      const { body: proposed } = await call(
        `${base(agent)}/accounts/penny-drop`,
        200,
        pgBankVerificationSchema,
        json("POST", { accountNumber, ifsc, accountType: "savings" }),
      );
      expect(proposed).toMatchObject({ ...bank, accountNumber, accountType: "savings" });
      const confirm = json("POST", { verificationId: proposed.verificationId });
      expect(await problemCode(`${base(other)}/accounts`, 404, confirm)).toBe(
        "PG_ACCOUNT_NOT_FOUND",
      );
      const { body: added } = await call(`${base(agent)}/accounts`, 200, pgAccountSchema, confirm);
      expect(added).toMatchObject({
        status: "active",
        accountNumber,
        bankName: bank.bankName,
        holderName: proposed.holderName,
      });
      expect((await call(`${base(agent)}/accounts`, 200, pgAccountSchema, confirm)).body.id).toBe(
        added.id,
      );
      expect(
        (await call(`${base(agent)}/accounts`, 200, pgAccountsSchema)).body.items,
      ).toContainEqual(added);
      expect(
        await problemCode(
          `${base(other)}/accounts/${added.id}/status`,
          404,
          json("PUT", { status: "inactive" }),
        ),
      ).toBe("PG_ACCOUNT_NOT_FOUND");
      for (const status of ["inactive", "active"])
        expect(
          (
            await call(
              `${base(agent)}/accounts/${added.id}/status`,
              200,
              pgAccountSchema,
              json("PUT", { status }),
            )
          ).body.status,
        ).toBe(status);
    },
  );

  it("serves server-defined report filters, rows, CSV and stats", async () => {
    const root = base(sandboxAgentId());
    const to = istToday();
    const { body: catalogue } = await call(`${root}/reports`, 200, pgReportCatalogueSchema);
    expect(catalogue.items.length).toBeGreaterThan(0);
    expect(new Set(catalogue.items.map(({ id }) => id)).size).toBe(catalogue.items.length);
    const { id, filters } = catalogue.items[0]!;
    expect(filters.some((filter) => filter.name === "from")).toBe(true);
    const dates = new URLSearchParams({ from: to, to });
    const { body: report } = await call(`${root}/reports/${id}?${dates}`, 200, pgReportDataSchema);
    expect(report.rows[0]!.length).toBeGreaterThan(0);
    expect(report.rows.every((row) => row.length === report.rows[0]!.length)).toBe(true);
    const { body: exportResult } = await call(
      `${root}/reports/${id}/export?${dates}`,
      200,
      pgReportExportSchema,
    );
    expect(exportResult.csv).toContain(report.rows[0]![0]);
    expect((await call(`${root}/stats?period=monthly`, 200, pgStatsSchema)).body.to).toBe(to);
    expect(await problemCode(`${root}/reports/unknown-report?${dates}`, 404)).toBe(
      "PG_REPORT_NOT_FOUND",
    );
    expect((await call(`${root}/wallet`, 200, pgWalletSchema)).body.currency).toBe("INR");
  });

  describe.skipIf(Boolean(externalUrl))("PG simulator provider fixtures", () => {
    const hosted = (url: string) =>
      raw(new URL(url).pathname, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "text/plain" },
        body: "",
      });

    it("links customer onboarding through hosted KYC and binds a payment OTP to its intent", async () => {
      const agent = randomUUID();
      const root = base(agent);
      const { body: registered } = await call(
        `${root}/customers/lookup`,
        200,
        pgCustomerSchema,
        json("POST", { mobile: payerMobile }),
      );
      expect(registered.status).toBe("otp_required");
      const customer = `${root}/customers/${registered.id}`;
      expect(
        await problemCode(`${customer}/digilocker/start`, 409, json("POST", { returnUrl })),
      ).toBe("PG_CUSTOMER_STATE");

      const send = (purpose: object) =>
        call(`${customer}/otp`, 200, pgOtpChallengeSchema, json("POST", purpose));
      const verify = (otpRef: string) =>
        call(
          `${customer}/otp/verify`,
          200,
          pgOtpResultSchema,
          json("POST", { otpRef, otp: "123456" }),
        );
      const { body: first } = await send({ purpose: "onboarding" });
      expect(
        await problemCode(`${customer}/otp`, 429, json("POST", { purpose: "onboarding" })),
      ).toBe("PG_OTP_COOLDOWN");
      expect((await verify(first.otpRef)).body.customer.status).toBe("kyc_required");
      const { body: kyc } = await call(
        `${customer}/digilocker/start`,
        200,
        pgKycSessionSchema,
        json("POST", { returnUrl }),
      );
      const kycReturn = await hosted(kyc.redirectUrl);
      expect(kycReturn.status).toBe(303);
      expect(new URL(kycReturn.headers.get("location")!).searchParams.get("customerId")).toBe(
        registered.id,
      );
      expect((await call(`${customer}/digilocker/status`, 200, pgCustomerSchema)).body.status).toBe(
        "verified",
      );
      await call(
        `${customer}/profile`,
        200,
        pgCustomerSchema,
        json("PUT", { email: "customer@example.test" }),
      );

      const { body: accountCheck } = await call(
        `${customer}/accounts/penny-drop`,
        200,
        pgBankVerificationSchema,
        json("POST", {
          accountNumber: "160000123499",
          ifsc: "FICT0000001",
          accountType: "current",
        }),
      );
      const { body: account } = await call(
        `${customer}/accounts`,
        200,
        pgAccountSchema,
        json("POST", { verificationId: accountCheck.verificationId }),
      );
      const intent = {
        accountId: account.id,
        amount: 150000,
        category: "TRAVEL",
        bin: "400000",
        last4: "0198",
        expectedFee: 750,
      };
      const { body: transactionOtp } = await send({ purpose: "payment", intent });
      await verify(transactionOtp.otpRef);
      const payload = {
        ...intent,
        mode: "settle_now",
        method: "card",
        returnUrl,
        otpRef: transactionOtp.otpRef,
        customerId: registered.id,
        clientRef: randomUUID(),
      };
      expect(await problemCode(`${root}/sessions`, 409, post({ ...payload, last4: "0199" }))).toBe(
        "PG_OTP_REQUIRED",
      );
      expect(await problemCode(`${base(randomUUID())}/sessions`, 404, post(payload))).toBe(
        "PG_CUSTOMER_NOT_FOUND",
      );
      const { body: created } = await call(`${root}/sessions`, 201, pgSessionSchema, post(payload));
      expect(
        await problemCode(`${root}/sessions`, 409, post({ ...payload, clientRef: randomUUID() })),
      ).toBe("PG_OTP_REQUIRED");
      expect((await call(`${root}/sessions`, 200, pgSessionSchema, post(payload))).body.id).toBe(
        created.id,
      );
      await hosted(created.redirectUrl!);
      expect(
        (await call(`${root}/payments/${created.id}`, 200, pgPaymentSchema)).body,
      ).toMatchObject({
        status: "success",
        accountId: account.id,
        accountNumber: account.accountNumber,
        holderName: account.holderName,
        bankName: account.bankName,
        ifsc: account.ifsc,
        accountType: "current",
      });
      expect((await call(`${root}/wallet`, 200, pgWalletSchema)).body.balance).toBe(0);
    });

    it("credits Settle Later once and quotes and debits a PG-wallet payout once", async () => {
      const root = base(randomUUID());
      const { body: session } = await call(
        `${root}/sessions`,
        201,
        pgSessionSchema,
        post({
          mode: "settle_later",
          customerMobile: payerMobile,
          method: "net_banking",
          category: "TRAVEL",
          amount: 150000,
          expectedFee: 1500,
          accountId: null,
          clientRef: randomUUID(),
          returnUrl,
        }),
      );
      await Promise.all([hosted(session.redirectUrl!), hosted(session.redirectUrl!)]);
      expect((await call(`${root}/wallet`, 200, pgWalletSchema)).body.balance).toBe(148500);
      const { body: verified } = await call(
        `${root}/accounts/penny-drop`,
        200,
        pgBankVerificationSchema,
        json("POST", {
          accountNumber: "160000123498",
          ifsc: "FICT0000001",
          accountType: "savings",
        }),
      );
      const { body: account } = await call(
        `${root}/accounts`,
        200,
        pgAccountSchema,
        json("POST", { verificationId: verified.verificationId }),
      );
      const input = { amount: 100000, accountId: account.id };
      const { body: quote } = await call(
        `${root}/settlement/charges`,
        200,
        pgSettlementQuoteSchema,
        json("POST", input),
      );
      const payload = { ...input, expectedCharges: quote.totalCharges, clientRef: randomUUID() };
      const { body: paid } = await call(
        `${root}/settlements`,
        201,
        pgSettlementSchema,
        post(payload),
      );
      expect(
        (await call(`${root}/settlements`, 200, pgSettlementSchema, post(payload))).body.id,
      ).toBe(paid.id);
      expect((await call(`${root}/wallet`, 200, pgWalletSchema)).body.balance).toBe(
        148500 - quote.debitAmount,
      );
      expect(
        await problemCode(
          `${root}/settlements`,
          422,
          post({ ...payload, clientRef: randomUUID() }),
        ),
      ).toBe("INSUFFICIENT_BALANCE");
    });
  });
});
