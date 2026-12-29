import type { Page } from "@playwright/test";

export const primaryNavigation = (page: Page) =>
  page.getByTestId("desktop-nav").or(page.getByTestId("mobile-nav"));

export async function openServicesMenu(page: Page) {
  await page
    .getByTestId("desktop-nav-services")
    .or(page.getByTestId("mobile-nav-services"))
    .click();
  return page.getByTestId("desktop-services-menu").or(page.getByTestId("mobile-services-menu"));
}

export async function openAccountMenu(page: Page) {
  await page.getByTestId("shell-account-menu-trigger").click();
  return page.getByTestId("shell-account-menu");
}

/** Account menu, then its Security view (PIN, TPIN and password). */
export async function openSecurityMenu(page: Page) {
  const menu = await openAccountMenu(page);
  await menu.getByTestId("shell-account-security-trigger").click();
  return menu;
}
