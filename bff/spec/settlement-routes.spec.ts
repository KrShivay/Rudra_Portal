import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { expect, it, vi } from "vitest";
import { loadSettlementLimits } from "../src/config.js";
import { registerSettlementRoutes } from "../src/modules/settlement/routes.js";
import { entitlements, settlementAccounts, transactions } from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { seal } from "../src/platform/sealed.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";
import { testConfig } from "./helpers.js";

it("lists sealed and Core-only accounts with display limits and no-store", async () => {
  const app = Fastify();
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  const config = testConfig();
  const keyring = createKeyring(config);
  const limits = loadSettlementLimits({});
  const saved = {
    id: "00000000-0000-4000-8000-000000000301",
    bankName: "Fictional Bank",
    ifsc: "FICT0000001",
    accountMasked: "XXXXXX7890",
    holderName: "Fictional Agent",
    status: "active",
    addedAt: "2026-11-19T08:00:00Z",
    payoutAllowedAt: "2026-11-20T08:00:00Z",
    deletedAt: null,
  };
  const external = {
    ...saved,
    id: "00000000-0000-4000-8000-000000000302",
    accountMasked: "XXXXXX4321",
  };
  const accountNumber = "1234567890";
  const stored = vi
    .fn()
    .mockResolvedValue([{ accountId: saved.id, accountNumberEnc: seal(keyring, accountNumber) }]);
  const deps = {
    config,
    keyring,
    limits,
    core: { listSettlementAccounts: async () => ({ items: [saved, external] }) },
    factors: { current: async () => ({ session: { agentId: "fixture-agent" } }) },
    database: {
      db: {
        select: () => ({
          from: (table: unknown) => {
            if (table === entitlements)
              return { where: () => ({ limit: async () => [{ enabled: true }] }) };
            if (table === transactions)
              return { innerJoin: () => ({ where: async () => [{ total: "50000" }] }) };
            expect(table).toBe(settlementAccounts);
            return { where: stored };
          },
        }),
      },
    },
    redis: { eval: async () => 1 },
  } as unknown as Parameters<typeof registerSettlementRoutes>[1];
  try {
    await app.register(async (api) => registerSettlementRoutes(api, deps), {
      prefix: "/v1/settlement",
    });
    const response = await app.inject("/v1/settlement/accounts");
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({
      items: [
        { ...saved, accountNumber },
        { ...external, accountNumber: external.accountMasked },
      ],
      limits: { ...limits, dailyUsedPaise: 50_000, maxAccounts: 3 },
    });
    expect(stored).toHaveBeenCalledOnce();
  } finally {
    await app.close();
  }
});
