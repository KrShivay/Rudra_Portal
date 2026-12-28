import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoreProblemError, CoreUnavailableError } from "../src/core/contract/client.js";
import { registerCommissionRoutes } from "../src/modules/commission/routes.js";
import type { ReportFactors } from "../src/modules/refunds/access.js";
import { registerRefundRoutes } from "../src/modules/refunds/routes.js";
import { ApplicationError, mapError } from "../src/platform/errors.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";

const agentId = "00000000-0000-4000-8000-000000000001";
const details = {
  id: "refund-1",
  service: "recharge",
  amount: 25_000,
  status: "reversed",
  requestedAt: "2026-11-21T08:30:00Z",
  creditedAt: "2026-11-21T08:35:00Z",
  refundReference: "RF-1",
  originalTransaction: {
    id: "txn-1",
    amount: 25_000,
    state: "reversed",
    createdAt: "2026-11-21T08:29:00Z",
  },
  reason: "The partner reversed the payment.",
} as const;
const from = "2026-11-01";
const to = "2026-11-21";
const window = `from=${from}&to=${to}`;

let app: FastifyInstance;
afterEach(async () => app?.close());

async function setup() {
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, request, reply) => {
    const problem = mapError(error, request.id);
    void reply.code(problem.status).send(problem);
  });
  await app.register(cookie);
  registerResponseSecurityHeaders(app);
  const current = vi.fn().mockResolvedValue({
    session: { agentId },
    profile: {
      entitlements: [
        { serviceCode: "bbps", enabled: true },
        { serviceCode: "recharge", enabled: true },
        { serviceCode: "settlement", enabled: false },
      ],
    },
  });
  const factors = { current: current as ReportFactors["current"] };
  const core = {
    listRefunds: vi.fn().mockResolvedValue({ items: [details], nextCursor: "next" }),
    getRefund: vi.fn().mockResolvedValue(details),
    getCommissionPlan: vi.fn().mockResolvedValue({
      items: [
        { service: "recharge", label: "Recharge", slabs: [] },
        { service: "settlement", label: "Settlement", slabs: [] },
      ],
    }),
    getCommissionEarnings: vi.fn().mockResolvedValue({
      from,
      to,
      earned: 125,
      items: [{ service: "bbps", earned: 125, transactionCount: 1 }],
    }),
  };
  await app.register(async (api) => registerRefundRoutes(api, { core, factors }), {
    prefix: "/portal/transactions/v1",
  });
  await app.register(async (api) => registerCommissionRoutes(api, { core, factors }), {
    prefix: "/portal/commission/v1",
  });
  return { current, core };
}

describe("agent report routes", () => {
  it("scopes refund pages to the session and permitted filters, and returns a summary", async () => {
    const { current, core } = await setup();
    const response = await app.inject({
      url: `/portal/transactions/v1/refunds?${window}&status=reversed&limit=10&cursor=opaque&agentId=someone-else`,
      headers: { cookie: "__Host-sid=example", traceparent: "trace" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(current).toHaveBeenCalledWith("example", true);
    expect(core.listRefunds).toHaveBeenCalledWith(
      agentId,
      {
        from,
        to,
        status: "reversed",
        limit: 10,
        cursor: "opaque",
        services: "recharge,bbps,bc,settlement,aeps",
      },
      { requestId: expect.any(String), traceparent: "trace" },
    );
    expect(response.json()).toEqual({
      items: [
        {
          id: details.id,
          service: details.service,
          status: details.status,
          amount: details.amount,
          requestedAt: details.requestedAt,
        },
      ],
      nextCursor: "next",
    });
    core.listRefunds.mockResolvedValueOnce({
      items: [{ ...details, service: "settlement" }],
      nextCursor: null,
    });
    const disabledService = await app.inject(
      `/portal/transactions/v1/refunds?${window}&service=settlement`,
    );
    expect(disabledService.statusCode).toBe(200);
    expect(core.listRefunds).toHaveBeenCalledTimes(2);
  });

  it("returns refund details even for disabled services and maps Core errors", async () => {
    const { core } = await setup();
    core.getRefund
      .mockResolvedValueOnce({ ...details, service: "settlement" })
      .mockRejectedValueOnce(new CoreProblemError(404, "NOT_FOUND"))
      .mockRejectedValueOnce(new CoreUnavailableError("connect_failed"));
    const url = "/portal/transactions/v1/refunds/refund-1";
    expect((await app.inject(url)).statusCode).toBe(200);
    expect((await app.inject(url)).statusCode).toBe(404);
    expect((await app.inject(url)).json()).toMatchObject({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
    });
    expect((await app.inject(url)).json()).toEqual(details);
    expect(core.getRefund).toHaveBeenLastCalledWith(agentId, "refund-1", {
      requestId: expect.any(String),
    });
  });

  it("filters the plan and forwards the earnings scope to Core", async () => {
    const { core } = await setup();
    const plan = await app.inject("/portal/commission/v1/commission/plan");
    expect(plan.json().items).toEqual([{ service: "recharge", label: "Recharge", slabs: [] }]);
    const earnings = await app.inject(`/portal/commission/v1/commission/earnings?${window}`);
    expect(earnings.statusCode).toBe(200);
    expect(earnings.json()).toMatchObject({ earned: 125, from, to });
    expect(core.getCommissionEarnings).toHaveBeenCalledWith(
      agentId,
      { from, to, services: "recharge,bbps,settlement" },
      { requestId: expect.any(String) },
    );
    core.getCommissionEarnings.mockResolvedValueOnce({ from, to, earned: 3200, items: [] });
    expect(
      (await app.inject(`/portal/commission/v1/commission/earnings?${window}`)).statusCode,
    ).toBe(503);
  });

  it("requires an active session and rejects invalid IST windows before calling Core", async () => {
    const { current, core } = await setup();
    current.mockRejectedValueOnce(
      new ApplicationError(401, "SESSION_EXPIRED", "Session expired", {
        reason: "TEST_SESSION_EXPIRED",
      }),
    );
    expect((await app.inject("/portal/commission/v1/commission/plan")).statusCode).toBe(401);
    current.mockRejectedValueOnce(
      new ApplicationError(403, "TWO_FACTOR_REQUIRED", "Second factor required", {
        reason: "TEST_TWO_FACTOR_REQUIRED",
      }),
    );
    expect((await app.inject(`/portal/transactions/v1/refunds?${window}`)).statusCode).toBe(403);
    expect(
      (await app.inject(`/portal/transactions/v1/refunds?${window}&limit=101`)).statusCode,
    ).toBe(422);
    expect(
      (await app.inject("/portal/commission/v1/commission/earnings?from=2026-11-01&to=2026-12-02"))
        .statusCode,
    ).toBe(422);
    expect(core.getCommissionPlan).not.toHaveBeenCalled();
    expect(core.getCommissionEarnings).not.toHaveBeenCalled();
    expect(core.listRefunds).not.toHaveBeenCalled();
  });
});
