import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { expect, type Page } from "@playwright/test";
import { geoHeaders, newGeoRequestContext } from "../support/geo";
import { apiUrl, baseUrl } from "../support/helpers";
import { agentId, simPost } from "../support/session";
import { expectBalance, money, readBalance, revealBalance, walletChip } from "../support/wallet";

export { expectBalance, money, readBalance, revealBalance };
export const outcomeTimeout = { timeout: 30_000 };
export const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export const main = (page: Page) => page.getByRole("main");
export const balanceChip = walletChip;

export async function ensureWalletBalance(page: Page, minPaise = 500_000, targetPaise = 1_500_000) {
  const wallet = await page.request.get(`${apiUrl()}/portal/wallet/v1/wallet`, {
    headers: geoHeaders(),
  });
  expect(wallet.ok()).toBe(true);
  const { available } = (await wallet.json()) as { available: number };
  if (available < minPaise) {
    const id = await agentId(page, apiUrl());
    await simPost("/_sim/wallets", { agentId: id, balance: targetPaise });
    await page.reload();
    await revealBalance(page);
  }
}

export async function listTodayReport(page: Page, service: string) {
  const istToday = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const response = await page.request.get(`${apiUrl()}/portal/reports/v1/reports`, {
    headers: geoHeaders(),
    params: { service, from: istToday, to: istToday, limit: "50" },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as {
    items: Array<{ id: string; service: string; state: string; amount: number }>;
  };
}

// Expire ONLY this browser context's session via /portal/auth/v1/logout using its cookie in an isolated
// request context, leaving all other fixture sessions (e.g. the owner's) untouched.
export async function expireThisSessionOnly(page: Page) {
  const cookies = await page.context().cookies(apiUrl());
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  expect(cookieHeader).not.toBe("");
  const ctx = await newGeoRequestContext({
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: {
      Cookie: cookieHeader,
      Origin: new URL(baseUrl()).origin,
      "X-Requested-With": "portal",
      "Content-Type": "application/json",
    },
  });
  try {
    const res = await ctx.post(`${apiUrl()}/portal/auth/v1/logout`, { data: null });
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
  await main(page).getByTestId("dmt-sender-mobile").fill(mobile);
  await main(page).getByTestId("dmt-sender-lookup").click();
  const senderDetails = main(page).getByTestId("dmt-sender-details");
  const registerHeading = main(page).getByTestId("dmt-registration-heading");
  await expect(senderDetails.or(registerHeading)).toBeVisible(outcomeTimeout);

  if (await registerHeading.isVisible()) {
    await page.getByTestId("dmt-registration-name").fill("Asha Verma");
    const address = page.getByTestId("dmt-registration-address");
    if (await address.isVisible()) await address.fill("12 MG Road, Bengaluru");
    const dob = page.getByTestId("dmt-registration-dob");
    if (await dob.isVisible()) await dob.fill("1990-01-15");
    const pincode = page.getByTestId("dmt-registration-pincode");
    if (await pincode.isVisible()) await pincode.fill("560001");
    await main(page).getByTestId("dmt-registration-submit").click();
    await page.getByTestId("dmt-registration-otp-input").fill("123456");
    await main(page).getByTestId("dmt-registration-otp-submit").click();
    const kyc = main(page).getByTestId("dmt-kyc");
    await expect(kyc).toBeVisible(outcomeTimeout);
    await kyc.getByTestId("dmt-kyc-aadhaar").fill(fictionalAadhaar());
    await kyc.getByTestId("dmt-kyc-consent").check();
    await main(page).getByTestId("dmt-kyc-send-otp").click();
    await page.getByTestId("dmt-kyc-otp-input").fill("123456");
    await main(page).getByTestId("dmt-kyc-otp-submit").click();
  }

  await expect(senderDetails).toContainText("KYC verified", outcomeTimeout);

  if (options.clearBeneficiaries) {
    await main(page).getByTestId("dmt-transfer-form-next").click();
    const deleteButtons = main(page).getByTestId(/^dmt-beneficiary-delete-/);
    const empty = main(page).getByTestId("dmt-beneficiary-empty");
    await expect(deleteButtons.first().or(empty)).toBeVisible(outcomeTimeout);
    while ((await deleteButtons.count()) > 0) {
      const before = await deleteButtons.count();
      await deleteButtons.first().click();
      const dialog = page.getByTestId("dmt-beneficiary-delete-dialog");
      await dialog.getByTestId("dmt-beneficiary-delete-submit").click();
      await expect(dialog).toBeHidden(outcomeTimeout);
      await expect(deleteButtons).toHaveCount(before - 1, outcomeTimeout);
    }
  }
}
