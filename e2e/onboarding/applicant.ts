import { createHash, randomInt, randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import { expect, type APIRequestContext } from "@playwright/test";
import { readOtp } from "../support/helpers";

// Fictional values the simulator accepts (see bff/src/core/simulator/onboarding-checks.ts).
export const pan = "ABCDE0123A";
const letter = () => String.fromCharCode(65 + randomInt(0, 26));
// The simulator reads a PAN ending in F as inactive and in M as a name mismatch.
const lastLetter = () => "ABCDEGHIJKLNOPQRSTUVWXYZ"[randomInt(0, 24)];
// Random letters widen the range: the local deploy database is never reset between runs.
export const newPan = () =>
  `ABC${letter()}${letter()}${String(randomInt(0, 10000)).padStart(4, "0")}${lastLetter()}`;
export const person = { name: "Ravi Fictional", dob: "1990-01-01", education: "Graduate" };
export const aadhaar = { number: "234567890124", otp: "123456" };
export const gstin = "29ABCDE0123A1Z5";
export const bank = { ifsc: "FICT0000001", holderName: person.name };
// Last digit of the account decides the penny-drop outcome in the simulator.
export const accounts = { success: "120000004561", mismatch: "120000004564" };

// Applicant mobiles 99991xxxxx are the fictional test-inbox range. The last digit steers the
// simulator eSign: 8 cancels the first attempt, 7 fails it, anything else succeeds.
// A random one by default: a number from an earlier run is refused with a new PAN.
export const newMobile = (last = randomInt(1, 7)) =>
  `99991${String(randomInt(5000, 10000)).padStart(4, "0")}${last}`;

function crc32(data: Buffer) {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}
function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}
export function samplePng(): Buffer {
  const [width, height] = [96, 64];
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) raw.set([40, 80, 120], y * (width * 3 + 1) + 1 + x * 3);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
export function samplePdf(title: string): Buffer {
  const stream = `BT /F1 18 Tf 40 140 Td (${title.replace(/[^A-Za-z0-9 ]/g, "")}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(out.length);
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
export const files = {
  pdf: { bytes: samplePdf("Fictional evidence"), contentType: "application/pdf" },
  png: { bytes: samplePng(), contentType: "image/png" },
};
export const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;
type Call = { payload?: object | Buffer; status?: number; headers?: Record<string, string> };
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

// One applicant over the public onboarding API (request context only, no browser).
export class Applicant {
  token = "";
  state: Json = null;
  readonly email: string;
  readonly pan: string;
  constructor(
    readonly request: APIRequestContext,
    readonly mobile: string,
    readonly agentType: "agent" | "distributor" = "agent",
    panValue = newPan(),
  ) {
    this.email = `applicant.${mobile}@example.test`;
    this.pan = panValue;
  }

  async call(method: "GET" | "POST" | "PUT", path: string, options: Call = {}): Promise<Json> {
    const response = await this.request.fetch(`/sdk/onboarding/v1${path}`, {
      method,
      headers: {
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
        ...(method === "GET" || !this.token ? {} : { "idempotency-key": randomUUID() }),
        ...options.headers,
      },
      ...(options.payload ? { data: options.payload } : {}),
    });
    const text = await response.text();
    expect(response.status(), `${method} ${path}: ${text}`).toBe(options.status ?? 200);
    return text ? JSON.parse(text) : null;
  }

  // Mobile OTP from the test inbox, then the applicant bearer token.
  async signIn() {
    const started = await this.call("POST", "/sessions", {
      payload: { mobile: this.mobile, pan: this.pan, locale: "en" },
    });
    const verified = await this.verifyMobileOtp(started);
    if (verified.state !== "new") return verified;
    const created = await this.call("POST", "/application", {
      payload: { agentType: this.agentType },
    });
    this.token = created.accessToken;
    this.state = created.application;
    return created;
  }

  async signInForRekyc(sourceReviewId: string, status = 200) {
    const start = () =>
      this.request.post("/sdk/onboarding/v1/rekyc-sessions", {
        data: { mobile: this.mobile, sourceReviewId },
      });
    let response = await start();
    // Signup and re-KYC share the mobile OTP cooldown.
    if (response.status() === 429 && (await response.json()).code === "OTP_RESEND_COOLDOWN") {
      const retryAfter = Number(response.headers()["retry-after"]);
      expect(retryAfter, "OTP cooldown Retry-After in seconds").toBeGreaterThan(0);
      await sleep((retryAfter + 1) * 1000);
      response = await start();
    }
    expect(response.status(), "Start re-KYC OTP challenge").toBe(200);
    return this.verifyMobileOtp(await response.json(), status);
  }

  private async verifyMobileOtp(
    { sessionId, challengeId }: { sessionId: string; challengeId: string },
    status = 200,
  ) {
    const verified = await this.call("POST", `/sessions/${sessionId}/otp/verify`, {
      payload: { otp: await readOtp(challengeId) },
      status,
    });
    if (status === 200) {
      this.token = verified.accessToken;
      this.state = verified.application;
    }
    return verified;
  }

  async refresh() {
    return (this.state = await this.call("GET", "/application"));
  }
  async write(path: string, payload: object = {}, method: "POST" | "PUT" = "POST", status = 200) {
    const body = await this.call(method, `/application${path}`, {
      payload: { expectedVersion: this.state.version, ...payload },
      status,
    });
    if (status === 200) this.state = body;
    return body;
  }
  upload(type: string, file = files.pdf, status = 200) {
    return this.uploadRaw(type, file, status).then((body) => {
      if (status === 200) this.state = body;
      return body;
    });
  }
  private uploadRaw(type: string, file: { bytes: Buffer; contentType: string }, status: number) {
    return this.call(
      "POST",
      `/application/documents?type=${type}&expectedVersion=${this.state.version}`,
      { payload: file.bytes, headers: { "content-type": file.contentType }, status },
    );
  }

  async verifyEmail() {
    const sent = await this.call("POST", "/application/email-otp", {
      payload: { email: this.email },
    });
    return this.call("POST", "/application/email-otp/verify", {
      payload: { challengeId: sent.challengeId, otp: await readOtp(sent.challengeId) },
    }).then((body) => (this.state = body));
  }

  // Polls a hosted partner attempt (partner results become ready about a second later).
  async poll(path: string, done: (body: Json) => boolean = (body) => body.status !== "pending") {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const body = await this.call("GET", path);
      if (done(body)) {
        await this.refresh();
        return body;
      }
      await sleep(500);
    }
    throw new Error(`Timed out polling ${path}`);
  }

  // Email, PAN, personal, Aadhaar, address, declarations and business sections.
  async completeSections() {
    await this.verifyEmail();
    await this.write("/pan-check", { name: person.name });
    await this.write("/sections/personal", { data: { ...person, email: this.email } }, "PUT");
    await this.write("/aadhaar-otp", { aadhaar: aadhaar.number, consent: true });
    await this.write("/aadhaar-otp/verify", {
      sessionRef: this.state.aadhaarOtp.sessionRef,
      otp: aadhaar.otp,
    });
    const lookup = await this.call("GET", "/lookups/pincodes/560001");
    await this.write(
      "/sections/address",
      {
        data: {
          line1: "1 Fictional Lane",
          pincode: lookup.pincode,
          state: lookup.state,
          district: lookup.district,
          tehsil: lookup.tehsils[0],
        },
      },
      "PUT",
    );
    await this.write(
      "/sections/declarations",
      { data: { politicallyExposed: false, selfDeclared: true } },
      "PUT",
    );
    await this.write(
      "/sections/business",
      { data: { name: "Fictional Retail", category: "Retail", gstin } },
      "PUT",
    );
    await this.write("/gstin-check");
  }
  async uploadEvidence() {
    await this.upload("pan_card");
    await this.upload("shop_photo", files.png);
    await this.upload("selfie_with_store", files.png);
  }
  async checkBank(accountNumber: string) {
    await this.write("/bank-checks", { accountNumber, ...bank });
    if (this.state.bankCheck.status === "pending")
      await this.poll(`/application/bank-checks/${this.state.bankCheck.attemptId}`);
  }
  async agree() {
    await this.write("/agreement-consent", { termsVersion: "2026-11", consent: true });
    await this.write("/agreement");
  }
  async sign() {
    await this.write("/esign");
    return this.poll(`/application/esign/${this.state.esign.attemptId}`);
  }
  submit(status = 200) {
    return this.call("POST", "/application/submit", {
      payload: {
        expectedVersion: this.state.version,
        consentTimestamp: new Date().toISOString(),
      },
      status,
    });
  }
}
