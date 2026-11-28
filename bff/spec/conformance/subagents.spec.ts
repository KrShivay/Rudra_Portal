import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { simulatorControlPaths } from "../../src/core/contract/simulator-control.js";
import {
  subAgentDetailSchema,
  subAgentPageSchema,
  subAgentStatesSchema,
} from "../../src/core/contract/subagents.js";
import {
  createConformanceHarness,
  envVar,
  externalUrl,
  missingExternalEnv,
  runtimeAvailable,
} from "./harness.js";

describe.skipIf(!runtimeAvailable)("Core Sub-agents conformance", () => {
  const harness = createConformanceHarness({ closeHttpInSuite: true });
  const { call, control, json, post, problemCode } = harness;
  const base = (agentId: string) => `/v1/agents/${agentId}/subagents`;

  async function seedManager(extra: object = {}) {
    const agentId = randomUUID();
    await control(simulatorControlPaths.subAgentsSeed, { agentId, ...extra });
    return agentId;
  }

  it("lists sub-agent states and rejects agents that are not managers", async () => {
    const stranger = randomUUID();
    const states = (await call(`${base(stranger)}/states`, 200, subAgentStatesSchema)).body;
    expect(states.items.length).toBeGreaterThan(0);

    expect(await problemCode(base(stranger), 403)).toBe("SUBAGENT_NOT_MANAGER");
    expect(
      await problemCode(
        base(stranger),
        403,
        post({
          clientRef: randomUUID(),
          mobile: "9811100099",
          firstName: "Meera",
          lastName: "Sample",
          address: "12 Sample Street",
          state: states.items[0]!.code,
          pinCode: "411001",
        }),
      ),
    ).toBe("SUBAGENT_NOT_MANAGER");
    expect(await problemCode(`${base(stranger)}/${randomUUID()}`, 403)).toBe(
      "SUBAGENT_NOT_MANAGER",
    );
  });

  it.skipIf(missingExternalEnv("CORE_CONTRACT_DISTRIBUTOR_ID"))(
    "lists sub-agents with pagination, enforces validation/not-found, and updates existing sub-agent services (external requires CORE_CONTRACT_DISTRIBUTOR_ID)",
    async () => {
      const managerId = envVar("CORE_CONTRACT_DISTRIBUTOR_ID") ?? (await seedManager());
      const page1 = (await call(`${base(managerId)}?limit=2`, 200, subAgentPageSchema)).body;
      expect(page1.items.length).toBeLessThanOrEqual(2);
      if (page1.nextCursor) {
        const page2 = (
          await call(
            `${base(managerId)}?limit=2&cursor=${page1.nextCursor}`,
            200,
            subAgentPageSchema,
          )
        ).body;
        expect(page2.items.some(({ id }) => page1.items.some((item) => item.id === id))).toBe(
          false,
        );
      }

      expect(await problemCode(`${base(managerId)}?cursor=nope`, 422)).toBe("VALIDATION_ERROR");
      expect(await problemCode(`${base(managerId)}/${randomUUID()}`, 404)).toBe(
        "SUBAGENT_NOT_FOUND",
      );

      const active = page1.items.find((item) => item.status === "active");
      if (active) {
        const detail = (await call(`${base(managerId)}/${active.id}`, 200, subAgentDetailSchema))
          .body;
        const firstService = detail.services[0];
        if (firstService) {
          const toggled = (
            await call(
              `${base(managerId)}/${active.id}/services`,
              200,
              subAgentDetailSchema,
              json("PUT", {
                services: [{ code: firstService.code, enabled: !firstService.enabled }],
              }),
            )
          ).body;
          expect(toggled.services.find(({ code }) => code === firstService.code)?.enabled).toBe(
            !firstService.enabled,
          );
          await call(
            `${base(managerId)}/${active.id}/services`,
            200,
            subAgentDetailSchema,
            json("PUT", { services: [{ code: firstService.code, enabled: firstService.enabled }] }),
          );
        }
      }
    },
  );

  it.skipIf(missingExternalEnv("CORE_CONTRACT_DISTRIBUTOR_ID", "CORE_CONTRACT_SUBAGENT_MOBILE"))(
    "creates a sub-agent idempotently, rejects duplicates/mismatched keys, and locks pending status (external requires CORE_CONTRACT_DISTRIBUTOR_ID & CORE_CONTRACT_SUBAGENT_MOBILE)",
    async () => {
      const managerId = envVar("CORE_CONTRACT_DISTRIBUTOR_ID") ?? (await seedManager());
      const mobile =
        envVar("CORE_CONTRACT_SUBAGENT_MOBILE") ??
        `9${String(Math.floor(100_000_000 + Math.random() * 800_000_000))}`;
      const clientRef = randomUUID();
      const input = {
        clientRef,
        mobile,
        firstName: "Meera",
        lastName: "Sample",
        address: "12 Sample Street, Pune",
        state: "MH",
        pinCode: "411001",
      };

      expect(await problemCode(base(managerId), 422, post(input, randomUUID()))).toBe(
        "VALIDATION_ERROR",
      );
      expect(await problemCode(base(managerId), 422, post({ ...input, mobile: "123" }))).toBe(
        "VALIDATION_ERROR",
      );

      const created = (await call(base(managerId), 201, subAgentDetailSchema, post(input))).body;
      expect(created).toMatchObject({
        status: "pending",
        mobileMasked: `XXXXXX${mobile.slice(-4)}`,
      });
      expect(JSON.stringify(created)).not.toContain(mobile);

      const replay = (await call(base(managerId), 200, subAgentDetailSchema, post(input))).body;
      expect(replay.id).toBe(created.id);
      expect(await problemCode(base(managerId), 409, post({ ...input, firstName: "Other" }))).toBe(
        "IDEMPOTENCY_CONFLICT",
      );
      expect(
        await problemCode(base(managerId), 409, post({ ...input, clientRef: randomUUID() })),
      ).toBe("SUBAGENT_MOBILE_REGISTERED");

      expect(
        (await call(`${base(managerId)}/${created.id}`, 200, subAgentDetailSchema)).body.id,
      ).toBe(created.id);
      expect(
        await problemCode(
          `${base(managerId)}/${created.id}/status`,
          409,
          json("PUT", { status: "active" }),
        ),
      ).toBe("SUBAGENT_STATUS_LOCKED");
    },
  );

  describe.skipIf(Boolean(externalUrl))("Sub-agents (simulator fixtures)", () => {
    it("enforces state/PIN checks, service/limit ceilings, status toggles, filters and cross-manager isolation", async () => {
      const owner = await seedManager({ limit: 3_000_000, services: ["recharge", "bbps", "aeps"] });
      const rival = await seedManager();
      const list = (await call(base(owner), 200, subAgentPageSchema)).body.items;
      const active = list.find((item) => item.status === "active")!;
      const inactive = list.find((item) => item.status === "inactive")!;

      const badInput = {
        clientRef: randomUUID(),
        mobile: "9811100077",
        firstName: "Test",
        lastName: "Agent",
        address: "12 Sample Street",
        state: "ZZ",
        pinCode: "411001",
      };
      expect(await problemCode(base(owner), 422, post(badInput))).toBe("SUBAGENT_STATE_INVALID");
      expect(
        await problemCode(base(owner), 422, post({ ...badInput, state: "MH", pinCode: "411000" })),
      ).toBe("SUBAGENT_PIN_INVALID");

      expect(
        await problemCode(
          `${base(owner)}/${active.id}/services`,
          422,
          json("PUT", { services: [{ code: "settlement", enabled: true }] }),
        ),
      ).toBe("SUBAGENT_SERVICE_NOT_ALLOWED");
      expect(
        await problemCode(
          `${base(owner)}/${active.id}/services`,
          422,
          json("PUT", { services: [{ code: "recharge", enabled: true }], limit: 3_000_001 }),
        ),
      ).toBe("SUBAGENT_LIMIT_TOO_HIGH");

      const deactivated = (
        await call(
          `${base(owner)}/${active.id}/status`,
          200,
          subAgentDetailSchema,
          json("PUT", { status: "inactive", reason: "Paused" }),
        )
      ).body;
      expect(deactivated.status).toBe("inactive");
      expect(
        (
          await call(
            `${base(owner)}/${inactive.id}/status`,
            200,
            subAgentDetailSchema,
            json("PUT", { status: "active" }),
          )
        ).body.status,
      ).toBe("active");

      expect(
        (await call(`${base(owner)}?status=inactive`, 200, subAgentPageSchema)).body.items.map(
          ({ id }) => id,
        ),
      ).toEqual([active.id]);
      expect(await problemCode(`${base(rival)}/${active.id}`, 404)).toBe("SUBAGENT_NOT_FOUND");
      expect(
        await problemCode(
          `${base(rival)}/${active.id}/status`,
          404,
          json("PUT", { status: "active" }),
        ),
      ).toBe("SUBAGENT_NOT_FOUND");
    });
  });
});
