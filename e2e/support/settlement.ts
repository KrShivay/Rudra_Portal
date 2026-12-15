import { expect, type Locator, type Page } from "@playwright/test";

export const ifsc = "FICT0000001";
export const main = (page: Page) => page.getByRole("main");
export const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });
export const tab = (page: Page, name: string) => main(page).getByRole("tab", { name, exact: true });
export const dialog = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
export const accountItem = (page: Page, account: string) =>
  main(page).getByRole("listitem").filter({ hasText: account });
export const picker = (page: Page) =>
  main(page).getByRole("combobox", { name: "Settlement account" });
export const accountOption = (page: Page, account: string) =>
  page.getByRole("listbox").getByRole("option").filter({ hasText: account });
export const amountField = (page: Page) => main(page).getByLabel("Amount (₹)", { exact: true });

export async function openSettlement(page: Page) {
  await main(page)
    .getByRole("button", { name: /^Settlement/ })
    .click();
  await expect(page).toHaveURL(/\/settlement$/);
  await expect(main(page).getByRole("heading", { name: "Settlement", exact: true })).toBeVisible();
}

export async function fillAccount(page: Page, account: string, confirm = account) {
  const content = main(page);
  await content.getByLabel("IFSC", { exact: true }).fill(ifsc);
  await expect(content.getByText("Fictional Bank · Main Branch", { exact: true })).toBeVisible();
  await content.getByLabel("Account number", { exact: true }).fill(account);
  await content.getByLabel("Confirm account number", { exact: true }).fill(confirm);
}

export async function pickAccount(page: Page, account: string) {
  await picker(page).fill(account);
  const option = accountOption(page, account);
  await expect(option).toBeEnabled();
  await option.click();
  await expect(picker(page)).toHaveValue(new RegExp(account + "$"));
  await button(main(page), "Next").click();
}

export async function submitTpin(tpinDialog: Locator, tpin: string) {
  await tpinDialog.getByLabel("TPIN", { exact: true }).fill(tpin);
  await button(tpinDialog, "Confirm").click();
}

export async function openDeleteTpin(page: Page, account: string) {
  await button(accountItem(page, account), "Delete").click();
  const confirmation = dialog(page, "Delete account?");
  await expect(confirmation).toContainText(account);
  await button(confirmation, "Continue to TPIN").click();
  return dialog(page, "Confirm deletion with TPIN");
}
