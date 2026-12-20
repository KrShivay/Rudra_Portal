import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  networkConsentSchema,
  networkHistorySchema,
  networkMembersSchema,
  networkQuoteSchema,
  networkRecipientSchema,
  networkTransferSchema,
} from "../../src/core/contract/network.js";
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
} from "./harness.js";

describe.skipIf(!runtimeAvailable)("Core Network conformance", () => {
  const harness = createConformanceHarness({ closeHttpInSuite: true });
  const { call, control, eventually, json, post, problemCode } = harness;
  const base = (agentId: string) => `/v1/agents/${agentId}/network`;

  async function seedSimManager(mobileSuffix = "99", balance = 5_000_000) {
    const agentId = randomUUID();
    const fixtureId = randomUUID();
    const mobile = `98${String(Math.floor(100_000 + Math.random() * 800_000))}${mobileSuffix}`;
    await control(simulatorControlPaths.subAgentsSeed, {
      agentId,
      networkFixture: { id: fixtureId, mobile },
    });
    await call(
      simulatorControlPaths.wallets,
      200,
      walletSchema,
      json("POST", { agentId, balance }),
    );
    return { agentId, fixtureId, mobile };
  }

  it.skipIf(Boolean(externalUrl))(
    "reverses a direct member balance with a dedicated quote and consent",
    async () => {
      const { agentId, fixtureId } = await seedSimManager();
      await call(
        simulatorControlPaths.wallets,
        200,
        walletSchema,
        json("POST", { agentId: fixtureId, balance: 45_000 }),
      );
      const current = (await call(`${base(fixtureId)}/consent`, 200, networkConsentSchema)).body;
      expect(current.reversal.accepted).toBe(false);
      await call(
        `${base(fixtureId)}/reversal-consent`,
        200,
        networkConsentSchema,
        json("PUT", {
          accepted: true,
          managerId: agentId,
          termsVersion: current.reversal.termsVersion,
        }),
      );
      const quoted = (
        await call(
          `${base(agentId)}/quote`,
          200,
          networkQuoteSchema,
          json("POST", {
            kind: "reversal",
            recipientId: fixtureId,
            amount: 30_000,
          }),
        )
      ).body;
      const ref = randomUUID();
      const path = `${base(agentId)}/reversals`;
      const body = { quoteId: quoted.id, expectedTotal: quoted.total, clientRef: ref };
      const options = post(body, ref);
      const first = (await call(path, 201, networkTransferSchema, options)).body;
      expect(first).toMatchObject({ kind: "reversal", direction: "received", status: "success" });
      expect((await call(path, 200, networkTransferSchema, post(body, ref))).body).toEqual(first);
      const lookup = (
        await call(`${base(agentId)}/transfers/by-client-ref/${ref}`, 200, networkTransferSchema)
      ).body;
      expect(lookup).toEqual(first);
      const updated = (
        await call(
          `${base(agentId)}/members/search`,
          200,
          networkMembersSchema,
          json("POST", { search: fixtureId }),
        )
      ).body;
      expect(updated.items).toMatchObject([{ id: fixtureId, balance: 15_000, reversible: true }]);
    },
  );

  it("rejects non-distributor senders, validates queries and reads consent/transfers", async () => {
    const stranger = randomUUID();
    expect(await problemCode(`${base(stranger)}/members/search`, 403, json("POST", {}))).toBe(
      "NETWORK_NOT_SENDER",
    );
    expect(
      await problemCode(`${base(stranger)}/lookup`, 422, json("POST", { identifier: "bad" })),
    ).toBe("VALIDATION_ERROR");

    const consent = (await call(`${base(stranger)}/consent`, 200, networkConsentSchema)).body;
    expect(consent).toMatchObject({ accepted: false, managerId: null });
    expect(
      await problemCode(
        `${base(stranger)}/consent`,
        409,
        json("PUT", {
          accepted: true,
          managerId: randomUUID(),
          termsVersion: consent.termsVersion,
        }),
      ),
    ).toBe("NETWORK_CONSENT_CHANGED");

    const from = istDaysAgo(40);
    const to = istToday();
    expect(
      await problemCode(`${base(stranger)}/transfers?${new URLSearchParams({ from, to })}`, 422),
    ).toBe("VALIDATION_ERROR");
    expect(await problemCode(`${base(stranger)}/transfers/${randomUUID()}`, 404)).toBe(
      "NETWORK_TRANSFER_NOT_FOUND",
    );
  });

  it.skipIf(missingExternalEnv("CORE_CONTRACT_DISTRIBUTOR_ID", "CORE_CONTRACT_NETWORK_MEMBER_ID"))(
    "lists members, manages consent, quotes/creates credit transfers idempotently with ownership and pagination (external requires CORE_CONTRACT_DISTRIBUTOR_ID & CORE_CONTRACT_NETWORK_MEMBER_ID)",
    async () => {
      const sim = externalUrl ? undefined : await seedSimManager();
      const distributor = envVar("CORE_CONTRACT_DISTRIBUTOR_ID") ?? sim!.agentId;
      const member = envVar("CORE_CONTRACT_NETWORK_MEMBER_ID") ?? sim!.fixtureId;
      const stranger = randomUUID();

      const page1 = (
        await call(
          `${base(distributor)}/members/search`,
          200,
          networkMembersSchema,
          json("POST", { limit: 1 }),
        )
      ).body;
      expect(page1.items).toHaveLength(1);
      if (page1.nextCursor) {
        const page2 = (
          await call(
            `${base(distributor)}/members/search`,
            200,
            networkMembersSchema,
            json("POST", { limit: 1, cursor: page1.nextCursor }),
          )
        ).body;
        expect(page2.items.some(({ id }) => id === page1.items[0]!.id)).toBe(false);
      }

      const currentConsent = (await call(`${base(member)}/consent`, 200, networkConsentSchema))
        .body;
      const accepted = (
        await call(
          `${base(member)}/consent`,
          200,
          networkConsentSchema,
          json("PUT", {
            accepted: true,
            managerId: currentConsent.managerId ?? distributor,
            termsVersion: currentConsent.termsVersion,
          }),
        )
      ).body;
      expect(accepted.accepted).toBe(true);

      const quote = (
        await call(
          `${base(distributor)}/quote`,
          200,
          networkQuoteSchema,
          json("POST", { kind: "credit", recipientId: member, amount: 1_000 }),
        )
      ).body;
      expect(quote.total).toBe(quote.amount + quote.fee);

      const clientRef = randomUUID();
      const intent = { clientRef, quoteId: quote.id, expectedTotal: quote.total };
      expect(
        await problemCode(`${base(distributor)}/transfers`, 422, post(intent, randomUUID())),
      ).toBe("VALIDATION_ERROR");

      const created = (
        await call(`${base(distributor)}/transfers`, 201, networkTransferSchema, post(intent))
      ).body;
      const settled =
        created.status === "pending"
          ? await eventually(
              async (signal) =>
                (
                  await call(
                    `${base(distributor)}/transfers/${created.id}`,
                    200,
                    networkTransferSchema,
                    { signal },
                  )
                ).body,
              (item) => item.status !== "pending",
            )
          : created;

      const replayed = (
        await call(`${base(distributor)}/transfers`, 200, networkTransferSchema, post(intent))
      ).body;
      expect(replayed.id).toBe(settled.id);
      expect(
        await problemCode(
          `${base(distributor)}/transfers`,
          409,
          post({ ...intent, expectedTotal: quote.total + 1 }),
        ),
      ).toBe("IDEMPOTENCY_CONFLICT");
      expect(
        await problemCode(
          `${base(distributor)}/transfers`,
          422,
          post({ ...intent, clientRef: randomUUID() }),
        ),
      ).toBe("QUOTE_INVALID");

      expect(await problemCode(`${base(stranger)}/transfers/${settled.id}`, 404)).toBe(
        "NETWORK_TRANSFER_NOT_FOUND",
      );
      if (settled.status === "success") {
        const received = (
          await call(`${base(member)}/transfers/${settled.id}`, 200, networkTransferSchema)
        ).body;
        expect(received.direction).toBe("received");
      }

      const secondQuote = (
        await call(
          `${base(distributor)}/quote`,
          200,
          networkQuoteSchema,
          json("POST", { kind: "credit", recipientId: member, amount: 1_000 }),
        )
      ).body;
      await call(
        `${base(distributor)}/transfers`,
        201,
        networkTransferSchema,
        post({
          clientRef: randomUUID(),
          quoteId: secondQuote.id,
          expectedTotal: secondQuote.total,
        }),
      );

      const day = istToday();
      const history1 = (
        await call(
          `${base(distributor)}/transfers?${new URLSearchParams({ from: day, to: day, limit: "1" })}`,
          200,
          networkHistorySchema,
        )
      ).body;
      expect(history1.items).toHaveLength(1);
      expect(history1.nextCursor).not.toBeNull();
      const history2 = (
        await call(
          `${base(distributor)}/transfers?${new URLSearchParams({
            from: day,
            to: day,
            limit: "1",
            cursor: history1.nextCursor!,
          })}`,
          200,
          networkHistorySchema,
        )
      ).body;
      expect(history2.items).toHaveLength(1);
      expect(history2.items[0]!.id).not.toBe(history1.items[0]!.id);
    },
  );

  it.skipIf(
    missingExternalEnv("CORE_CONTRACT_DISTRIBUTOR_ID", "CORE_CONTRACT_NETWORK_OTHER_MOBILE"),
  )(
    "looks up an inter-network recipient, quotes and transfers (external requires CORE_CONTRACT_DISTRIBUTOR_ID & CORE_CONTRACT_NETWORK_OTHER_MOBILE)",
    async () => {
      const sender = externalUrl ? undefined : await seedSimManager();
      const other = externalUrl ? undefined : await seedSimManager("88");
      const distributor = envVar("CORE_CONTRACT_DISTRIBUTOR_ID") ?? sender!.agentId;
      const identifier = envVar("CORE_CONTRACT_NETWORK_OTHER_MOBILE") ?? other!.mobile;

      const recipient = (
        await call(
          `${base(distributor)}/lookup`,
          200,
          networkRecipientSchema,
          json("POST", { identifier }),
        )
      ).body;
      expect(recipient.consented).toBe(false);

      const quote = (
        await call(
          `${base(distributor)}/quote`,
          200,
          networkQuoteSchema,
          json("POST", { kind: "inter_network", recipientId: recipient.id, amount: 1_000 }),
        )
      ).body;
      const transfer = (
        await call(
          `${base(distributor)}/transfers`,
          201,
          networkTransferSchema,
          post({ clientRef: randomUUID(), quoteId: quote.id, expectedTotal: quote.total }),
        )
      ).body;
      expect(transfer.kind).toBe("inter_network");
    },
  );

  describe.skipIf(Boolean(externalUrl))("Network (simulator fixtures)", () => {
    it("enforces consent withdrawal, inactive recipients, limits, pending resolution, declines and insufficient balance", async () => {
      const { agentId } = await seedSimManager("97", 30_000);
      const members = (
        await call(
          `${base(agentId)}/members/search`,
          200,
          networkMembersSchema,
          json("POST", { limit: 10 }),
        )
      ).body.items;
      const byEnding = (ending: string) => members.find((item) => item.mobile.endsWith(ending))!;

      const bharat = byEnding("02");
      expect(
        await problemCode(
          `${base(agentId)}/quote`,
          409,
          json("POST", { kind: "credit", recipientId: bharat.id, amount: 10_000 }),
        ),
      ).toBe("NETWORK_NOT_CONSENTED");
      expect(
        await problemCode(
          `${base(agentId)}/quote`,
          409,
          json("POST", { kind: "credit", recipientId: byEnding("03").id, amount: 10_000 }),
        ),
      ).toBe("NETWORK_RECIPIENT_INACTIVE");

      await call(
        `${base(bharat.id)}/consent`,
        200,
        networkConsentSchema,
        json("PUT", { accepted: true, managerId: agentId, termsVersion: "1" }),
      );
      expect(
        await problemCode(
          `${base(agentId)}/quote`,
          422,
          json("POST", { kind: "credit", recipientId: bharat.id, amount: 600_000 }),
        ),
      ).toBe("NETWORK_LIMIT_EXCEEDED");

      const pendingQuote = (
        await call(
          `${base(agentId)}/quote`,
          200,
          networkQuoteSchema,
          json("POST", { kind: "credit", recipientId: bharat.id, amount: 10_000 }),
        )
      ).body;
      const pending = (
        await call(
          `${base(agentId)}/transfers`,
          201,
          networkTransferSchema,
          post({
            clientRef: randomUUID(),
            quoteId: pendingQuote.id,
            expectedTotal: pendingQuote.total,
          }),
        )
      ).body;
      expect(pending.status).toBe("pending");
      const settled = await eventually(
        async (signal) =>
          (
            await call(`${base(agentId)}/transfers/${pending.id}`, 200, networkTransferSchema, {
              signal,
            })
          ).body,
        (item) => item.status === "success",
      );
      expect(settled.completedAt).toBeTruthy();

      const asha = byEnding("01");
      await call(
        `${base(asha.id)}/consent`,
        200,
        networkConsentSchema,
        json("PUT", { accepted: true, managerId: agentId, termsVersion: "1" }),
      );
      const declinedQuote = (
        await call(
          `${base(agentId)}/quote`,
          200,
          networkQuoteSchema,
          json("POST", { kind: "credit", recipientId: asha.id, amount: 10_000 }),
        )
      ).body;
      const declined = (
        await call(
          `${base(agentId)}/transfers`,
          201,
          networkTransferSchema,
          post({
            clientRef: randomUUID(),
            quoteId: declinedQuote.id,
            expectedTotal: declinedQuote.total,
          }),
        )
      ).body;
      expect(declined).toMatchObject({ status: "failed", reason: "PARTNER_DECLINED" });
      expect(await problemCode(`${base(asha.id)}/transfers/${declined.id}`, 404)).toBe(
        "NETWORK_TRANSFER_NOT_FOUND",
      );

      const shortQuote = (
        await call(
          `${base(agentId)}/quote`,
          200,
          networkQuoteSchema,
          json("POST", { kind: "credit", recipientId: asha.id, amount: 100_000 }),
        )
      ).body;
      const short = (
        await call(
          `${base(agentId)}/transfers`,
          201,
          networkTransferSchema,
          post({
            clientRef: randomUUID(),
            quoteId: shortQuote.id,
            expectedTotal: shortQuote.total,
          }),
        )
      ).body;
      expect(short).toMatchObject({ status: "failed", reason: "INSUFFICIENT_BALANCE" });

      await call(
        `${base(bharat.id)}/consent`,
        200,
        networkConsentSchema,
        json("PUT", { accepted: false, managerId: agentId, termsVersion: "1" }),
      );
      expect(
        await problemCode(
          `${base(agentId)}/quote`,
          409,
          json("POST", { kind: "credit", recipientId: bharat.id, amount: 10_000 }),
        ),
      ).toBe("NETWORK_NOT_CONSENTED");
    });
  });
});
