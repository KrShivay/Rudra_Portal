import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  registrationListSchema,
  registrationStepSchema,
} from "../../src/core/contract/registration.js";
import { aadhaarValid } from "../../src/core/contract/bc.js";
import {
  createConformanceHarness,
  envVar,
  externalUrl,
  runtimeAvailable,
  sandboxAgentId,
} from "./harness.js";

const fixtureAadhaar = (suffix: string) => {
  for (let index = 0; index < 100; index++) {
    const value = `234567890${String(index).padStart(2, "0")}${suffix}`;
    if (aadhaarValid(value)) return value;
  }
  throw new Error("No Aadhaar test fixture for suffix");
};

describe.skipIf(!runtimeAvailable || !externalUrl || !envVar("CORE_CONTRACT_AGENT_ID"))(
  "draft 46 external registration discovery",
  () => {
    const h = createConformanceHarness();
    it("returns only advertised registrations and their current steps", async () => {
      const root = `/v1/agents/${sandboxAgentId()}/registration`;
      const { body } = await h.call(root, 200, registrationListSchema);
      expect(body.items.length).toBeGreaterThan(0);
      for (const item of body.items) {
        const { body: step } = await h.call(`${root}/${item.option}`, 200, registrationStepSchema);
        if (item.currentStepId) expect(step.stepId).toBe(item.currentStepId);
      }
    });
  },
);

describe.skipIf(!runtimeAvailable || !!externalUrl)(
  "draft 46 registration simulator conformance",
  () => {
    const h = createConformanceHarness();
    const root = (agentId: string) => `/v1/agents/${agentId}/registration`;
    const submit = (path: string, stepId: string, payload: object, clientRef = randomUUID()) =>
      h.call(path, 200, registrationStepSchema, h.post({ stepId, payload, clientRef }));

    it.each([
      ["3", "active"],
      ["1", "rejected_retry"],
      ["2", "rejected"],
    ])("resumes bank registration with steering suffix %s", async (suffix, outcome) => {
      const agentId = randomUUID();
      const path = root(agentId) + "/example_bank";
      const { body: form } = await h.call(path, 200, registrationStepSchema);
      expect(form.kind).toBe("form");
      const payload = { aadhaar: fixtureAadhaar(suffix) };
      const clientRef = randomUUID();
      const [first, concurrentReplay] = await Promise.all([
        submit(path, form.stepId, payload, clientRef),
        submit(path, form.stepId, payload, clientRef),
      ]);
      expect(concurrentReplay.body).toEqual(first.body);
      let challenge = first.body;
      if (challenge.kind !== "otp") throw new Error("Expected OTP step");
      expect(
        await h.problemCode(
          path,
          409,
          h.post({ stepId: form.stepId, payload, clientRef: randomUUID() }),
        ),
      ).toBe("REGISTRATION_STEP_STALE");
      expect((await h.call(path, 200, registrationStepSchema)).body).toEqual(challenge);

      if (suffix === "3") {
        expect(
          await h.problemCode(
            path,
            409,
            h.post({
              stepId: challenge.stepId,
              clientRef: randomUUID(),
              payload: { action: "verify", otp: "123456", challengeId: challenge.challengeId },
            }),
          ),
        ).toBe("REGISTRATION_OTP_EXPIRED");
        challenge = (
          await submit(path, challenge.stepId, {
            action: "resend",
            challengeId: challenge.challengeId,
          })
        ).body;
        if (first.body.kind !== "otp" || challenge.kind !== "otp")
          throw new Error("Expected resend to issue an OTP");
        expect(challenge.challengeId).not.toBe(first.body.challengeId);
      }
      expect(
        await h.problemCode(
          path,
          409,
          h.post({
            stepId: challenge.stepId,
            clientRef: randomUUID(),
            payload: { action: "resend", challengeId: challenge.challengeId },
          }),
        ),
      ).toBe("REGISTRATION_OTP_COOLDOWN");
      expect(
        await h.problemCode(
          path,
          422,
          h.post({
            stepId: challenge.stepId,
            clientRef: randomUUID(),
            payload: { action: "verify", otp: "000000", challengeId: challenge.challengeId },
          }),
        ),
      ).toBe("REGISTRATION_OTP_INVALID");

      let biometric = (
        await submit(path, challenge.stepId, {
          action: "verify",
          otp: "123456",
          challengeId: challenge.challengeId,
        })
      ).body;
      for (const failure of ["rd_missing", "capture_failed"]) {
        const { body: info } = await submit(path, biometric.stepId, { outcome: failure });
        expect(info).toMatchObject({ kind: "info", action: "retry" });
        biometric = (await submit(path, info.stepId, { action: "retry" })).body;
        expect(biometric.kind).toBe("biometric");
      }
      const { body: result } = await submit(path, biometric.stepId, {
        outcome: "captured",
        pidData: "simulated-pid-data",
      });
      const list = (await h.call(root(agentId), 200, registrationListSchema)).body;
      expect(list.items.find(({ option }) => option === "example_bank")).toMatchObject({
        status: outcome === "active" ? "active" : "rejected",
        retryAllowed: outcome === "rejected_retry",
      });
      if (outcome === "rejected_retry") {
        expect((await submit(path, result.stepId, { action: "retry" })).body.kind).toBe("form");
      } else if (outcome === "rejected") {
        expect(
          await h.problemCode(
            path,
            409,
            h.post({
              stepId: result.stepId,
              clientRef: randomUUID(),
              payload: { action: "retry" },
            }),
          ),
        ).toBe("REGISTRATION_RETRY_REFUSED");
      }
    });
  },
);
