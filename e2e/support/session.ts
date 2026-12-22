import { expect, type Page } from "@playwright/test";
import { geoHeaders } from "./geo";
import { solveCaptcha } from "./helpers";
import { localSecrets } from "./local-deploy";

export const simulator = "http://127.0.0.1:3201";
export type Credentials = Awaited<ReturnType<typeof localSecrets>>;

export function credential(credentials: Credentials, name: string) {
  const value = credentials[name];
  if (!value) throw new Error(`Missing fixture setting ${name}`);
  return value;
}

// Password, captcha and PIN sign-in for a fixture agent; ends on the dashboard.
export async function signInAgent(page: Page, credentials: Credentials, mobile: string) {
  await page.goto("/login");
  await page.getByTestId("signin-mobile-input").fill(mobile);
  await page
    .getByTestId("signin-password-input")
    .fill(credential(credentials, "TEST_FIXTURE_PASSWORD"));
  const question = page
    .getByTestId("signin-form")
    .getByText("Captcha challenge:", { exact: false });
  await expect(question).toContainText(/\d+ \+ \d+/);
  const challenge = (await question.innerText()).match(/\d+ \+ \d+/)![0];
  await page.getByTestId("signin-captcha-input").fill(solveCaptcha(challenge));
  await page.getByTestId("signin-submit").click();
  await page.getByTestId("factor-choose-pin").click();
  await page.getByTestId("pin-input").fill(credential(credentials, "TEST_FIXTURE_PIN"));
  await page.getByTestId("pin-submit").click();
  await expect(page.getByTestId("home-header")).toBeVisible();
}

// Back-office sign-in with the admin fixture password.
export async function signInStaff(
  page: Page,
  credentials: Credentials,
  role: "admin" | "manager" | "officer" | "support",
) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${role}@backoffice.example`);
  await page.getByLabel(/^Password\b/).fill(credential(credentials, "ADMIN_FIXTURE_PASSWORD"));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: role === "admin" ? "Users" : "Credit requests" }),
  ).toBeVisible();
}

// Signed-in agent id, read from the BFF with the page's session.
export async function agentId(page: Page, apiOrigin: string) {
  const response = await page.request.get(`${apiOrigin}/v1/me`, { headers: geoHeaders() });
  expect(response.ok()).toBe(true);
  return (await response.json()).id as string;
}

export async function simPost(path: string, body: unknown) {
  const response = await fetch(new URL(path, simulator), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Simulator ${path} answered ${response.status}`);
}

// Audit rows of one agent (as actor or as target) from the local BFF database (read-only).
export async function auditRows(
  agent: string,
  actionPrefix: string,
  column: "actor_id" | "target" = "actor_id",
) {
  if (!/^[0-9a-f-]{36}$/.test(agent) || !/^[a-z.]+$/.test(actionPrefix))
    throw new Error("Invalid audit query");
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { stdout } = await promisify(execFile)(
    "docker",
    [
      "exec",
      "v2-local-postgres",
      "psql",
      "-X",
      "-qAt",
      "-U",
      "postgres",
      "-d",
      "bff",
      "-c",
      `select coalesce(json_agg(json_build_object('action', action, 'target', target, 'meta', meta) order by at), '[]') from audit_log where ${column}::text = '${agent}' and action like '${actionPrefix}%'`,
    ],
    { timeout: 15_000 },
  );
  return JSON.parse(stdout) as Array<{ action: string; target: string | null; meta: unknown }>;
}

export async function simClearScenarios() {
  const response = await fetch(new URL("/_sim/scenarios", simulator), { method: "DELETE" });
  if (!response.ok) throw new Error(`Simulator scenarios answered ${response.status}`);
}
