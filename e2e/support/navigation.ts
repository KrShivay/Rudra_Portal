import type { Page } from "@playwright/test";

export const primaryNavigation = (page: Page) =>
  page.getByRole("navigation", { name: /^(Main|Bottom) navigation$/ });

export async function openServicesMenu(page: Page) {
  await primaryNavigation(page).getByRole("button", { name: "Services", exact: true }).click();
  return page.getByRole("menu", { name: "Services", exact: true });
}

export async function openAccountMenu(page: Page) {
  await page.getByRole("button", { name: /^Account menu for / }).click();
  return page.getByRole("menu", { name: "Account", exact: true });
}
