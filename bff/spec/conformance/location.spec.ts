import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { transactionSchema } from "../../src/core/contract/schemas.js";
import {
  createConformanceHarness,
  externalUrl,
  runtimeAvailable,
  sandboxAgentId,
} from "./harness.js";

describe.skipIf(!runtimeAvailable)("Core agent location metadata", () => {
  const { call, json, problemCode, editDatabase } = createConformanceHarness();
  it("validates the header and retains the original transaction fix on replay", async () => {
    const geo = {
      latitude: 19.076,
      longitude: 72.8777,
      accuracyM: 10,
      fixAt: new Date().toISOString(),
      precision: "precise",
      mock: false,
    };
    const body = {
      agentId: sandboxAgentId(),
      clientRef: randomUUID(),
      service: "recharge",
      amount: 100,
      deadline: new Date(Date.now() + 60_000).toISOString(),
      details: { kind: "postpaid", operatorCode: "FICTIONAL", number: "9876543210" },
    };
    const request = (location: unknown) =>
      json("POST", body, {
        "idempotency-key": body.clientRef,
        "x-agent-geo": JSON.stringify(location),
      });
    expect(await problemCode("/v1/transactions", 422, request({ ...geo, latitude: 91 }))).toBe(
      "VALIDATION_ERROR",
    );
    const created = await call("/v1/transactions", 201, transactionSchema, request(geo));
    const replay = await call(
      "/v1/transactions",
      200,
      transactionSchema,
      request({ ...geo, latitude: 20 }),
    );
    expect(replay.body.id).toBe(created.body.id);
    if (!externalUrl) {
      await editDatabase(async (sql) => {
        const [row] = await sql`select geo from transactions where id = ${created.body.id}`;
        expect(row?.geo).toEqual(geo);
      });
    }
  });
});
