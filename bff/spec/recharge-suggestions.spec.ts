import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRechargeSuggestionsReader } from "../src/modules/recharge/suggestions.js";
import { registerRechargeRoutes } from "../src/modules/recharge/routes.js";
import type { Database } from "../src/platform/db.js";
import { mapError } from "../src/platform/errors.js";
import { registerResponseSecurityHeaders } from "../src/platform/security.js";
import { seal } from "../src/platform/sealed.js";
import type { RechargeCatalogue } from "../src/modules/recharge/catalogue.js";

const nowMs = Date.parse("2026-12-12T10:00:00.000Z");
const dayMs = 24 * 60 * 60 * 1000;

const fakeKeyring = {
  encrypt: (plaintext: string) => ({
    version: "1" as const,
    value: Buffer.from(`enc:${plaintext}`, "utf8").toString("base64"),
  }),
  decrypt: (version: string, value: string) => {
    if (version !== "1") throw new Error("bad version");
    const decoded = Buffer.from(value, "base64").toString("utf8");
    if (!decoded.startsWith("enc:")) throw new Error("bad cipher");
    return decoded.slice(4);
  },
};

const catalogue = {
  operators: vi.fn(async ({ kind }: { kind: string }) => ({
    items:
      kind === "dth"
        ? [{ code: "DEMO_DTH", name: "Demo DTH", kind: "dth" }]
        : [
            { code: "EXAMPLE", name: "Example Wireless", kind },
            { code: "FICTIONAL", name: "Fictional Mobile", kind },
          ],
  })),
  circles: vi.fn(async () => ({
    items: [
      { code: "KA", name: "Karnataka" },
      { code: "DL", name: "Delhi" },
    ],
  })),
  lookup: vi.fn(),
  plans: vi.fn(),
} as unknown as RechargeCatalogue;

type FixtureRow = {
  agentId: string;
  service: string;
  state: string;
  kind: string;
  operatorName: string;
  circleName: string | null;
  number: string;
  amount: number;
  completedAt: Date;
};

function makeFakeDatabase(rows: FixtureRow[]): Database {
  const selectCalls: unknown[] = [];
  return {
    db: {
      select: (projection: Record<string, unknown>) => {
        selectCalls.push(projection);
        const isPopular = "count" in projection;
        return {
          from: () => ({
            innerJoin: () => ({
              where: () => {
                if (!isPopular) {
                  return {
                    orderBy: () => ({
                      limit: async (limit: number) =>
                        rows
                          .filter(
                            (r) =>
                              r.service === "recharge" &&
                              r.state === "success" &&
                              r.agentId === "agent-a" &&
                              r.number.endsWith("3210"),
                          )
                          .sort((a, b) => b.completedAt.getTime() - a.completedAt.getTime())
                          .slice(0, limit)
                          .map((r) => ({
                            kind: r.kind,
                            operatorName: r.operatorName,
                            circleName: r.circleName,
                            numberEnc: seal(fakeKeyring, r.number),
                            amount: r.amount,
                            completedAt: r.completedAt,
                          })),
                    }),
                  };
                }
                return {
                  groupBy: () => ({
                    having: () => ({
                      orderBy: () => ({
                        limit: async (limit: number) => {
                          const cutoff = nowMs - 30 * dayMs;
                          const counts = new Map<number, number>();
                          for (const r of rows) {
                            if (
                              r.agentId === "agent-a" &&
                              r.service === "recharge" &&
                              r.state === "success" &&
                              r.completedAt.getTime() >= cutoff &&
                              r.operatorName === "Example Wireless" &&
                              r.circleName === "Karnataka"
                            ) {
                              counts.set(r.amount, (counts.get(r.amount) ?? 0) + 1);
                            }
                          }
                          return [...counts.entries()]
                            .filter(([, count]) => count >= 2)
                            .sort((a, b) => b[1] - a[1] || a[0] - b[0])
                            .slice(0, limit)
                            .map(([amount, count]) => ({ amount, count }));
                        },
                      }),
                    }),
                  }),
                };
              },
            }),
          }),
        };
      },
    },
  } as unknown as Database;
}

describe("createRechargeSuggestionsReader", () => {
  it("returns only this agent's last successful match and top 3 popular amounts in 30 days with count >= 2", async () => {
    const db = makeFakeDatabase([
      // Other agent's more recent recharge to the same number — must be excluded
      {
        agentId: "agent-b",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876543210",
        amount: 99900,
        completedAt: new Date(nowMs - 1 * dayMs),
      },
      // Failed recharge for agent-a — must be excluded
      {
        agentId: "agent-a",
        service: "recharge",
        state: "failed",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876543210",
        amount: 77700,
        completedAt: new Date(nowMs - 1 * dayMs),
      },
      // Different number with same last 4 digits — must not match as `last`
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9111113210",
        amount: 55900,
        completedAt: new Date(nowMs - 1 * dayMs),
      },
      // Actual last successful match for agent-a
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876543210",
        amount: 30900,
        completedAt: new Date(nowMs - 2 * dayMs),
      },
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876500001",
        amount: 30900,
        completedAt: new Date(nowMs - 5 * dayMs),
      },
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876500002",
        amount: 20900,
        completedAt: new Date(nowMs - 3 * dayMs),
      },
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876500003",
        amount: 20900,
        completedAt: new Date(nowMs - 4 * dayMs),
      },
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876500004",
        amount: 20900,
        completedAt: new Date(nowMs - 6 * dayMs),
      },
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876500005",
        amount: 10900,
        completedAt: new Date(nowMs - 7 * dayMs),
      },
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876500006",
        amount: 10900,
        completedAt: new Date(nowMs - 8 * dayMs),
      },
      // Fourth popular amount (outside top 3)
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876500007",
        amount: 5900,
        completedAt: new Date(nowMs - 9 * dayMs),
      },
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876500008",
        amount: 5900,
        completedAt: new Date(nowMs - 10 * dayMs),
      },
      // Older than 30 days — must not count in popular
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876500009",
        amount: 19900,
        completedAt: new Date(nowMs - 31 * dayMs),
      },
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9876500010",
        amount: 19900,
        completedAt: new Date(nowMs - 32 * dayMs),
      },
    ]);

    const read = createRechargeSuggestionsReader(db, catalogue, fakeKeyring, () => nowMs);
    const result = await read(
      "agent-a",
      { number: "9876543210", operatorCode: "EXAMPLE", circleCode: "KA" },
      { requestId: "req-1" },
    );

    expect(result).toEqual({
      last: {
        amount: 30900,
        operatorCode: "EXAMPLE",
        circleCode: "KA",
        at: new Date(nowMs - 2 * dayMs).toISOString(),
      },
      popular: [
        { amount: 20900, count: 3 },
        { amount: 5900, count: 2 },
        { amount: 10900, count: 2 },
      ],
    });
  });

  it("omits last when no exact number match exists", async () => {
    const db = makeFakeDatabase([
      {
        agentId: "agent-a",
        service: "recharge",
        state: "success",
        kind: "prepaid",
        operatorName: "Example Wireless",
        circleName: "Karnataka",
        number: "9111113210",
        amount: 30900,
        completedAt: new Date(nowMs - 2 * dayMs),
      },
    ]);

    const read = createRechargeSuggestionsReader(db, catalogue, fakeKeyring, () => nowMs);
    const result = await read("agent-a", { number: "9876543210" }, { requestId: "req-2" });
    expect(result).toEqual({ popular: [] });
  });
});

describe("GET /portal/recharge/v1/suggestions", () => {
  let app: FastifyInstance;
  const suggestions = vi.fn(async () => ({
    last: {
      amount: 30900,
      operatorCode: "EXAMPLE",
      circleCode: "KA",
      at: "2026-12-10T10:00:00.000Z",
    },
    popular: [{ amount: 20900, count: 3 }],
  }));

  beforeEach(async () => {
    suggestions.mockClear();
    app = Fastify();
    await app.register(cookie);
    registerResponseSecurityHeaders(app);
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.setErrorHandler((error, request, reply) => {
      const problem = mapError(error, request.id);
      return reply.code(problem.status).send(problem);
    });
    const deps = {
      catalogue,
      database: {
        db: {
          select: () => ({
            from: () => ({ where: () => ({ limit: async () => [{ enabled: true }] }) }),
          }),
        },
      },
      factors: { current: async () => ({ session: { agentId: "fixture-agent" } }) },
      redis: { eval: async () => 1, ttl: async () => 42 },
      suggestions,
    } as unknown as Parameters<typeof registerRechargeRoutes>[1];
    await app.register(async (api) => registerRechargeRoutes(api, deps), {
      prefix: "/portal/recharge/v1",
    });
  });

  afterEach(() => app.close());

  it("returns agent-scoped suggestions for a valid number", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/portal/recharge/v1/suggestions?number=9876543210&operatorCode=EXAMPLE&circleCode=KA",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      last: {
        amount: 30900,
        operatorCode: "EXAMPLE",
        circleCode: "KA",
        at: "2026-12-10T10:00:00.000Z",
      },
      popular: [{ amount: 20900, count: 3 }],
    });
    expect(suggestions).toHaveBeenCalledWith(
      "fixture-agent",
      { number: "9876543210", operatorCode: "EXAMPLE", circleCode: "KA" },
      expect.any(Object),
    );
  });

  it("rejects an invalid number with 422", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/portal/recharge/v1/suggestions?number=12",
    });
    expect(response.statusCode).toBe(422);
    expect(suggestions).not.toHaveBeenCalled();
  });
});
