import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { openServicesMenu } from "../support/navigation";

export const main = (page: Page) => page.getByRole("main");
export const next = (page: Page) => main(page).getByRole("button", { name: "Next", exact: true });
export async function login(page: Page, distributor = false) {
  await page.goto(
    `/login?apiMockScenario=success${distributor ? "&agentRoleMock=distributor" : ""}`,
  );
  await page.getByLabel("Mobile number").fill("9999000001");
  await page.getByLabel(/^Password\b/).fill("fictional-password");
  await page.getByLabel("Captcha answer").fill("3");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(main(page)).toBeVisible({ timeout: 20_000 });
}
export async function openService(page: Page, name: string) {
  let services;
  if (test.info().project.name.startsWith("mobile")) {
    await page
      .getByRole("navigation", { name: "Bottom navigation" })
      .getByRole("button", { name: "Services", exact: true })
      .click();
    services = page.getByRole("dialog", { name: /^Services\b/ });
  } else {
    services = await openServicesMenu(page);
  }
  await services.getByRole("menuitem", { name, exact: true }).click();
}
export async function capture(page: Page, remote: string, name: string) {
  const project = test.info().project.name;
  await expect(page.locator("html")).toHaveAttribute(
    "data-rd-theme",
    project.endsWith("-dark") ? "dark" : "light",
  );
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  await page.screenshot({
    path: join(__dirname, "__screens__", project, `${remote}-${name}.png`),
    animations: "disabled",
    fullPage: true,
  });
}
