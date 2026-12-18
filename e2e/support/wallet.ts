import { expect, type Page } from "@playwright/test";

const DEFAULT_TIMEOUT = 30_000;
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export const money = (paise: number) => inr.format(paise / 100);
export const walletChip = (page: Page) => page.getByTestId("shell-wallet-balance");
export const walletToggle = (page: Page) => page.getByTestId("shell-wallet-balance-toggle");
export const walletRefresh = (page: Page) => page.getByTestId("shell-wallet-balance-refresh");
export const walletAmount = (page: Page) => page.getByTestId("shell-wallet-balance-amount");

export async function revealBalance(page: Page, timeout = DEFAULT_TIMEOUT) {
  const toggle = walletToggle(page);
  await expect(toggle).toBeVisible({ timeout });
  if ((await toggle.getAttribute("aria-pressed")) === "false") {
    await toggle.dispatchEvent("click");
  }
  await expect(walletAmount(page)).toBeVisible({ timeout });
}

export async function readBalance(page: Page, timeout = DEFAULT_TIMEOUT) {
  await revealBalance(page, timeout);
  const text = (await walletAmount(page).textContent({ timeout }))?.trim() ?? "";
  const match = /^₹([\d,]+)\.(\d{2})$/.exec(text);
  if (!match) throw new Error(`Unexpected wallet balance text: ${text}`);
  return Number(match[1]!.replaceAll(",", "")) * 100 + Number(match[2]);
}

export async function expectBalance(page: Page, paise: number, timeout = DEFAULT_TIMEOUT) {
  const expected = money(paise);
  await expect(async () => {
    const toggle = walletToggle(page);
    await expect(toggle).toBeVisible({ timeout: 5_000 });
    if ((await toggle.getAttribute("aria-pressed")) === "false") {
      await toggle.dispatchEvent("click");
    }
    const amount = walletAmount(page);
    await expect(amount).toBeVisible({ timeout: 5_000 });
    const text = (await amount.textContent({ timeout: 5_000 }))?.trim() ?? "";
    if (text !== expected) {
      const refresh = walletRefresh(page);
      if ((await refresh.isVisible()) && (await refresh.isEnabled())) {
        await refresh.dispatchEvent("click");
      }
    }
    expect(text).toBe(expected);
  }).toPass({ timeout });
}
