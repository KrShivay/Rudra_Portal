import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";

const main = (page: Page) => page.getByRole("main");
// Home tiles only; Recent transactions rows also start with the service name.
const serviceTile = (page: Page, name: RegExp) =>
  page.getByRole("region", { name: "Start a transaction" }).getByRole("button", { name });
const button = (page: Page, name: string | RegExp) => main(page).getByRole("button", { name });
const heading = (page: Page, name: string) =>
  main(page).getByRole("heading", { name, exact: true });
const result = (page: Page, name: string) => page.getByRole("dialog", { name });

async function openBbps(page: Page) {
  await page.goto("/login?apiMockScenario=success");
  await main(page).getByLabel("Mobile number").fill("9999000001");
  await main(page)
    .getByLabel(/^Password\b/)
    .fill("fictional-password");
  await main(page).getByLabel("Captcha answer").fill("3");
  await button(page, "Sign in").click();
  await expect(heading(page, "Home")).toBeVisible();
  await serviceTile(page, /^(?:Bill payments|Bills)/).click();
  await expect(heading(page, "Category")).toBeVisible();
}

async function capture(page: Page, name: string, step?: number) {
  const project = test.info().project.name;
  await expect(page.locator("html")).toHaveAttribute(
    "data-rd-theme",
    project.endsWith("-dark") ? "dark" : "light",
  );
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  if (step !== undefined) {
    if (project.startsWith("mobile")) {
      await expect(main(page).getByText(`Step ${step} of 4`)).toBeVisible();
    } else {
      await expect(main(page).getByRole("region", { name: "Service overview" })).toBeVisible();
    }
  }
  await page.screenshot({
    path: join(__dirname, "__screens__", project, `bbps-${name}.png`),
    animations: "disabled",
    fullPage: true,
  });
}

async function confirm(page: Page) {
  await button(page, "Pay bill").click();
  const dialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
  await dialog.getByLabel("TPIN", { exact: true }).fill("135790");
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
}

test("BBPS category, biller, details, fetched bill, review, success, Today and invoice", async ({
  page,
}) => {
  await openBbps(page);
  await expect(button(page, "Electricity")).toBeVisible();
  await capture(page, "categories", 1);
  await button(page, "Electricity").click();
  const search = main(page).getByRole("combobox", { name: "Search billers" });
  const biller = (name: RegExp) => main(page).getByRole("option", { name });
  const popular = main(page).getByText("Popular billers");
  if (test.info().project.name.startsWith("desktop")) {
    await expect(popular).toBeVisible();
  } else {
    await expect(popular).toBeHidden();
  }
  await search.click();
  await expect(biller(/^Harbour Electric/)).toBeVisible();
  await search.fill("cedar");
  await expect(biller(/^Cedar Power/)).toBeVisible();
  await expect(biller(/^Harbour Electric/)).toHaveCount(0);
  await capture(page, "biller-search", 2);
  await biller(/^Cedar Power/).click();
  await main(page).getByRole("textbox", { name: "Account number" }).fill("1234567890");
  await capture(page, "details", 3);
  await button(page, "Fetch bill").click();
  await expect(heading(page, "Bill details")).toBeVisible();
  await capture(page, "fetched-bill", 3);
  await button(page, "Review payment").click();
  await expect(heading(page, "Confirm")).toBeVisible();
  await capture(page, "review", 4);
  await confirm(page);

  const success = result(page, "Bill payment successful");
  await expect(success.getByRole("button", { name: "View receipt" })).toBeVisible();
  await capture(page, "success");
  await success.getByRole("button", { name: "Close" }).click();

  await main(page).getByRole("tab", { name: "Today" }).click();
  const today = main(page).getByRole("tabpanel", { name: "Today" });
  const mobile = test.info().project.name.startsWith("mobile");
  if (mobile) {
    await today.getByRole("listitem").first().getByText("Details", { exact: true }).click();
  }
  await expect(today.getByRole("button", { name: "Invoice" }).first()).toBeVisible();
  await expect(today.getByText(/1200345678/).first()).toBeVisible();
  await capture(page, "today");
  if (mobile) {
    await today.getByRole("button", { name: "Filter" }).click();
  }
  await today.getByRole("button", { name: "Successful" }).click();
  if (mobile) {
    const details = today.getByRole("listitem").first().locator("details");
    if (!(await details.evaluate((el) => (el as HTMLDetailsElement).open))) {
      await details.locator("summary").click();
    }
  }
  await expect(today.getByRole("button", { name: "Invoice" })).toHaveCount(1);
  await today.getByRole("button", { name: "Invoice" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Receipt" })
      .getByRole("article", { name: "Bill payment receipt" }),
  ).toBeVisible();
  await capture(page, "invoice");
});

test("BBPS quick pay, pending and failed result", async ({ page }) => {
  await openBbps(page);
  await button(page, "Broadband").click();
  await main(page).getByRole("combobox", { name: "Search billers" }).click();
  await main(page)
    .getByRole("option", { name: /^Spruce Fibre/ })
    .click();
  await main(page).getByRole("textbox", { name: "Account number" }).fill("1234567890");
  await main(page).getByRole("textbox", { name: "Amount (₹)" }).fill("125.12");
  await capture(page, "quick-pay", 3);
  await button(page, "Review payment").click();
  await confirm(page);
  await expect(result(page, "Bill payment pending")).toBeVisible();
  await capture(page, "pending");
  await expect(
    result(page, "Bill payment failed").getByText(
      "The partner bank or operator declined this request.",
      { exact: false },
    ),
  ).toBeVisible();
  await capture(page, "failed");
});
