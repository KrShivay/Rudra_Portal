import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { localRoot, localSecrets } from "./local-deploy";

const exec = promisify(execFile);
const bff = resolve(__dirname, "../../bff");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const fixtures = {
  firstLogin: "9999000001",
  ready: "9999000002",
  pinLocked: "9999000003",
  tpinCooldown: "9999000004",
  disabled: "9999000005",
  distributor: "9999000006",
} as const;
export const baseUrl = () =>
  process.env.E2E_BASE_URL ||
  (process.env.E2E_TARGET === "local-deploy"
    ? "https://portal.v2.localhost:8443"
    : "http://127.0.0.1:4200");
export const apiUrl = () =>
  process.env.E2E_API_URL ||
  (process.env.E2E_TARGET === "local-deploy"
    ? "https://api.v2.localhost:8443"
    : "http://127.0.0.1:3101");
export async function readCaptcha(captchaId: string) {
  const answer = await readInbox(captchaId);
  if (!/^\d{5}$/.test(answer)) throw new Error("Inbox did not return a captcha answer");
  return answer;
}
export async function solvePageCaptcha(page: Page, recovery = false) {
  const image = page.getByTestId(recovery ? "recovery-captcha-image" : "login-captcha-image");
  await image.waitFor({ state: "visible" });
  const captchaId = await image.getAttribute("data-captcha-id");
  if (!captchaId) throw new Error("Captcha ID missing on image");
  return readCaptcha(captchaId);
}
async function readInbox(challengeId: string) {
  if (!uuid.test(challengeId)) throw new Error("Invalid challenge ID");
  if (process.env.E2E_TARGET === "local-deploy") {
    const secrets = await localSecrets("local.env.enc");
    let redis: URL;
    try {
      redis = new URL(secrets.REDIS_URL || "");
    } catch {
      throw new Error("Invalid local deployment Redis URL");
    }
    if (
      redis.protocol !== "redis:" ||
      redis.hostname !== "127.0.0.1" ||
      redis.port !== "56379" ||
      !redis.password
    )
      throw new Error("Local deployment Redis must use authenticated 127.0.0.1:56379");
    let output: string;
    try {
      output = (
        await exec("node", ["--import", "tsx", "src/tools/test-inbox.ts", challengeId], {
          cwd: bff,
          env: {
            ...process.env,
            ...secrets,
            TEST_AUTH_HOST_MARKER: resolve(localRoot(), "etc/rudra-test-auth"),
          },
          timeout: 15_000,
        })
      ).stdout.trim();
    } catch {
      throw new Error("Could not read the local deployment inbox");
    }
    return output;
  }
  const result =
    process.env.E2E_TARGET === "test-server"
      ? await exec("ssh", ["--", process.env.E2E_INBOX_SSH!, challengeId], { timeout: 15_000 })
      : await exec("node", ["--import", "tsx", "src/tools/test-inbox.ts", challengeId], {
          cwd: bff,
          env: process.env,
          timeout: 15_000,
        });
  return result.stdout.trim();
}
export async function readOtp(challengeId: string) {
  const code = await readInbox(challengeId);
  if (!/^\d{6}$/.test(code)) throw new Error("Inbox did not return an OTP");
  return code;
}
export async function readTemporaryPassword(applicationId: string) {
  const password = await readInbox(applicationId);
  if (!/^[A-Za-z0-9_-]{32}$/.test(password))
    throw new Error("Inbox did not return a temporary password");
  return password;
}
export async function resetFixtures() {
  if (process.env.E2E_TARGET === "local-deploy") {
    await exec("bash", [resolve(__dirname, "../../deploy/local/fixtures.sh"), "--reset"], {
      timeout: 60_000,
    });
    return;
  }
  if (process.env.E2E_TARGET === "test-server") {
    if (!process.env.E2E_RESET_SSH)
      throw new Error("E2E_RESET_SSH must point to a restricted fixture-reset SSH account");
    await exec("ssh", ["--", process.env.E2E_RESET_SSH], { timeout: 60_000 });
    return;
  }
  await exec("node", ["--import", "tsx", "src/tools/test-agents.ts", "--reset"], {
    cwd: bff,
    env: process.env,
    timeout: 60_000,
  });
}
// Start waiting before the click/request that issues the OTP.
export async function captureOtpChallenge(page: Page, issuePath: string) {
  const response = await page.waitForResponse(
    (r) => new URL(r.url()).pathname === issuePath && r.request().method() === "POST" && r.ok(),
  );
  const body = await response.json();
  if (typeof body.id !== "string" || !uuid.test(body.id))
    throw new Error("Invalid OTP issue response");
  return body.id as string;
}
