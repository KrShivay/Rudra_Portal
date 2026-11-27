import { expect, it, vi } from "vitest";
import { CoreProblemError } from "../src/core/contract/client.js";
import { coreOperations } from "../src/core/contract/paths.js";
import {
  createSubAgentSchema,
  subAgentDetailSchema,
  subAgentInputSchema,
  subAgentQuerySchema,
  subAgentServicesInputSchema,
  subAgentStatusInputSchema,
} from "../src/core/contract/subagents.js";
import { createHttpCoreClient } from "../src/core/http-client.js";
import { testConfig } from "./helpers.js";

const agentId = "00000000-0000-4000-8000-000000000001";
const subAgentId = "00000000-0000-4000-8000-000000000002";
const clientRef = "00000000-0000-4000-8000-000000000003";
const input = {
  mobile: "9811100001",
  firstName: "Meera",
  lastName: "Sample",
  address: "12 Sample Street",
  state: "MH",
  pinCode: "411001",
};
const detail = {
  id: subAgentId,
  name: "Meera Sample",
  mobileMasked: "XXXXXX0001",
  status: "pending",
  createdAt: "2026-11-21T09:00:00.000Z",
  enabledServices: [],
  firstName: "Meera",
  lastName: "Sample",
  address: "12 Sample Street",
  state: { code: "MH", name: "Maharashtra" },
  pinCode: "411001",
  limit: 0,
  managerLimit: 10_000_000,
  services: [{ code: "recharge", name: "Recharge", enabled: false }],
};

it("validates the sub-agent request bodies", () => {
  expect(subAgentInputSchema.safeParse(input).success).toBe(true);
  for (const change of [
    { mobile: "1234567890" },
    { mobile: "98111000" },
    { firstName: " " },
    { state: "Maharashtra" },
    { pinCode: "011001" },
    { extra: 1 },
  ])
    expect(subAgentInputSchema.safeParse({ ...input, ...change }).success).toBe(false);
  expect(createSubAgentSchema.safeParse({ ...input, clientRef }).success).toBe(true);
  expect(subAgentStatusInputSchema.safeParse({ status: "inactive", reason: "Left" }).success).toBe(
    true,
  );
  expect(subAgentStatusInputSchema.safeParse({ status: "pending" }).success).toBe(false);
  const services = [{ code: "recharge", enabled: true }];
  expect(subAgentServicesInputSchema.safeParse({ services, limit: 1000 }).success).toBe(true);
  for (const bad of [
    { services: [] },
    { services: [...services, ...services] },
    { services: [{ code: "unknown", enabled: true }] },
    { services, limit: -1 },
  ])
    expect(subAgentServicesInputSchema.safeParse(bad).success).toBe(false);
  expect(subAgentQuerySchema.parse({}).limit).toBe(25);
  expect(subAgentDetailSchema.safeParse(detail).success).toBe(true);
  expect(subAgentDetailSchema.safeParse({ ...detail, mobileMasked: "9811100001" }).success).toBe(
    false,
  );
});

it("defines the sub-agent operations with one idempotent create", () => {
  const ids = [
    "listSubAgentStates",
    "listSubAgents",
    "createSubAgent",
    "getSubAgent",
    "setSubAgentStatus",
    "updateSubAgentServices",
  ] as const;
  for (const id of ids) expect(coreOperations[id].path).toContain("/v1/agents/:agentId/subagents");
  expect(coreOperations.createSubAgent).toMatchObject({
    method: "POST",
    requiresIdempotencyKey: true,
  });
  expect(coreOperations.setSubAgentStatus.method).toBe("PUT");
  expect(coreOperations.updateSubAgentServices.method).toBe("PUT");
  expect(ids.filter((id) => "requiresIdempotencyKey" in coreOperations[id])).toEqual([
    "createSubAgent",
  ]);
});

it("calls the sub-agent paths, sends the key on create and reports a replay", async () => {
  const fetcher = vi.fn<typeof fetch>();
  fetcher.mockResolvedValueOnce(Response.json({ items: [{ code: "MH", name: "Maharashtra" }] }));
  fetcher.mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  fetcher.mockResolvedValueOnce(Response.json(detail, { status: 201 }));
  fetcher.mockResolvedValueOnce(Response.json(detail, { status: 200 }));
  fetcher.mockResolvedValueOnce(Response.json(detail));
  fetcher.mockResolvedValueOnce(Response.json({ ...detail, status: "inactive" }));
  fetcher.mockResolvedValueOnce(Response.json(detail));
  const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
  const context = { requestId: "example-request" };
  try {
    await core.listSubAgentStates(agentId, context);
    await core.listSubAgents(agentId, { limit: 10, search: "meera" }, context);
    const first = await core.createSubAgent(agentId, { ...input, clientRef }, context);
    const replay = await core.createSubAgent(agentId, { ...input, clientRef }, context);
    expect([first.replayed, replay.replayed]).toEqual([false, true]);
    await core.getSubAgent(agentId, subAgentId, context);
    await core.setSubAgentStatus(agentId, subAgentId, { status: "inactive" }, context);
    await core.updateSubAgentServices(
      agentId,
      subAgentId,
      { services: [{ code: "recharge", enabled: true }] },
      context,
    );
    const base = `/v1/agents/${agentId}/subagents`;
    expect(
      fetcher.mock.calls.map(([url, init]) => [
        new URL(String(url)).pathname + new URL(String(url)).search,
        init?.method,
      ]),
    ).toEqual([
      [`${base}/states`, "GET"],
      [`${base}?search=meera&limit=10`, "GET"],
      [base, "POST"],
      [base, "POST"],
      [`${base}/${subAgentId}`, "GET"],
      [`${base}/${subAgentId}/status`, "PUT"],
      [`${base}/${subAgentId}/services`, "PUT"],
    ]);
    const headers = (index: number) =>
      new Headers(fetcher.mock.calls[index]![1]?.headers as Record<string, string>);
    expect(headers(2).get("idempotency-key")).toBe(clientRef);
    expect(headers(5).get("idempotency-key")).toBeNull();
    expect(JSON.parse(String(fetcher.mock.calls[2]![1]?.body))).toMatchObject({ clientRef });
  } finally {
    await core.close();
  }
});

it("surfaces Core sub-agent problems with their code", async () => {
  const fetcher = vi.fn<typeof fetch>();
  fetcher.mockResolvedValueOnce(
    Response.json(
      {
        type: "about:blank",
        title: "x",
        status: 409,
        code: "SUBAGENT_MOBILE_REGISTERED",
        detail: "x",
        requestId: "r",
      },
      { status: 409 },
    ),
  );
  const core = createHttpCoreClient(testConfig(), { fetch: fetcher });
  try {
    const error = await core
      .createSubAgent(agentId, { ...input, clientRef }, { requestId: "r" })
      .catch((failure: unknown) => failure);
    expect(error).toBeInstanceOf(CoreProblemError);
    expect(error).toMatchObject({ status: 409, code: "SUBAGENT_MOBILE_REGISTERED" });
  } finally {
    await core.close();
  }
});
