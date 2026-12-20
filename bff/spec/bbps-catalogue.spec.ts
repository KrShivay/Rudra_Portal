import type { Redis } from "ioredis";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { describe, expect, it, vi } from "vitest";
import { allowedBbpsAmount } from "../src/core/contract/bbps.js";
import type { CoreClient } from "../src/core/contract/client.js";
import type { BbpsBiller, BbpsFetch } from "../src/core/contract/schemas.js";
import { createBbpsCatalogue } from "../src/modules/bbps/catalogue.js";
import { registerBbpsRoutes } from "../src/modules/bbps/routes.js";

const context = { requestId: "bbps-catalogue-spec" };
const start = Date.parse("2026-11-19T12:00:00Z");
const bill = {
  fetchRef: "example-ref",
  amount: 48_600,
  expiresAt: new Date(start + 1234).toISOString(),
} satisfies BbpsFetch;
const biller = {
  id: "cedar-power",
  name: "Cedar Power",
  category: "electricity",
  params: [{ name: "account", label: "Account", regex: "[0-9]{8}", required: true, maxLength: 8 }],
  fetchRequired: true,
  amountRule: "exact",
} satisfies BbpsBiller;
const quote = {
  quoteRef: "734350ca-c3dc-48f7-9ed9-c2d9b9e51857",
  billAmount: bill.amount,
  fee: 500,
  total: 49_100,
  payerRequired: true,
  expiresAt: bill.expiresAt,
};
const payer = {
  name: "Asha Rao",
  mobile: "9876543210",
  gender: "female",
  dob: "1990-01-01",
  address: { line1: "3 Park Road", pinCode: "110001", postOffice: "New Delhi GPO" },
  documentType: "pan",
  documentNumber: "AAAAA1234A",
} as const;
const input = { billerId: biller.id, params: { account: "12345678" } };

it("localizes category names per request without changing codes or the shared cache", async () => {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  const english = [
    { code: "electricity", name: "Electricity" },
    { code: "water", name: "Water" },
    { code: "gas", name: "Gas" },
    { code: "broadband", name: "Broadband" },
    { code: "credit_card", name: "Credit card" },
    { code: "new_category", name: "New category" },
  ];
  const hindi = ["बिजली", "पानी", "गैस", "ब्रॉडबैंड", "क्रेडिट कार्ड", "New category"];
  const listBbpsCategories = vi.fn(async () => ({ items: english }));
  let cached: string | null = null;
  const redis = {
    eval: vi.fn().mockResolvedValue(1),
    get: vi.fn(async () => cached),
    set: vi.fn(async (_key: string, value: string) => {
      cached = value;
    }),
  } as unknown as Redis;
  await registerBbpsRoutes(app, {
    catalogue: createBbpsCatalogue(redis, { listBbpsCategories } as unknown as CoreClient),
    database: {
      db: {
        select: () => ({
          from: () => ({ where: () => ({ limit: async () => [{ enabled: true }] }) }),
        }),
      },
    } as never,
    redis,
    factors: {
      current: vi.fn(),
      currentFor: vi.fn().mockResolvedValue({ session: { agentId: "agent-one" } }),
    },
  });
  try {
    for (const [header, language] of [
      ["hi-IN", "hi"],
      ["en", "en"],
      ["fr", "en"],
    ]) {
      const response = await app.inject({
        url: "/categories",
        headers: { "accept-language": header },
      });
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-language"]).toBe(language);
      expect(response.headers.vary).toBe("Accept-Language");
      expect(response.json().items).toEqual(
        language === "hi"
          ? english.map(({ code }, index) => ({ code, name: hindi[index] }))
          : english,
      );
    }
    expect(listBbpsCategories).toHaveBeenCalledOnce();
  } finally {
    await app.close();
  }
});

describe("BBPS bill quotes", () => {
  it("checks biller, account, agent, expiry and exact amount", async () => {
    let now = start;
    const store = new Map<string, string>();
    const redis = {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      set: vi.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
    };
    const core = {
      listBbpsBillers: vi.fn(async () => ({ items: [biller], nextCursor: null })),
      fetchBbpsBill: vi.fn(async () => bill),
      quoteBbpsPayment: vi.fn(async () => quote),
    };
    const catalogue = createBbpsCatalogue(
      redis as unknown as Redis,
      core as unknown as CoreClient,
      () => now,
    );
    await expect(catalogue.fetchBill("agent-one", input, context)).resolves.toEqual(bill);
    expect(redis.set).toHaveBeenCalledWith(
      "bbps:fetch:agent-one:example-ref",
      expect.any(String),
      "PX",
      1234,
    );
    expect(store.get("bbps:fetch:agent-one:example-ref")).not.toContain(input.params.account);
    const fetched = { ...input, fetchRef: bill.fetchRef };
    await expect(
      catalogue.quotePayment("agent-one", { ...fetched, billAmount: 100 }, context),
    ).rejects.toMatchObject({ code: "AMOUNT_NOT_ALLOWED" });
    await expect(
      catalogue.quotePayment("agent-one", { ...fetched, billAmount: bill.amount }, context),
    ).resolves.toEqual(quote);
    expect(core.quoteBbpsPayment).toHaveBeenCalledExactlyOnceWith(
      { ...fetched, agentId: "agent-one", billAmount: bill.amount },
      context,
    );
    const details = { ...fetched, quoteRef: quote.quoteRef };
    await expect(
      catalogue.validatePayment("agent-one", details, quote.total),
    ).rejects.toMatchObject({
      extras: { fieldErrors: { "details.payer": expect.any(String) } },
    });
    await expect(
      catalogue.validatePayment("agent-one", { ...details, payer }, quote.total),
    ).resolves.toMatchObject({ biller, bill, quote });
    expect(store.get(`bbps:quote:agent-one:${quote.quoteRef}`)).not.toContain(payer.documentNumber);
    expect(store.get(`bbps:quote:agent-one:${quote.quoteRef}`)).not.toContain(input.params.account);
    await expect(
      catalogue.validatePayment("agent-one", { ...details, payer }, bill.amount),
    ).rejects.toMatchObject({ code: "AMOUNT_NOT_ALLOWED" });
    await expect(
      catalogue.validatePayment("agent-two", { ...details, payer }, quote.total),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(
      catalogue.validatePayment(
        "agent-one",
        { ...details, payer, params: { account: "87654321" } },
        quote.total,
      ),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    now += 1234;
    await expect(
      catalogue.validatePayment("agent-one", { ...details, payer }, quote.total),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("honors partial and any bounds and supports quick pay without a quote", () => {
    const bounded = { ...bill, minAmount: 1000, maxAmount: 70_000 };
    const partial: BbpsBiller = { ...biller, amountRule: "partial" };
    const any: BbpsBiller = { ...biller, amountRule: "any" };
    expect(allowedBbpsAmount(partial, 1000, bounded)).toBe(true);
    expect(allowedBbpsAmount(partial, 999, bounded)).toBe(false);
    expect(allowedBbpsAmount(partial, 48_601, bounded)).toBe(false);
    expect(allowedBbpsAmount(any, 70_000, bounded)).toBe(true);
    expect(allowedBbpsAmount(any, 70_001, bounded)).toBe(false);
    expect(allowedBbpsAmount(any, 1000)).toBe(false);
    expect(allowedBbpsAmount({ ...any, fetchRequired: false }, 1000)).toBe(true);
  });
});
