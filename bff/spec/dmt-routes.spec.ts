import cookie from "@fastify/cookie";
import { PgDialect } from "drizzle-orm/pg-core";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerDmtRoutes } from "../src/modules/dmt/routes.js";
import { dmtBeneficiaryAccounts, entitlements } from "../src/platform/db-schema.js";
import { createKeyring } from "../src/platform/keyring.js";
import { seal } from "../src/platform/sealed.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";
import { testConfig } from "./helpers.js";

const mobile = "9876543210";
const saved = {
  id: "00000000-0000-4000-8000-000000000301",
  name: "Ravi Fictional",
  bankName: "Fictional Bank",
  ifsc: "FICT0000001",
  accountMasked: "XXXXXX7890",
  verified: false,
  verifiedName: null,
};
const external = {
  ...saved,
  id: "00000000-0000-4000-8000-000000000302",
  name: "Anita Sample",
  accountMasked: "XXXXXX4321",
};
const accountNumber = "1234567890";

describe("DMT beneficiary list", () => {
  const keyring = createKeyring(testConfig());
  const stored = { beneficiaryId: saved.id, accountNumberEnc: seal(keyring, accountNumber) };
  const listDmtBeneficiaries = vi.fn();
  const where = vi.fn();
  let app: ReturnType<typeof Fastify>;

  beforeEach(async () => {
    listDmtBeneficiaries.mockReset().mockResolvedValue({ items: [saved, external] });
    where.mockReset().mockResolvedValue([stored]);
    app = Fastify();
    await app.register(cookie);
    registerResponseSecurityHeaders(app);
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);

    const deps = {
      core: { listDmtBeneficiaries },
      database: {
        db: {
          select: () => ({
            from: (table: unknown) => {
              if (table === entitlements)
                return { where: () => ({ limit: async () => [{ enabled: true }] }) };
              expect(table).toBe(dmtBeneficiaryAccounts);
              return { where };
            },
          }),
        },
      },
      factors: { current: async () => ({ session: { agentId: "fixture-agent" } }) },
      redis: { eval: async () => 1 },
      keyring,
    } as unknown as Parameters<typeof registerDmtRoutes>[1];
    await app.register(async (api: FastifyInstance) => registerDmtRoutes(api, deps), {
      prefix: "/portal/dmt/v1",
    });
  });

  afterEach(() => app.close());

  const list = () =>
    app.inject({
      method: "POST",
      url: "/portal/dmt/v1/senders/beneficiaries/lookup",
      payload: { mobile },
    });

  it.each([
    "lookup",
    "verify",
    "kyc/otp",
    "kyc/otp/verify",
    "kyc/biometric",
    "beneficiaries/lookup",
    "beneficiaries",
  ])("requires the sender mobile in the JSON body for %s", async (path) => {
    await app.ready();
    const route = `/portal/dmt/v1/senders/${path}`;
    expect(app.hasRoute({ method: "POST", url: route })).toBe(true);
    const response = await app.inject({
      method: "POST",
      url: `${route}?mobile=${mobile}`,
      payload: {},
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().message).toContain("body/mobile");
  });

  it("rejects a transfer quote below the ₹100 minimum", async () => {
    const quote = (amount: number) =>
      app.inject({
        method: "POST",
        url: "/portal/dmt/v1/quote",
        payload: { kind: "transfer", senderMobile: mobile, amount, mode: "imps" },
      });
    const response = await quote(9_999);
    expect(response.statusCode).toBe(400);
    expect(response.json().message).toContain("body/amount");
  });

  it("returns the full number only for stored beneficiaries using one lookup", async () => {
    const response = await list();
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({ items: [{ ...saved, accountNumber }, external] });
    expect(listDmtBeneficiaries).toHaveBeenCalledWith(mobile, expect.any(Object));
    expect(where).toHaveBeenCalledOnce();
    const query = new PgDialect().sqlToQuery(where.mock.calls[0]![0]);
    expect(query.params).toEqual([saved.id, external.id]);
  });

  it("returns the masked list if unsealing any stored number fails", async () => {
    where.mockResolvedValue([
      stored,
      { beneficiaryId: external.id, accountNumberEnc: "invalid.envelope" },
    ]);
    const response = await list();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [saved, external] });
  });

  it("returns the masked list if the account lookup fails", async () => {
    where.mockRejectedValue(new Error("database unavailable"));
    const response = await list();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [saved, external] });
  });

  it("skips the lookup when Core returns an empty list", async () => {
    listDmtBeneficiaries.mockResolvedValue({ items: [] });
    const response = await list();
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [] });
    expect(where).not.toHaveBeenCalled();
  });
});
