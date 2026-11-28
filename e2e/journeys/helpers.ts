import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, request as apiRequest, type Page } from "@playwright/test";
import { apiUrl, baseUrl } from "../support/helpers";
import { agentId, simPost } from "../support/session";

export const outcomeTimeout = { timeout: 30_000 };
export const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export const money = (paise: number) => inr.format(paise / 100);
export const main = (page: Page) => page.getByRole("main");
export const balanceChip = (page: Page) => page.getByLabel(/^Balance: ₹/);

export async function readBalance(page: Page) {
  const chip = balanceChip(page);
  await expect(chip).toBeVisible(outcomeTimeout);
  const label = await chip.getAttribute("aria-label");
  const match = /^Balance: ₹([\d,]+)\.(\d{2})$/.exec(label ?? "");
  if (!match) throw new Error(`Unexpected wallet balance label ${label}`);
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}

export function expectBalance(page: Page, paise: number) {
  return expect(balanceChip(page)).toHaveAttribute(
    "aria-label",
    `Balance: ${money(paise)}`,
    outcomeTimeout,
  );
}

export async function ensureWalletBalance(page: Page, minPaise = 500_000, targetPaise = 1_500_000) {
  const wallet = await page.request.get(`${apiUrl()}/v1/wallet`);
  expect(wallet.ok()).toBe(true);
  const { available } = (await wallet.json()) as { available: number };
  if (available < minPaise) {
    const id = await agentId(page, apiUrl());
    await simPost("/_sim/wallets", { agentId: id, balance: targetPaise });
    await page.reload();
    await expect(balanceChip(page)).toBeVisible(outcomeTimeout);
  }
}

export async function listTodayReport(page: Page, service: string) {
  const istToday = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const response = await page.request.get(`${apiUrl()}/v1/reports`, {
    params: { service, from: istToday, to: istToday, limit: "50" },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as {
    items: Array<{ id: string; service: string; state: string; amount: number }>;
  };
}

// Expire ONLY this browser context's session via /v1/logout using its cookie in an isolated
// request context, leaving all other fixture sessions (e.g. the owner's) untouched.
export async function expireThisSessionOnly(page: Page) {
  const cookies = await page.context().cookies(apiUrl());
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  expect(cookieHeader).not.toBe("");
  const ctx = await apiRequest.newContext({
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: {
      Cookie: cookieHeader,
      Origin: new URL(baseUrl()).origin,
      "X-Requested-With": "portal",
      "Content-Type": "application/json",
    },
  });
  try {
    const res = await ctx.post(`${apiUrl()}/v1/logout`, { data: null });
    expect(res.ok()).toBe(true);
  } finally {
    await ctx.dispose();
  }
}

export async function saveFindingScreenshot(page: Page, name: string) {
  const path = `/tmp/hydrogen/screenshots/${name}.png`;
  await mkdir(dirname(path), { recursive: true });
  await page.screenshot({ path, fullPage: true });
  return path;
}

const d = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const p = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

function verhoeffValid(digits: string) {
  let c = 0;
  [...digits].reverse().forEach((ch, i) => (c = d[c]![p[i % 8]![Number(ch)]!]!));
  return c === 0;
}

export function fictionalAadhaar() {
  const base = "2" + String(Math.floor(Math.random() * 1e10)).padStart(10, "0");
  for (let check = 0; check < 10; check++) if (verhoeffValid(base + check)) return base + check;
  throw new Error("No Verhoeff check digit found");
}

export function randomMobile() {
  return `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
}

export async function ensureVerifiedDmtSender(
  page: Page,
  mobile: string,
  options: { clearBeneficiaries?: boolean } = {},
) {
  await page.goto("/dmt");
  await main(page).getByRole("textbox", { name: "Customer mobile number" }).fill(mobile);
  await main(page).getByRole("button", { name: "Look up" }).click();
  const senderDetails = main(page).getByRole("region", { name: "Sender details" });
  const registerHeading = main(page).getByRole("heading", { name: "Register sender" });
  await expect(senderDetails.or(registerHeading)).toBeVisible(outcomeTimeout);

  if (await registerHeading.isVisible()) {
    await page.getByRole("textbox", { name: "Customer name" }).fill("Asha Verma");
    await main(page).getByRole("button", { name: "Register and send OTP" }).click();
    await page.getByLabel(/^Customer OTP\b/).fill("123456");
    await main(page).getByRole("button", { name: "Verify OTP" }).click();
    const kyc = main(page).getByRole("region", { name: "Aadhaar KYC" });
    await expect(kyc).toBeVisible(outcomeTimeout);
    await kyc.getByRole("textbox", { name: "Aadhaar number" }).fill(fictionalAadhaar());
    await kyc.getByRole("checkbox").check();
    await main(page).getByRole("button", { name: "Send Aadhaar OTP" }).click();
    await page.getByLabel(/^Aadhaar OTP\b/).fill("123456");
    await main(page).getByRole("button", { name: "Verify e-KYC" }).click();
  }

  await expect(senderDetails).toContainText("KYC verified", outcomeTimeout);

  if (options.clearBeneficiaries) {
    await main(page).getByRole("button", { name: "Next" }).click();
    const deleteButtons = main(page).getByRole("button", { name: /^Delete / });
    const empty = main(page).getByText("No beneficiaries yet");
    await expect(deleteButtons.first().or(empty)).toBeVisible(outcomeTimeout);
    while ((await deleteButtons.count()) > 0) {
      const before = await deleteButtons.count();
      await deleteButtons.first().click();
      const dialog = page.getByRole("dialog", { name: "Delete beneficiary" });
      await dialog.getByRole("button", { name: "Delete beneficiary", exact: true }).click();
      await expect(dialog).toBeHidden(outcomeTimeout);
      await expect(deleteButtons).toHaveCount(before - 1, outcomeTimeout);
    }
  }
}
