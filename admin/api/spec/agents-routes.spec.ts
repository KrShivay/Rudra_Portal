import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { expect, it, vi } from "vitest";
import { registerAgentRoutes } from "../src/modules/agents/routes.js";
import { createAgentService } from "../src/modules/agents/service.js";
import { createSealer } from "../src/platform/sealed.js";
import { testConfig } from "./helpers.js";

it("serializes the absent device as JSON null and distinguishes a no-op revoke", async () => {
  const id = "58b0f132-2a16-4d1f-9a4c-cd8007cd2623";
  const actor = {
    id,
    role: "support" as const,
    email: "support@backoffice.example",
    name: "Fictional Support",
    mustChange: false,
  };
  const repository = {
    findByAgentCode: vi.fn(),
    findByMobile: vi.fn(),
    findByIdOrMobile: vi.fn(),
    detail: vi.fn(),
    appDevice: vi.fn().mockResolvedValue(null),
    revokeAppDevice: vi.fn().mockResolvedValue(false),
    create: vi.fn(),
    findProfileEmailEnc: vi.fn(),
    mutate: vi.fn(),
    grantIntegrityExemption: vi.fn(),
    revokeIntegrityExemption: vi.fn(),
    listMoneySubmissions: vi.fn(),
    getMoneySubmission: vi.fn(),
  };
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  const cfg = testConfig();
  registerAgentRoutes(
    app,
    createAgentService(
      repository,
      cfg,
      undefined,
      createSealer(cfg),
      vi.fn().mockResolvedValue({ email: "none", sms: "sent" }),
    ),
    {
      requireStaff: vi.fn(),
      requireAnyPermission: () => async () => {},
      requirePermission: () => async (request) => {
        request.staff = {
          user: actor,
          session: { userId: id, generation: 0, expiresAt: Date.now() + 60_000 },
        };
      },
      login: vi.fn(),
      logout: vi.fn(),
      changePassword: vi.fn(),
    },
  );
  const path = `/${id}/app-device`;
  try {
    const empty = await app.inject(path);
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toBeNull();
    const result = await app.inject({ method: "POST", url: path + "/revoke" });
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual({ revoked: false });
    expect(repository.revokeAppDevice).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ actor }),
      id,
    );
  } finally {
    await app.close();
  }
});

it("accepts an eight-digit agent code and performs an exact local lookup", async () => {
  const agent = {
    id: "58b0f132-2a16-4d1f-9a4c-cd8007cd2623",
    agentCode: 10000003n,
    mobile: "9999000003",
    name: "Fictional Agent",
    status: "active",
  };
  const findByAgentCode = vi.fn().mockResolvedValue([agent]);
  const findByMobile = vi.fn();
  const lookupAgent = vi.fn();
  const service = createAgentService(
    {
      findByAgentCode,
      findByMobile,
      findByIdOrMobile: vi.fn(),
      detail: vi.fn(),
      appDevice: vi.fn(),
      revokeAppDevice: vi.fn(),
      create: vi.fn(),
      findProfileEmailEnc: vi.fn(),
      mutate: vi.fn(),
      grantIntegrityExemption: vi.fn(),
      revokeIntegrityExemption: vi.fn(),
      listMoneySubmissions: vi.fn(),
      getMoneySubmission: vi.fn(),
    },
    testConfig(),
    { lookupAgent },
    createSealer(testConfig()),
    vi.fn().mockResolvedValue({ email: "none", sms: "sent" }),
  );
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerAgentRoutes(app, service, {
    requireStaff: vi.fn(),
    requirePermission: () => async () => {},
    requireAnyPermission: () => async () => {},
    login: vi.fn(),
    logout: vi.fn(),
    changePassword: vi.fn(),
  });
  try {
    const found = await app.inject("/?mobile=10000003");
    expect(found.statusCode).toBe(200);
    expect(found.json()).toEqual([
      {
        id: agent.id,
        agentCode: "10000003",
        mobileMasked: "******0003",
        name: agent.name,
        status: agent.status,
      },
    ]);
    expect((await app.inject("/?mobile=100000003")).statusCode).toBe(400);
    expect(findByAgentCode).toHaveBeenCalledExactlyOnceWith(10000003n);
    expect(findByMobile).not.toHaveBeenCalled();
    expect(lookupAgent).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});
