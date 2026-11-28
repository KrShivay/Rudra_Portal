import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  agentKycRecordSchema,
  agentKycSchema,
  kycDocumentFileSchema,
  kycSessionSchema,
  partnerKycPageSchema,
} from "../../src/core/contract/kyc.js";
import { simulatorControlPaths } from "../../src/core/contract/simulator-control.js";
import { coreProblemSchema } from "../../src/core/contract/schemas.js";
import { kycTestAadhaar } from "../../src/core/simulator/kyc.js";
import {
  createConformanceHarness,
  envJson,
  envVar,
  externalUrl,
  missingExternalEnv,
  runtimeAvailable,
  sandboxAgentId,
} from "./harness.js";

describe.skipIf(!runtimeAvailable)("Core KYC conformance", () => {
  const harness = createConformanceHarness({ closeHttpInSuite: true });
  const { call, control, json, problemCode } = harness;
  const base = (agentId: string) => `/v1/agents/${agentId}/kyc`;
  const defaultDeviceInfo = { dpId: "a", rdsId: "b", mi: "c", dc: "d" };

  it("reads initial KYC status, rejects invalid inputs and refuses non-partner agents", async () => {
    const agent = randomUUID();
    const status = (await call(base(agent), 200, agentKycSchema)).body;
    expect(status.status).toBe("not_started");

    expect(
      await problemCode(
        `${base(agent)}/otp`,
        422,
        json("POST", { aadhaar: "234567890125", consent: true }),
      ),
    ).toBe("VALIDATION_ERROR");
    expect(
      await problemCode(
        `${base(agent)}/otp`,
        422,
        json("POST", { aadhaar: "234567890124", consent: false }),
      ),
    ).toBe("VALIDATION_ERROR");
    expect(
      await problemCode(
        `${base(agent)}/otp/verify`,
        422,
        json("POST", { sessionRef: randomUUID(), otp: "12" }),
      ),
    ).toBe("VALIDATION_ERROR");

    expect(await problemCode(`${base(agent)}/partners`, 403)).toBe("KYC_PARTNER_NOT_ALLOWED");
    expect(await problemCode(`${base(agent)}/partners/${randomUUID()}/record`, 403)).toBe(
      "KYC_PARTNER_NOT_ALLOWED",
    );
  });

  it.skipIf(
    missingExternalEnv(
      "CORE_CONTRACT_KYC_AADHAAR",
      "CORE_CONTRACT_KYC_OTP",
      "CORE_CONTRACT_KYC_PID",
    ),
  )(
    "runs OTP and biometric verification, checks cooldown and enforces session ownership (external requires CORE_CONTRACT_KYC_AADHAAR, CORE_CONTRACT_KYC_OTP, CORE_CONTRACT_KYC_PID)",
    async () => {
      const agent = randomUUID();
      const other = randomUUID();
      const aadhaar = envVar("CORE_CONTRACT_KYC_AADHAAR") ?? "234567890124";
      const otp = envVar("CORE_CONTRACT_KYC_OTP") ?? "123456";
      const pidData = envVar("CORE_CONTRACT_KYC_PID") ?? "<PidData><Resp qScore='80'/></PidData>";
      const deviceInfo = envJson("CORE_CONTRACT_KYC_DEVICE_INFO", defaultDeviceInfo);

      const session = (
        await call(
          `${base(agent)}/otp`,
          200,
          kycSessionSchema,
          json("POST", { aadhaar, consent: true }),
        )
      ).body;
      expect(session).toMatchObject({
        step: "otp",
        aadhaarMasked: `XXXXXXXX${aadhaar.slice(-4)}`,
      });
      expect(JSON.stringify(session)).not.toContain(aadhaar);

      expect(
        await problemCode(
          `${base(agent)}/biometric`,
          409,
          json("POST", { sessionRef: session.sessionRef, pidData, deviceInfo }),
        ),
      ).toBe("KYC_SESSION_STATE");

      const cooldown = await harness.raw(
        `${base(agent)}/otp/resend`,
        json("POST", { sessionRef: session.sessionRef }),
      );
      expect(cooldown.status).toBe(429);
      expect(Number(cooldown.headers.get("retry-after"))).toBeGreaterThan(0);

      expect(
        await problemCode(
          `${base(other)}/otp/verify`,
          404,
          json("POST", { sessionRef: session.sessionRef, otp }),
        ),
      ).toBe("KYC_SESSION_NOT_FOUND");

      const afterOtp = (
        await call(
          `${base(agent)}/otp/verify`,
          200,
          kycSessionSchema,
          json("POST", { sessionRef: session.sessionRef, otp }),
        )
      ).body;
      expect(afterOtp.step).toBe("biometric");

      const verified = (
        await call(
          `${base(agent)}/biometric`,
          200,
          agentKycSchema,
          json("POST", { sessionRef: session.sessionRef, pidData, deviceInfo }),
        )
      ).body;
      expect(verified).toMatchObject({ status: "verified", session: null });

      expect(
        await problemCode(`${base(agent)}/otp`, 409, json("POST", { aadhaar, consent: true })),
      ).toBe("KYC_ALREADY_VERIFIED");
    },
  );

  it.skipIf(missingExternalEnv("CORE_CONTRACT_AGENT_ID"))(
    "reads agent KYC record and documents and rejects missing documents (external requires CORE_CONTRACT_AGENT_ID)",
    async () => {
      const agent = sandboxAgentId();
      const record = (await call(`${base(agent)}/record`, 200, agentKycRecordSchema)).body;
      if (record.documents[0]) {
        const doc = record.documents[0];
        const file = (
          await call(`${base(agent)}/documents/${doc.documentId}`, 200, kycDocumentFileSchema)
        ).body;
        expect(file.documentId).toBe(doc.documentId);
        expect(Buffer.from(file.contentBase64, "base64").length).toBe(file.sizeBytes);
      }
      expect(await problemCode(`${base(agent)}/documents/missing_doc_id`, 404)).toBe(
        "KYC_DOCUMENT_NOT_FOUND",
      );
    },
  );

  // Simulator keeps synthesizing records for any UUID to support fixtures and e2e; external sandboxes return 404.
  it.skipIf(!externalUrl)(
    "returns 404 KYC_RECORD_NOT_FOUND for unknown agent and partner KYC records",
    async () => {
      expect(await problemCode(`${base(randomUUID())}/record`, 404)).toBe("KYC_RECORD_NOT_FOUND");
      const distributor = envVar("CORE_CONTRACT_DISTRIBUTOR_ID");
      if (distributor) {
        const response = await harness.raw(`${base(distributor)}/partners/${randomUUID()}/record`);
        expect([403, 404]).toContain(response.status);
        const body = coreProblemSchema.parse(await response.json());
        expect(
          response.status === 404
            ? body.code === "KYC_RECORD_NOT_FOUND"
            : body.code === "KYC_PARTNER_NOT_ALLOWED",
        ).toBe(true);
      }
    },
  );

  describe.skipIf(Boolean(externalUrl))("KYC (simulator fixtures)", () => {
    it("enforces OTP retry/resend limits, deterministic Aadhaar outcomes, re-KYC and partner KYC pagination", async () => {
      const agent = randomUUID();
      const { sessionRef } = (
        await call(
          `${base(agent)}/otp`,
          200,
          kycSessionSchema,
          json("POST", { aadhaar: "234567890124", consent: true }),
        )
      ).body;
      for (let i = 0; i < 3; i++) {
        expect(
          await problemCode(
            `${base(agent)}/otp/verify`,
            422,
            json("POST", { sessionRef, otp: "000000" }),
          ),
        ).toBe("KYC_OTP_INVALID");
      }
      expect(
        await problemCode(
          `${base(agent)}/otp/verify`,
          429,
          json("POST", { sessionRef, otp: "123456" }),
        ),
      ).toBe("KYC_OTP_LIMIT");

      await control(simulatorControlPaths.kycState, { agentIds: [agent], state: "expire_otp" });
      expect(
        await problemCode(
          `${base(agent)}/otp/verify`,
          422,
          json("POST", { sessionRef, otp: "123456" }),
        ),
      ).toBe("KYC_OTP_EXPIRED");
      const resent = (
        await call(`${base(agent)}/otp/resend`, 200, kycSessionSchema, json("POST", { sessionRef }))
      ).body;
      expect(resent.sendsLeft).toBe(1);

      expect(
        await problemCode(
          `${base(randomUUID())}/otp`,
          422,
          json("POST", { aadhaar: kycTestAadhaar.notFound, consent: true }),
        ),
      ).toBe("KYC_AADHAAR_INVALID");
      expect(
        await problemCode(
          `${base(randomUUID())}/otp`,
          503,
          json("POST", { aadhaar: kycTestAadhaar.bankDownOtp, consent: true }),
        ),
      ).toBe("SERVICE_UNAVAILABLE");

      for (const [aadhaar, status, expected] of [
        [kycTestAadhaar.mismatch, 422, "KYC_BIOMETRIC_MISMATCH"],
        [kycTestAadhaar.unregistered, 422, "KYC_DEVICE_NOT_REGISTERED"],
        [kycTestAadhaar.bankDownBiometric, 503, "SERVICE_UNAVAILABLE"],
      ] as const) {
        const subject = randomUUID();
        const started = (
          await call(
            `${base(subject)}/otp`,
            200,
            kycSessionSchema,
            json("POST", { aadhaar, consent: true }),
          )
        ).body;
        await call(
          `${base(subject)}/otp/verify`,
          200,
          kycSessionSchema,
          json("POST", { sessionRef: started.sessionRef, otp: "123456" }),
        );
        expect(
          await problemCode(
            `${base(subject)}/biometric`,
            status,
            json("POST", {
              sessionRef: started.sessionRef,
              pidData: "<PidData><Resp qScore='80'/></PidData>",
              deviceInfo: defaultDeviceInfo,
            }),
          ),
        ).toBe(expected);
      }

      const due = randomUUID();
      await control(simulatorControlPaths.kycState, { agentIds: [due], state: "rekyc_due" });
      const rekyc = (
        await call(
          `${base(due)}/otp`,
          200,
          kycSessionSchema,
          json("POST", { aadhaar: "234567890124", consent: true }),
        )
      ).body;
      expect(rekyc.mode).toBe("rekyc");

      const manager = randomUUID();
      await control(simulatorControlPaths.kycPartners, { agentId: manager });
      const page1 = (await call(`${base(manager)}/partners?limit=2`, 200, partnerKycPageSchema))
        .body;
      expect(page1.items).toHaveLength(2);
      expect(page1.nextCursor).not.toBeNull();
      const page2 = (
        await call(
          `${base(manager)}/partners?limit=2&cursor=${page1.nextCursor!}`,
          200,
          partnerKycPageSchema,
        )
      ).body;
      expect(page2.items).toHaveLength(1);
      expect(page2.nextCursor).toBeNull();

      const partnerRecord = (
        await call(
          `${base(manager)}/partners/${page1.items[0]!.id}/record`,
          200,
          agentKycRecordSchema,
        )
      ).body;
      const partnerFile = (
        await call(
          `${base(manager)}/partners/${page1.items[0]!.id}/documents/${partnerRecord.documents[0]!.documentId}`,
          200,
          kycDocumentFileSchema,
        )
      ).body;
      expect(partnerFile.documentId).toBe(partnerRecord.documents[0]!.documentId);
      expect(await problemCode(`${base(manager)}/partners?cursor=bad`, 422)).toBe(
        "VALIDATION_ERROR",
      );
    });
  });
});
