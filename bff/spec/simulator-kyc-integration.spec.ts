import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getContainerRuntimeClient } from "testcontainers";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import {
  agentKycSchema,
  kycSessionSchema,
  partnerKycPageSchema,
} from "../src/core/contract/kyc.js";
import { simulatorControlPaths } from "../src/core/contract/simulator-control.js";
import { buildSimulator } from "../src/core/simulator/app.js";
import { simulatorConfigSchema } from "../src/core/simulator/config.js";
import { kycTestAadhaar } from "../src/core/simulator/kyc.js";
import { migrateSimulator } from "../src/core/simulator/migrate.js";
import { createSimulatorStore } from "../src/core/simulator/store.js";

let dockerAvailable = true;
try {
  await getContainerRuntimeClient();
} catch {
  dockerAvailable = false;
  console.warn("SKIP simulator KYC integration: Docker/container runtime is unavailable.");
}

describe.skipIf(!dockerAvailable)("simulator agent KYC", () => {
  let container: StartedPostgreSqlContainer;
  let app: Awaited<ReturnType<typeof buildSimulator>>;
  const good = "234567890124";
  const pid = "<PidData><Resp qScore='80'/></PidData>";
  const deviceInfo = { dpId: "a", rdsId: "b", mi: "c", dc: "d" };

  beforeAll(async () => {
    container = await new PostgreSqlContainer("postgres:16").start();
    const url = container.getConnectionUri();
    await migrateSimulator(url);
    const config = simulatorConfigSchema.parse({
      SIM_DATABASE_URL: url,
      NODE_ENV: "test",
      DEPLOY_ENV: "test",
      LOG_LEVEL: "silent",
      SIM_RESOLVE_INTERVAL_MS: 600_000,
    });
    app = await buildSimulator(config, { store: createSimulatorStore(config) });
  }, 120_000);
  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  const call = (agentId: string, path: string, payload?: object) =>
    app.inject(
      payload
        ? { method: "POST", url: `/v1/agents/${agentId}/kyc${path}`, payload }
        : { method: "GET", url: `/v1/agents/${agentId}/kyc${path}` },
    );
  const control = (state: string, agentId: string) =>
    app.inject({
      method: "POST",
      url: simulatorControlPaths.kycState,
      payload: { agentIds: [agentId], state },
    });
  const start = async (agentId: string, aadhaar = good) =>
    kycSessionSchema.parse((await call(agentId, "/otp", { aadhaar, consent: true })).json());
  const verify = (agentId: string, sessionRef: string, otp = "123456") =>
    call(agentId, "/otp/verify", { sessionRef, otp });
  const biometric = (agentId: string, sessionRef: string, over: object = {}) =>
    call(agentId, "/biometric", { sessionRef, pidData: pid, deviceInfo, ...over });
  const code = (response: { json: () => { code: string } }) => response.json().code;

  it("runs OTP then biometric to a verified status with a re-KYC date", async () => {
    const agentId = randomUUID();
    expect(agentKycSchema.parse((await call(agentId, "")).json()).status).toBe("not_started");
    const session = await start(agentId);
    expect(session).toMatchObject({ step: "otp", mode: "initial", sendsLeft: 2 });
    expect(session.aadhaarMasked).toBe("XXXXXXXX0124");
    const mid = agentKycSchema.parse((await call(agentId, "")).json());
    expect([mid.status, mid.session?.sessionRef]).toEqual(["in_progress", session.sessionRef]);
    const early = await biometric(agentId, session.sessionRef);
    expect([early.statusCode, code(early)]).toEqual([409, "KYC_SESSION_STATE"]);
    expect(kycSessionSchema.parse((await verify(agentId, session.sessionRef)).json()).step).toBe(
      "biometric",
    );
    const done = agentKycSchema.parse((await biometric(agentId, session.sessionRef)).json());
    expect(done).toMatchObject({ status: "verified", session: null });
    expect(done.partners[0]?.status).toBe("verified");
    expect(new Date(done.rekycDueAt!).getTime()).toBeGreaterThan(Date.now() + 360 * 86_400_000);
    const again = await call(agentId, "/otp", { aadhaar: good, consent: true });
    expect([again.statusCode, code(again)]).toEqual([409, "KYC_ALREADY_VERIFIED"]);
  });

  it("limits wrong OTPs, expiry, resends and cooldown", async () => {
    const agentId = randomUUID();
    const { sessionRef } = await start(agentId);
    const wrong = await verify(agentId, sessionRef, "000000");
    expect([wrong.statusCode, code(wrong)]).toEqual([422, "KYC_OTP_INVALID"]);
    await verify(agentId, sessionRef, "000000");
    await verify(agentId, sessionRef, "000000");
    const locked = await verify(agentId, sessionRef);
    expect([locked.statusCode, code(locked)]).toEqual([429, "KYC_OTP_LIMIT"]);
    const cooling = await call(agentId, "/otp/resend", { sessionRef });
    expect([cooling.statusCode, code(cooling)]).toEqual([429, "KYC_OTP_COOLDOWN"]);
    expect(Number(cooling.headers["retry-after"])).toBeGreaterThan(0);
    await control("expire_otp", agentId);
    const expired = await verify(agentId, sessionRef);
    expect([expired.statusCode, code(expired)]).toEqual([422, "KYC_OTP_EXPIRED"]);
    // Resend works after the cooldown, resets the wrong-OTP count, and stops at three sends.
    const second = await call(agentId, "/otp/resend", { sessionRef });
    expect(kycSessionSchema.parse(second.json()).sendsLeft).toBe(1);
    expect((await verify(agentId, sessionRef)).statusCode).toBe(200);
    const other = randomUUID();
    const open = await start(other);
    for (const sends of [1, 0]) {
      await control("expire_otp", other);
      const resent = await call(other, "/otp/resend", { sessionRef: open.sessionRef });
      expect(kycSessionSchema.parse(resent.json()).sendsLeft).toBe(sends);
    }
    await control("expire_otp", other);
    const limit = await call(other, "/otp/resend", { sessionRef: open.sessionRef });
    expect([limit.statusCode, code(limit)]).toEqual([429, "KYC_OTP_LIMIT"]);
  });

  it("keeps sessions private to their agent", async () => {
    const owner = randomUUID();
    const { sessionRef } = await start(owner);
    const other = await verify(randomUUID(), sessionRef);
    expect([other.statusCode, code(other)]).toEqual([404, "KYC_SESSION_NOT_FOUND"]);
    const replaced = await start(owner);
    const old = await verify(owner, sessionRef);
    expect([old.statusCode, code(old)]).toEqual([404, "KYC_SESSION_NOT_FOUND"]);
    expect((await verify(owner, replaced.sessionRef)).statusCode).toBe(200);
  });

  it("returns the deterministic Aadhaar outcomes", async () => {
    const notFound = await call(randomUUID(), "/otp", {
      aadhaar: kycTestAadhaar.notFound,
      consent: true,
    });
    expect([notFound.statusCode, code(notFound)]).toEqual([422, "KYC_AADHAAR_INVALID"]);
    const down = await call(randomUUID(), "/otp", {
      aadhaar: kycTestAadhaar.bankDownOtp,
      consent: true,
    });
    expect([down.statusCode, down.headers["retry-after"]]).toEqual([503, "5"]);
    const cases = [
      [kycTestAadhaar.mismatch, 422, "KYC_BIOMETRIC_MISMATCH"],
      [kycTestAadhaar.unregistered, 422, "KYC_DEVICE_NOT_REGISTERED"],
      [kycTestAadhaar.bankDownBiometric, 503, "SERVICE_UNAVAILABLE"],
    ] as const;
    for (const [aadhaar, status, expected] of cases) {
      const agentId = randomUUID();
      const { sessionRef } = await start(agentId, aadhaar);
      await verify(agentId, sessionRef);
      const result = await biometric(agentId, sessionRef);
      expect([result.statusCode, code(result)]).toEqual([status, expected]);
    }
    const agentId = randomUUID();
    const { sessionRef } = await start(agentId);
    await verify(agentId, sessionRef);
    const low = await biometric(agentId, sessionRef, { pidData: "<Resp qScore='39'/>" });
    expect([low.statusCode, code(low)]).toEqual([422, "KYC_BIOMETRIC_MISMATCH"]);
    const unreg = await biometric(agentId, sessionRef, {
      deviceInfo: { ...deviceInfo, dc: "UNREG-1" },
    });
    expect(code(unreg)).toBe("KYC_DEVICE_NOT_REGISTERED");
    expect((await biometric(agentId, sessionRef)).statusCode).toBe(200);
  });

  it("ends rejected, restarts, and runs re-KYC", async () => {
    const rejectedAgent = randomUUID();
    const { sessionRef } = await start(rejectedAgent, kycTestAadhaar.rejected);
    await verify(rejectedAgent, sessionRef);
    const rejected = agentKycSchema.parse((await biometric(rejectedAgent, sessionRef)).json());
    expect(rejected).toMatchObject({ status: "rejected", verifiedAt: null });
    expect(rejected.reason?.code).toBe("KYC_DOCUMENT_MISMATCH");
    expect((await start(rejectedAgent)).step).toBe("otp");
    expect(agentKycSchema.parse((await call(rejectedAgent, "")).json()).status).toBe("in_progress");

    const due = randomUUID();
    await control("rekyc_due", due);
    expect(agentKycSchema.parse((await call(due, "")).json()).status).toBe("rekyc_due");
    const rekyc = await start(due);
    expect(rekyc.mode).toBe("rekyc");
    expect(agentKycSchema.parse((await call(due, "")).json()).status).toBe("rekyc_due");
    await verify(due, rekyc.sessionRef);
    const renewed = agentKycSchema.parse((await biometric(due, rekyc.sessionRef)).json());
    expect(renewed.status).toBe("verified");

    await control("reset", due);
    expect(agentKycSchema.parse((await call(due, "")).json()).status).toBe("not_started");
  });

  it("lists pending partner KYC with a cursor and refuses agents without partners", async () => {
    const agentId = randomUUID();
    const denied = await call(agentId, "/partners");
    expect([denied.statusCode, code(denied)]).toEqual([403, "KYC_PARTNER_NOT_ALLOWED"]);
    const seeded = await app.inject({
      method: "POST",
      url: simulatorControlPaths.kycPartners,
      payload: { agentId },
    });
    expect(seeded.statusCode).toBe(204);
    const first = partnerKycPageSchema.parse((await call(agentId, "/partners?limit=2")).json());
    expect(first.items.map(({ status }) => status)).toEqual(["not_started", "in_progress"]);
    expect(first.nextCursor).not.toBeNull();
    const next = partnerKycPageSchema.parse(
      (await call(agentId, `/partners?limit=2&cursor=${first.nextCursor}`)).json(),
    );
    expect(next.items.map(({ status }) => status)).toEqual(["rejected"]);
    expect(next.nextCursor).toBeNull();
    expect((await call(agentId, "/partners?cursor=bad")).statusCode).toBe(422);
  });
});
