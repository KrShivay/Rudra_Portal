import { execFile } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";
import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { accounts, Applicant, newMobile, newPan } from "../onboarding/applicant";
import { withKycStaff } from "../onboarding/kyc";
import { apiUrl, readCaptcha, readOtp } from "../support/helpers";
import { adminApiOrigin, adminOrigin, localSecrets } from "../support/local-deploy";
import { credential } from "../support/session";
import { samplePng } from "../onboarding/applicant";

const exec = promisify(execFile);

export const salesArtifactsDir = resolve(__dirname, "../../test-results/sales");
export const salesStorageStatePath = resolve(salesArtifactsDir, "web-storage-state.json");
export const salesSeedCachePath = resolve(salesArtifactsDir, "field-seed.json");
export const salesReportCachePath = resolve(salesArtifactsDir, "drilldown-report.json");
const SEED_CACHE_MAX_AGE_MS = 10 * 60 * 1000;

export interface FieldSeedResult {
  employeeId: string;
  leadId: string;
  leadRmn: string;
  leadShopName: string;
  visitId: string;
  punched: boolean;
  alreadyOpenPunch: boolean;
  trailSeqs: [number, number];
  trailAddresses: [string, string];
  joinerAgentId: string;
  joinerRmn: string;
  joinerShopName: string;
  joinerCustomerName: string;
  contactedLoanId: string;
  createdAtMs: number;
}

export interface DrilldownReportInfo {
  reportId: string;
  nameEn: string;
  groupEn: string;
  createdAtMs: number;
}

export async function readSalesOtp(mobile: string) {
  const { stdout } = await exec("bash", [resolve(__dirname, "../../deploy/local/otp.sh"), mobile], {
    timeout: 20_000,
  });
  const match = stdout.trim().match(/^(\d{6})\b/);
  if (!match) throw new Error(`No 6-digit OTP returned for ${mobile}`);
  return match[1]!;
}

const geoHeader = () => `12.9716,77.5946,10,${Date.now()},precise,real`;

function makeDeviceKey() {
  const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  return pair.publicKey.export({ format: "der", type: "spki" }).toString("base64");
}

function errorCode(json: unknown): string {
  if (json && typeof json === "object" && "code" in json && typeof json.code === "string") {
    return json.code;
  }
  return "UNKNOWN";
}

function unexpected(method: string, path: string, status: number, json: unknown): Error {
  return new Error(`${method} ${path} failed with status ${status} (code=${errorCode(json)})`);
}

interface FieldResp {
  status: number;
  ok: boolean;
  json: unknown;
}

async function fieldCall(
  api: APIRequestContext,
  method: "GET" | "POST",
  path: string,
  opts: {
    headers?: Record<string, string>;
    data?: unknown;
  } = {},
): Promise<FieldResp> {
  const res =
    method === "GET"
      ? await api.get(path, { headers: opts.headers })
      : await api.post(path, { headers: opts.headers, data: opts.data });
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status(), ok: res.ok(), json };
}

function readFreshSeedCache(): FieldSeedResult | null {
  if (!existsSync(salesSeedCachePath)) return null;
  const ageMs = Date.now() - statSync(salesSeedCachePath).mtimeMs;
  if (ageMs > SEED_CACHE_MAX_AGE_MS) return null;
  try {
    const parsed = JSON.parse(readFileSync(salesSeedCachePath, "utf8")) as FieldSeedResult;
    if (
      parsed.employeeId &&
      parsed.leadId &&
      parsed.visitId &&
      parsed.joinerAgentId &&
      parsed.joinerRmn &&
      parsed.contactedLoanId &&
      Array.isArray(parsed.trailSeqs) &&
      parsed.trailSeqs.length === 2
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function writeJsonCache(path: string, value: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2), "utf8");
}

function readFreshReportCache(): DrilldownReportInfo | null {
  if (!existsSync(salesReportCachePath)) return null;
  const ageMs = Date.now() - statSync(salesReportCachePath).mtimeMs;
  if (ageMs > SEED_CACHE_MAX_AGE_MS) return null;
  try {
    const parsed = JSON.parse(readFileSync(salesReportCachePath, "utf8")) as DrilldownReportInfo;
    if (parsed.reportId && parsed.nameEn) return parsed;
  } catch {
    return null;
  }
  return null;
}

async function pollUntil<T>(
  fn: () => Promise<T | null>,
  label: string,
  timeoutMs = 30_000,
  intervalMs = 1_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await fn();
    if (value !== null) return value;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

/**
 * Signs in once as the fictional field employee (E2E-SH-1 / 9999109003) using the real HTTPS
 * /field/auth/v1/* API, then creates:
 * - attendance punch + non-repeating trail points
 * - a prospect lead with shop photo + a visit with shop photo
 * - a second lead taken through assisted onboarding + KYC approval -> approved joiner
 * - a call recorded on overdue loan E2E-LOAN-001 (so notContactedSince narrows the list)
 * Zero SQL. Throws on every unexpected status with method, path, status and `code` only.
 */
export async function seedFieldActivity(mobile = "9999109003"): Promise<FieldSeedResult> {
  const cached = readFreshSeedCache();
  if (cached) return cached;

  const api = await pwRequest.newContext({ baseURL: apiUrl(), ignoreHTTPSErrors: true });
  try {
    const cap = await fieldCall(api, "GET", "/field/auth/v1/captcha");
    if (!cap.ok) throw unexpected("GET", "/field/auth/v1/captcha", cap.status, cap.json);
    const capBody = cap.json as { id: string };
    const answer = await readCaptcha(capBody.id);

    const login = await fieldCall(api, "POST", "/field/auth/v1/login", {
      headers: { "x-geo": geoHeader() },
      data: { mobile, captcha: { id: capBody.id, answer } },
    });
    if (!login.ok) throw unexpected("POST", "/field/auth/v1/login", login.status, login.json);
    const loginBody = login.json as { challengeId: string };
    const otp = await readSalesOtp(mobile);

    const verifyPath = `/field/auth/v1/challenge/${loginBody.challengeId}/otp/verify`;
    const verify = await fieldCall(api, "POST", verifyPath, {
      headers: { "x-geo": geoHeader() },
      data: { code: otp },
    });
    if (!verify.ok) throw unexpected("POST", verifyPath, verify.status, verify.json);

    const bind = await fieldCall(api, "POST", "/field/auth/v1/device", {
      headers: { "x-geo": geoHeader() },
      data: {
        challengeId: loginBody.challengeId,
        installId: `e2e-install-${randomUUID().slice(0, 8)}`,
        publicKey: makeDeviceKey(),
        model: "E2E-Playwright",
        appVersion: "1.0.0",
      },
    });
    if (!bind.ok) throw unexpected("POST", "/field/auth/v1/device", bind.status, bind.json);
    const bindBody = bind.json as { accessToken: string; deviceId: string };
    const authHeaders = {
      authorization: `Bearer ${bindBody.accessToken}`,
      "x-geo": geoHeader(),
    };

    const me = await fieldCall(api, "GET", "/field/me/v1/", { headers: authHeaders });
    if (!me.ok) throw unexpected("GET", "/field/me/v1/", me.status, me.json);
    const employeeId = (me.json as { employeeId: string }).employeeId;

    const sdkSess = await fieldCall(api, "POST", "/field/attendance/v1/sdk-session", {
      headers: authHeaders,
      data: {},
    });
    if (!sdkSess.ok) {
      throw unexpected("POST", "/field/attendance/v1/sdk-session", sdkSess.status, sdkSess.json);
    }
    const sdkToken = (sdkSess.json as { token: string }).token;

    const uploadPhoto = async (): Promise<string> => {
      const res = await api.post("/sdk/files/v1", {
        headers: {
          authorization: `Bearer ${sdkToken}`,
          "x-geo": geoHeader(),
          "content-type": "image/png",
        },
        data: samplePng(),
      });
      const text = await res.text();
      let json: unknown;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!res.ok()) throw unexpected("POST", "/sdk/files/v1", res.status(), json);
      const body = json as { id?: string; fileId?: string; fileRef?: string };
      const ref = body.fileId ?? body.fileRef ?? body.id;
      if (!ref) throw new Error("POST /sdk/files/v1 returned no file reference");
      return ref;
    };

    // Attendance punch-in: only 409 SALES_PUNCH_OPEN may count as already punched.
    const selfieId = await uploadPhoto();
    const punch = await fieldCall(api, "POST", "/sdk/attendance/v1/events", {
      headers: {
        authorization: `Bearer ${sdkToken}`,
        "x-geo": geoHeader(),
        "idempotency-key": randomUUID(),
      },
      data: {
        eventType: "check_in",
        livenessPassed: true,
        selfieFileRef: selfieId,
      },
    });
    let alreadyOpenPunch = false;
    if (!punch.ok) {
      if (punch.status === 409 && errorCode(punch.json) === "SALES_PUNCH_OPEN") {
        alreadyOpenPunch = true;
      } else {
        throw unexpected("POST", "/sdk/attendance/v1/events", punch.status, punch.json);
      }
    }

    // Epoch seconds fit the 32-bit column, so trail sequence numbers do not repeat across runs.
    const baseSeq = Math.floor(Date.now() / 1000);
    const trailSeqs: [number, number] = [baseSeq, baseSeq + 1];
    const tag = String(baseSeq).slice(-5);
    const trailAddresses: [string, string] = [`MG Road Pt1 #${tag}`, `Brigade Road Pt2 #${tag}`];
    // The day view leaves out points after the 20:00 IST end of tracking, so an evening run
    // places them just before it.
    const istDate = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    const now = Math.min(Date.now(), Date.parse(`${istDate}T19:59:00+05:30`));
    const trail = await fieldCall(api, "POST", "/sdk/location/v1/trail", {
      headers: {
        authorization: `Bearer ${sdkToken}`,
        "x-geo": geoHeader(),
      },
      data: {
        points: [
          {
            deviceId: bindBody.deviceId,
            seq: trailSeqs[0],
            lat: 12.9716,
            lon: 77.5946,
            accuracyM: 8,
            fixTime: new Date(now - 60_000).toISOString(),
            provider: "gps",
            isMock: false,
            address: trailAddresses[0],
          },
          {
            deviceId: bindBody.deviceId,
            seq: trailSeqs[1],
            lat: 12.9725,
            lon: 77.5955,
            accuracyM: 10,
            fixTime: new Date(now - 10_000).toISOString(),
            provider: "gps",
            isMock: false,
            address: trailAddresses[1],
          },
        ],
      },
    });
    if (!trail.ok) throw unexpected("POST", "/sdk/location/v1/trail", trail.status, trail.json);

    // Lead with shop photo.
    const leadPhotoId = await uploadPhoto();
    const leadRmn = `98765${String(10000 + (Date.now() % 89999)).slice(-5)}`;
    const leadShopName = `Kiran Kirana ${tag}`;
    const lead = await fieldCall(api, "POST", "/field/leads/v1", {
      headers: {
        ...authHeaders,
        "idempotency-key": randomUUID(),
      },
      data: {
        customerType: "merchant",
        outcome: "prospect",
        customerName: `Kiran E2E ${tag}`,
        shopName: leadShopName,
        rmn: leadRmn,
        shopPhotoFileId: leadPhotoId,
        shopAddress: "42 MG Road",
        pincode: "560001",
        city: "Bengaluru",
        district: "Bengaluru Urban",
        state: "Karnataka",
        businessType: "kirana",
        businessPotential: "high",
        nextVisitAt: new Date(Date.now() + 86_400_000).toISOString(),
        productsInterested: ["aeps", "bbps"],
      },
    });
    if (!lead.ok) throw unexpected("POST", "/field/leads/v1", lead.status, lead.json);
    const leadId = (lead.json as { id: string }).id;

    // Visit with shop photo on the newly created lead.
    const visitPhotoId = await uploadPhoto();
    const opts = await fieldCall(api, "GET", "/field/visits/v1/options", {
      headers: authHeaders,
    });
    if (!opts.ok) throw unexpected("GET", "/field/visits/v1/options", opts.status, opts.json);
    const outcomes = (opts.json as { outcomes?: Array<{ value: string }> }).outcomes ?? [];
    const firstOutcome = outcomes[0]?.value;
    if (!firstOutcome) throw new Error("GET /field/visits/v1/options returned no outcomes");

    const visit = await fieldCall(api, "POST", "/field/visits/v1", {
      headers: {
        ...authHeaders,
        "idempotency-key": randomUUID(),
      },
      data: {
        subjectType: "lead",
        subjectId: leadId,
        shopPhotoFileId: visitPhotoId,
        outcome: firstOutcome,
        remarks: `E2E visit ${tag}`,
      },
    });
    if (!visit.ok) throw unexpected("POST", "/field/visits/v1", visit.status, visit.json);
    const visitId = (visit.json as { id: string }).id;

    // Assisted onboarding lead -> KYC approval -> approved joiner visible in Sales web.
    const joinerRmn = newMobile();
    const joinerPan = newPan();
    const joinerCustomerName = "Ravi Fictional";
    const joinerShopName = `Ravi Joiner ${tag}`;
    const joinerPhotoId = await uploadPhoto();
    const joinerLead = await fieldCall(api, "POST", "/field/leads/v1", {
      headers: {
        ...authHeaders,
        "idempotency-key": randomUUID(),
      },
      data: {
        customerType: "agent",
        outcome: "onboarding",
        customerName: joinerCustomerName,
        shopName: joinerShopName,
        rmn: joinerRmn,
        shopPhotoFileId: joinerPhotoId,
        shopAddress: "15 Brigade Road",
        pincode: "560001",
        city: "Bengaluru",
        district: "Bengaluru Urban",
        state: "Karnataka",
        businessType: "kirana",
        businessPotential: "high",
        productsInterested: ["aeps", "bbps"],
      },
    });
    if (!joinerLead.ok) {
      throw unexpected("POST", "/field/leads/v1", joinerLead.status, joinerLead.json);
    }
    const joinerLeadId = (joinerLead.json as { id: string }).id;

    const ticketRes = await fieldCall(api, "POST", "/field/onboarding/v1/assist-tickets", {
      headers: authHeaders,
      data: { leadId: joinerLeadId },
    });
    if (!ticketRes.ok) {
      throw unexpected(
        "POST",
        "/field/onboarding/v1/assist-tickets",
        ticketRes.status,
        ticketRes.json,
      );
    }
    const assistTicket = (ticketRes.json as { ticket: string }).ticket;

    const applicant = new Applicant(api, joinerRmn, "agent", joinerPan);
    const started = await fieldCall(api, "POST", "/sdk/onboarding/v1/sessions", {
      data: { mobile: joinerRmn, pan: joinerPan, locale: "en", assistTicket },
    });
    if (!started.ok) {
      throw unexpected("POST", "/sdk/onboarding/v1/sessions", started.status, started.json);
    }
    const startBody = started.json as { sessionId: string; challengeId: string };
    const otpVerifyPath = `/sdk/onboarding/v1/sessions/${startBody.sessionId}/otp/verify`;
    const applicantOtp = await readOtp(startBody.challengeId);
    const verified = await fieldCall(api, "POST", otpVerifyPath, {
      data: { otp: applicantOtp },
    });
    if (!verified.ok) throw unexpected("POST", otpVerifyPath, verified.status, verified.json);
    const verifiedBody = verified.json as { accessToken: string };

    const createdApp = await fieldCall(api, "POST", "/sdk/onboarding/v1/application", {
      headers: { authorization: `Bearer ${verifiedBody.accessToken}` },
      data: { agentType: "agent" },
    });
    if (!createdApp.ok) {
      throw unexpected(
        "POST",
        "/sdk/onboarding/v1/application",
        createdApp.status,
        createdApp.json,
      );
    }
    const appBody = createdApp.json as { accessToken: string; application: Applicant["state"] };
    applicant.token = appBody.accessToken;
    applicant.state = appBody.application;

    await applicant.completeSections();
    await applicant.uploadEvidence();
    await applicant.upload("bank_proof");
    await applicant.checkBank(accounts.success);
    await applicant.agree();
    const signed = await applicant.sign();
    if (signed.status !== "success") {
      throw new Error(`Applicant eSign failed with status=${String(signed.status)}`);
    }
    await applicant.submit();
    const submittedStatus = (await applicant.call("GET", "/application/status")) as {
      reviewId?: string;
    };
    if (!submittedStatus.reviewId) {
      throw new Error("Onboarding submission returned no reviewId");
    }
    const reviewId = submittedStatus.reviewId;

    let joinerAgentId = "";
    await withKycStaff(async ({ reviewsFor, decide }) => {
      const assigned = await pollUntil(async () => {
        const list = await reviewsFor(joinerRmn);
        const match = list.find((r) => r.reviewId === reviewId && r.status === "ASSIGNED");
        return match ?? null;
      }, "KYC review assignment");
      joinerAgentId = assigned.agentId;
      await decide(assigned);
    });
    if (!joinerAgentId) throw new Error("KYC approval produced no agentId");

    await pollUntil(async () => {
      const status = (await applicant.call("GET", "/application/status")) as { status?: string };
      return status.status === "approved" ? true : null;
    }, "onboarding approval sync");

    // Record a call on overdue loan E2E-LOAN-001 so notContactedSince narrows the overdue list.
    const overdueSearch = await fieldCall(api, "POST", "/field/overdue/v1/search", {
      headers: authHeaders,
      data: { query: "E2E-LOAN-001" },
    });
    if (!overdueSearch.ok) {
      throw unexpected(
        "POST",
        "/field/overdue/v1/search",
        overdueSearch.status,
        overdueSearch.json,
      );
    }
    const overdueItems = (overdueSearch.json as { items?: Array<{ id: string; loanId: string }> })
      .items;
    const loan001 = overdueItems?.find((item) => item.loanId === "E2E-LOAN-001");
    if (!loan001) {
      throw new Error("Overdue loan E2E-LOAN-001 not found for field employee E2E-SH-1");
    }
    const overdueOpts = await fieldCall(api, "GET", "/field/overdue/v1/options", {
      headers: authHeaders,
    });
    if (!overdueOpts.ok) {
      throw unexpected("GET", "/field/overdue/v1/options", overdueOpts.status, overdueOpts.json);
    }
    const overdueOutcome = (
      overdueOpts.json as { outcomes?: Array<{ value: string; requiresNextDate: boolean }> }
    ).outcomes?.find((o) => !o.requiresNextDate)?.value;
    if (!overdueOutcome) {
      throw new Error("GET /field/overdue/v1/options returned no outcome without next date");
    }
    const nonPaymentReason = (overdueOpts.json as { nonPaymentReasons?: Array<{ value: string }> })
      .nonPaymentReasons?.[0]?.value;
    if (!nonPaymentReason) {
      throw new Error("GET /field/overdue/v1/options returned no non-payment reason");
    }
    const callPath = `/field/overdue/v1/${loan001.id}/call`;
    const callRes = await fieldCall(api, "POST", callPath, {
      headers: {
        ...authHeaders,
        "idempotency-key": randomUUID(),
      },
      data: {
        ownerId: employeeId,
        outcome: overdueOutcome,
        paymentMade: false,
        nonPaymentReason,
        remarks: `E2E call ${tag}`,
      },
    });
    if (!callRes.ok) throw unexpected("POST", callPath, callRes.status, callRes.json);

    const seed: FieldSeedResult = {
      employeeId,
      leadId,
      leadRmn,
      leadShopName,
      visitId,
      punched: true,
      alreadyOpenPunch,
      trailSeqs,
      trailAddresses,
      joinerAgentId,
      joinerRmn,
      joinerShopName,
      joinerCustomerName,
      contactedLoanId: loan001.id,
      createdAtMs: Date.now(),
    };
    writeJsonCache(salesSeedCachePath, seed);
    return seed;
  } finally {
    await api.dispose();
  }
}

/**
 * Ensures a published 2-level drill-down overdue_loans report exists with table, download, and
 * background prepared-file output enabled for sales_manager. Cached to avoid repeated admin logins.
 */
export async function ensureDrilldownReport(): Promise<DrilldownReportInfo> {
  const cached = readFreshReportCache();
  if (cached) return cached;

  const nameEn = "E2E Overdue Drilldown";
  const groupEn = "E2E Reports";
  const password = credential(await localSecrets("fixtures.env.enc"), "ADMIN_FIXTURE_PASSWORD");
  const api = await pwRequest.newContext({
    baseURL: adminApiOrigin(),
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: { origin: adminOrigin(), "x-requested-with": "admin" },
  });
  try {
    const login = await fieldCall(api, "POST", "/admin/auth/v1/login", {
      data: { email: "admin@backoffice.example", password },
    });
    if (!login.ok) throw unexpected("POST", "/admin/auth/v1/login", login.status, login.json);

    const list = await fieldCall(api, "GET", "/admin/report-config/v1/reports");
    if (!list.ok)
      throw unexpected("GET", "/admin/report-config/v1/reports", list.status, list.json);
    const existing = (
      list.json as {
        items?: Array<{
          id: string;
          status: string;
          publishedVersionNo: number | null;
          latest: { nameEn: string };
        }>;
      }
    ).items?.find(
      (r) => r.status !== "archived" && r.publishedVersionNo !== null && r.latest.nameEn === nameEn,
    );
    if (existing) {
      const info: DrilldownReportInfo = {
        reportId: existing.id,
        nameEn,
        groupEn,
        createdAtMs: Date.now(),
      };
      writeJsonCache(salesReportCachePath, info);
      return info;
    }

    const options = await fieldCall(api, "GET", "/admin/report-config/v1/options");
    if (!options.ok) {
      throw unexpected("GET", "/admin/report-config/v1/options", options.status, options.json);
    }
    const salesManagerRole = (
      options.json as { roles?: Array<{ id: string; name: string }> }
    ).roles?.find((r) => r.name === "sales_manager");
    if (!salesManagerRole) {
      throw new Error("GET /admin/report-config/v1/options returned no sales_manager role");
    }

    const created = await fieldCall(api, "POST", "/admin/report-config/v1/reports", {
      data: {
        nameEn,
        nameHi: "ई2ई बकाया ड्रिलडाउन",
        groupEn,
        groupHi: "ई2ई रिपोर्ट",
        sort: 5,
        roleIds: [salesManagerRole.id],
        reason: "TEST-M part 2d drilldown and prepared files",
        config: {
          dataset: "overdue_loans",
          levels: [
            {
              columns: [{ column: "customer_type" }, { column: "count", aggregate: "count" }],
              sort: [{ index: 0, direction: "asc" }],
            },
            {
              columns: [
                { column: "loan_id" },
                { column: "customer_name" },
                { column: "dpd" },
                { column: "overdue_amount" },
              ],
              sort: [{ index: 0, direction: "asc" }],
            },
          ],
          filters: [],
          fixedFilters: [],
          date: null,
          output: { table: true, download: true, background: true },
        },
      },
    });
    if (!created.ok) {
      throw unexpected("POST", "/admin/report-config/v1/reports", created.status, created.json);
    }
    const detail = created.json as { id: string; version: number; latest: { id: string } };
    const publishPath = `/admin/report-config/v1/reports/${detail.id}/publish`;
    const published = await fieldCall(api, "POST", publishPath, {
      data: {
        versionId: detail.latest.id,
        expectedVersion: detail.version,
        reason: "Publish E2E drilldown report",
      },
    });
    if (!published.ok) throw unexpected("POST", publishPath, published.status, published.json);

    const info: DrilldownReportInfo = {
      reportId: detail.id,
      nameEn,
      groupEn,
      createdAtMs: Date.now(),
    };
    writeJsonCache(salesReportCachePath, info);
    return info;
  } finally {
    await api.dispose();
  }
}
