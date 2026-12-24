import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { describe, expect, it, vi } from "vitest";
import { registerDashboardRoutes } from "../src/modules/dashboard/routes.js";
import { createDashboardService } from "../src/modules/dashboard/service.js";
import { mapError } from "../src/platform/errors.js";

describe("dashboard home routes", () => {
  it("returns tiles with nullable incident status", async () => {
    const app = Fastify();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.setErrorHandler((error, req, reply) => {
      const problem = mapError(error, req.id);
      void reply.code(problem.status).type("application/problem+json").send(problem);
    });
    await app.register(cookie);
    const factors = {
      current: vi.fn().mockResolvedValue({
        profile: {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          entitlements: [{ serviceCode: "recharge", enabled: true }],
        },
      }),
    };
    const repo = {
      tiles: vi.fn().mockResolvedValue([
        {
          code: "recharge",
          titleKey: "services.recharge",
          icon: "phone",
          route: "/recharge",
          remote: "recharge",
        },
      ]),
      activeIncidents: vi.fn().mockResolvedValue([]),
      banners: vi.fn().mockResolvedValue([]),
      notices: vi.fn().mockResolvedValue([]),
      recentTransactions: vi.fn().mockResolvedValue([]),
      summaryRows: vi.fn().mockResolvedValue([]),
    };
    await app.register(
      async (api) =>
        registerDashboardRoutes(api, factors as never, createDashboardService(repo as never)),
      { prefix: "/portal/dashboard/v1" },
    );
    const response = await app.inject("/portal/dashboard/v1/home");
    expect(response.statusCode).toBe(200);
    expect(response.json().tiles).toEqual([
      {
        code: "recharge",
        titleKey: "services.recharge",
        icon: "phone",
        route: "/recharge",
        remote: "recharge",
        available: true,
        incident: null,
      },
    ]);
    await app.close();
  });

  it("maps active incidents onto matching tiles and falls back to null on failure", async () => {
    const profile = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      entitlements: [{ serviceCode: "recharge", enabled: true }],
    };
    const repo = {
      tiles: vi.fn().mockResolvedValue([
        {
          code: "recharge",
          titleKey: "services.recharge",
          icon: "phone",
          route: "/recharge",
          remote: "recharge",
        },
        {
          code: "bbps",
          titleKey: "services.bbps",
          icon: "receipt",
          route: "/bbps",
          remote: "bbps",
        },
      ]),
      activeIncidents: vi
        .fn()
        .mockResolvedValue([{ serviceCode: "recharge", status: "down", message: "Bank outage" }]),
      banners: vi.fn().mockResolvedValue([]),
      notices: vi.fn().mockResolvedValue([]),
      recentTransactions: vi.fn().mockResolvedValue([]),
      summaryRows: vi.fn().mockResolvedValue([]),
    };
    const service = createDashboardService(repo as never);
    const logFailure = vi.fn();

    const ok = await service.home(profile as never, logFailure);
    expect(ok.tiles.map((tile) => ({ code: tile.code, incident: tile.incident }))).toEqual([
      { code: "recharge", incident: { status: "down", message: "Bank outage" } },
      { code: "bbps", incident: null },
    ]);
    expect(logFailure).not.toHaveBeenCalled();

    repo.activeIncidents.mockRejectedValueOnce(new Error("db down"));
    const fallback = await service.home(profile as never, logFailure);
    expect(fallback.tiles.map((tile) => tile.incident)).toEqual([null, null]);
    expect(logFailure).toHaveBeenCalledWith("incidents");
  });
});
