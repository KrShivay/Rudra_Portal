import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { describe, expect, it, vi } from "vitest";
import {
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../src/core/contract/client.js";
import { registerWalletRoutes } from "../src/modules/wallet/routes.js";
import type { createFactorService } from "../src/modules/auth/factors.js";
import { mapRequestError } from "../src/platform/errors.js";

const agent = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
async function setup(
  core: Partial<CoreClient>,
  rows: Array<{ id: string; coreId: string | null; service: string }> = [],
) {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((error, req, reply) => {
    const problem = mapRequestError(error, req);
    void reply.code(problem.status).type("application/problem+json").send(problem);
  });
  await app.register(cookie);
  const factors = {
    current: vi.fn().mockResolvedValue({ session: { agentId: agent } }),
  } as unknown as Pick<ReturnType<typeof createFactorService>, "current">;
  const database = {
    db: {
      select: () => ({
        from: () => ({
          where: async () => rows,
        }),
      }),
    },
  };
  await app.register(
    async (api) =>
      registerWalletRoutes(api, {
        factors,
        core: core as CoreClient,
        database: database as never,
      }),
    { prefix: "/portal/wallet/v1" },
  );
  return app;
}
describe("wallet routes", () => {
  it("returns a wallet without agent ID and passes request context", async () => {
    const getWallet = vi.fn().mockResolvedValue({
      agentId: agent,
      currency: "INR",
      balance: 20,
      held: 5,
      available: 15,
      asOf: "2026-01-01T00:00:00Z",
    });
    const app = await setup({ getWallet });
    const response = await app.inject({
      url: "/portal/wallet/v1/wallet",
      headers: { traceparent: "trace" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).not.toHaveProperty("agentId");
    expect(getWallet).toHaveBeenCalledWith(
      agent,
      expect.objectContaining({ traceparent: "trace", requestId: expect.any(String) }),
    );
    await app.close();
  });
  it("maps Core unavailable and missing wallets", async () => {
    const getWallet = vi
      .fn()
      .mockRejectedValueOnce(new CoreUnavailableError("upstream_503", 7))
      .mockRejectedValueOnce(new CoreProblemError(404, "WALLET_NOT_FOUND"));
    const app = await setup({ getWallet });
    const unavailable = await app.inject({
      url: "/portal/wallet/v1/wallet",
      headers: { "Accept-Language": "hi-IN" },
    });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.headers["retry-after"]).toBe("7");
    expect(unavailable.json()).toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      detail: "यह सेवा कुछ समय के लिए उपलब्ध नहीं है। कृपया बाद में फिर कोशिश करें।",
    });
    const missing = await app.inject("/portal/wallet/v1/wallet");
    expect(missing.statusCode).toBe(404);
    expect(missing.json().code).toBe("WALLET_NOT_FOUND");
    await app.close();
  });
  it("omits transaction IDs from statements", async () => {
    const getStatement = vi.fn().mockResolvedValue({
      items: [
        {
          id: "entry",
          transactionId: "internal",
          direction: "credit",
          amount: 1,
          balanceAfter: 1,
          narration: "credit",
          at: "2026-01-01T00:00:00Z",
        },
      ],
      nextCursor: null,
    });
    const app = await setup({ getStatement });
    const response = await app.inject(
      "/portal/wallet/v1/wallet/statement?from=2026-01-01T00%3A00%3A00Z&to=2026-01-02T00%3A00%3A00Z",
    );
    expect(response.statusCode).toBe(200);
    expect(response.json().items[0]).not.toHaveProperty("transactionId");
    await app.close();
  });
  it.each([
    ["date", "asc", ["12", "2", "3", "10"]],
    ["amount", "asc", ["2", "3", "10", "12"]],
    ["amount", "desc", ["12", "10", "3", "2"]],
  ] as const)(
    "sorts the whole statement by %s %s with stable IDs",
    async (sort, direction, expected) => {
      const at = "2026-01-01T12:00:00Z";
      const entry = (id: string, amount: number, timestamp = at) => ({
        id,
        amount,
        at: timestamp,
        transactionId: null,
        narration: "Entry",
        balanceAfter: 500,
        direction: "credit" as const,
      });
      const getStatement = vi
        .fn<CoreClient["getStatement"]>()
        .mockImplementation(async (_agent, { cursor }) =>
          cursor
            ? { items: [entry("2", 5), entry("12", 20, "2026-01-01T11:00:00Z")], nextCursor: null }
            : { items: [entry("10", 5), entry("3", 5)], nextCursor: "core-page-two" },
        );
      const app = await setup({ getStatement });
      const query = {
        from: "2026-01-01T00:00:00Z",
        to: "2026-01-02T00:00:00Z",
        limit: "2",
        sort,
        direction,
      };
      const url = "/portal/wallet/v1/wallet/statement";
      const first = await app.inject({ url, query });
      expect(first.statusCode, first.body).toBe(200);
      expect(first.json().items.map(({ id }: { id: string }) => id)).toEqual(expected.slice(0, 2));
      const second = await app.inject({
        url,
        query: { ...query, cursor: first.json().nextCursor },
      });
      expect(second.statusCode, second.body).toBe(200);
      expect(second.json().items.map(({ id }: { id: string }) => id)).toEqual(expected.slice(2));
      expect(second.json().nextCursor).toBeNull();
      expect(getStatement.mock.calls.map(([id, params]) => [id, params.cursor])).toEqual([
        [agent, undefined],
        [agent, "core-page-two"],
        [agent, undefined],
        [agent, "core-page-two"],
      ]);
      const bad = await app.inject({ url, query: { ...query, sort: "balance" } });
      expect(bad.statusCode).toBe(422);
      await app.close();
    },
  );
  it("resolves transactionReference and service for linked statement rows and returns null for unlinked rows", async () => {
    const txnUuid = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const getStatement = vi.fn().mockResolvedValue({
      items: [
        {
          id: "entry-1",
          transactionId: "core-txn-1",
          direction: "debit",
          amount: 1000,
          balanceAfter: 9000,
          narration: "Recharge",
          at: "2026-01-01T01:00:00Z",
        },
        {
          id: "entry-2",
          transactionId: null,
          direction: "credit",
          amount: 5000,
          balanceAfter: 10000,
          narration: "Adjustment",
          at: "2026-01-01T00:00:00Z",
        },
      ],
      nextCursor: null,
    });
    const app = await setup({ getStatement }, [
      { id: txnUuid, coreId: "core-txn-1", service: "recharge" },
    ]);
    const response = await app.inject(
      "/portal/wallet/v1/wallet/statement?from=2026-01-01T00%3A00%3A00Z&to=2026-01-02T00%3A00%3A00Z",
    );
    expect(response.statusCode).toBe(200);
    expect(response.json().items).toEqual([
      {
        id: "entry-1",
        direction: "debit",
        amount: 1000,
        balanceAfter: 9000,
        narration: "Recharge",
        at: "2026-01-01T01:00:00Z",
        transactionReference: txnUuid,
        service: "recharge",
      },
      {
        id: "entry-2",
        direction: "credit",
        amount: 5000,
        balanceAfter: 10000,
        narration: "Adjustment",
        at: "2026-01-01T00:00:00Z",
        transactionReference: null,
        service: null,
      },
    ]);
    await app.close();
  });
});
