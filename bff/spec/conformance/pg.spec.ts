import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  pgAccountSchema,
  pgAccountsSchema,
  pgCardSchema,
  pgConfigSchema,
  pgHistorySchema,
  pgPaymentSchema,
  pgQuoteSchema,
  pgSessionSchema,
} from "../../src/core/contract/pg.js";
import { walletSchema } from "../../src/core/contract/schemas.js";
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
  const returnUrl = envVar("CORE_CONTRACT_PG_RETURN_URL") ?? "https://portal.example/pg/return";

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
    const netQuote = (
      await call(
        `${base(agent)}/quote`,
        200,
        pgQuoteSchema,
        json("POST", { method: "net_banking", amount: config.minAmount }),
      )
    ).body;

    const netPayload = {
      clientRef: randomUUID(),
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
          json("POST", { method: "card", amount: config.minAmount, bin }),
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
    expect(page1.items).toHaveLength(1);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = (
      await call(
        `${base(agent)}/payments?${new URLSearchParams({
          from: day,
          to: day,
          limit: "1",
          cursor: page1.nextCursor!,
        })}`,
        200,
        pgHistorySchema,
      )
    ).body;
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0]!.id).not.toBe(page1.items[0]!.id);
  });

  it.skipIf(
    missingExternalEnv(
      "CORE_CONTRACT_PG_ACCOUNT_NUMBER",
      "CORE_CONTRACT_PG_IFSC",
      "CORE_CONTRACT_PG_ACCOUNT_OTP",
    ),
  )(
    "registers, verifies, toggles PG beneficiary accounts and enforces ownership (external requires CORE_CONTRACT_PG_ACCOUNT_NUMBER, CORE_CONTRACT_PG_IFSC, CORE_CONTRACT_PG_ACCOUNT_OTP)",
    async () => {
      const agent = sandboxAgentId();
      const other = randomUUID();
      const accountNumber = envVar("CORE_CONTRACT_PG_ACCOUNT_NUMBER") ?? "160000123456";
      const ifsc = envVar("CORE_CONTRACT_PG_IFSC") ?? "FICT0000001";
      const otp = envVar("CORE_CONTRACT_PG_ACCOUNT_OTP") ?? "123456";

      expect(
        (await call(`${base(agent)}/accounts`, 200, pgAccountsSchema)).body.items,
      ).toBeInstanceOf(Array);
      expect(
        await problemCode(
          `${base(agent)}/accounts`,
          422,
          json("POST", { holderName: "A", accountNumber: "123", ifsc: "BAD" }),
        ),
      ).toBe("VALIDATION_ERROR");

      const added = (
        await call(
          `${base(agent)}/accounts`,
          200,
          pgAccountSchema,
          json("POST", { holderName: "Demo Account", accountNumber, ifsc }),
        )
      ).body;
      expect(added.last4).toBe(accountNumber.slice(-4));
      expect(JSON.stringify(added)).not.toContain(accountNumber);

      if (added.status === "pending") {
        expect(
          await problemCode(
            `${base(agent)}/accounts/${added.id}/status`,
            409,
            json("PUT", { status: "active" }),
          ),
        ).toBe("PG_ACCOUNT_NOT_ACTIVE");
        expect(
          await problemCode(
            `${base(other)}/accounts/${added.id}/verify`,
            404,
            json("POST", { otp }),
          ),
        ).toBe("PG_ACCOUNT_NOT_FOUND");
        const verified = (
          await call(
            `${base(agent)}/accounts/${added.id}/verify`,
            200,
            pgAccountSchema,
            json("POST", { otp }),
          )
        ).body;
        expect(verified).toMatchObject({ status: "active", otpExpiresAt: null });
      }

      expect(
        await problemCode(
          `${base(other)}/accounts/${added.id}/status`,
          404,
          json("PUT", { status: "inactive" }),
        ),
      ).toBe("PG_ACCOUNT_NOT_FOUND");

      const inactive = (
        await call(
          `${base(agent)}/accounts/${added.id}/status`,
          200,
          pgAccountSchema,
          json("PUT", { status: "inactive" }),
        )
      ).body;
      expect(inactive.status).toBe("inactive");
      const active = (
        await call(
          `${base(agent)}/accounts/${added.id}/status`,
          200,
          pgAccountSchema,
          json("PUT", { status: "active" }),
        )
      ).body;
      expect(active.status).toBe("active");
      expect(
        (
          await call(
            `${base(agent)}/accounts/${added.id}/status`,
            200,
            pgAccountSchema,
            json("PUT", { status: "active" }),
          )
        ).body.status,
      ).toBe("active");
    },
  );

  describe.skipIf(Boolean(externalUrl))("PG (simulator fixtures)", () => {
    it("confirms hosted checkout once, settles to wallet vs active beneficiary, and enforces BIN/OTP limits", async () => {
      const agent = randomUUID();
      const payload = {
        clientRef: randomUUID(),
        amount: 50_000,
        method: "card" as const,
        bin: "400000",
        expectedFee: 250,
        accountId: null,
        returnUrl: "https://portal.v2.localhost:8443/pg/return",
      };
      const session = (await call(`${base(agent)}/sessions`, 201, pgSessionSchema, post(payload)))
        .body;
      const hostedPath = new URL(session.redirectUrl!).pathname;
      const confirm = () =>
        raw(hostedPath, {
          method: "POST",
          redirect: "manual",
          headers: { "content-type": "text/plain" },
          body: "",
        });
      const replies = await Promise.all([confirm(), confirm()]);
      expect(replies.map((reply) => [reply.status, reply.headers.get("location")])).toEqual([
        [303, `${payload.returnUrl}?id=${session.id}`],
        [303, `${payload.returnUrl}?id=${session.id}`],
      ]);
      expect(
        (await call(`${base(agent)}/payments/${session.id}`, 200, pgPaymentSchema)).body.status,
      ).toBe("success");
      expect((await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body.balance).toBe(
        49_750,
      );
      expect(
        (await call(`${base(agent)}/sessions`, 200, pgSessionSchema, post(payload))).body
          .redirectUrl,
      ).toBeNull();

      const account = (
        await call(
          `${base(agent)}/accounts`,
          200,
          pgAccountSchema,
          json("POST", {
            holderName: "Bank Dest",
            accountNumber: "160000123499",
            ifsc: "FICT0000001",
          }),
        )
      ).body;
      await call(
        `${base(agent)}/accounts/${account.id}/verify`,
        200,
        pgAccountSchema,
        json("POST", { otp: "123456" }),
      );
      const bankSession = (
        await call(
          `${base(agent)}/sessions`,
          201,
          pgSessionSchema,
          post({
            clientRef: randomUUID(),
            amount: 20_000,
            method: "net_banking",
            expectedFee: 200,
            accountId: account.id,
            returnUrl: payload.returnUrl,
          }),
        )
      ).body;
      await raw(new URL(bankSession.redirectUrl!).pathname, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "text/plain" },
        body: "",
      });
      expect(
        (await call(`${base(agent)}/payments/${bankSession.id}`, 200, pgPaymentSchema)).body,
      ).toMatchObject({ status: "success", accountId: account.id, accountLast4: "3499" });
      expect((await call(`/v1/agents/${agent}/wallet`, 200, walletSchema)).body.balance).toBe(
        49_750,
      );

      expect(await problemCode(`${base(agent)}/bin`, 422, json("POST", { bin: "300000" }))).toBe(
        "PG_BIN_UNSUPPORTED",
      );

      const locked = (
        await call(
          `${base(agent)}/accounts`,
          200,
          pgAccountSchema,
          json("POST", {
            holderName: "Otp Limit",
            accountNumber: "160000123457",
            ifsc: "FICT0000001",
          }),
        )
      ).body;
      for (let i = 0; i < 3; i++) {
        expect(
          await problemCode(
            `${base(agent)}/accounts/${locked.id}/verify`,
            422,
            json("POST", { otp: "000000" }),
          ),
        ).toBe("OTP_INVALID");
      }
      expect(
        await problemCode(
          `${base(agent)}/accounts/${locked.id}/verify`,
          429,
          json("POST", { otp: "123456" }),
        ),
      ).toBe("PG_OTP_LIMIT");
    });
  });
});
