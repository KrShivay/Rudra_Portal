import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";

const main = (page: Page) => page.getByRole("main");
const bank = "Fictional Bank";
const utr = "FICT20261118";
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

async function openCredit(page: Page) {
  await page.goto("/login?apiMockScenario=success");
  await page.getByLabel("Mobile number").fill("9999000001");
  await page.getByLabel(/^Password\b/).fill("fictional-password");
  await page.getByLabel("Captcha answer").fill("3");
  await page.getByRole("button", { name: "Sign in" }).click();
  await main(page)
    .getByRole("link", { name: /^(Load wallet|Add money)$/ })
    .click();
  await expect(main(page).getByRole("heading", { name: "Load wallet", exact: true })).toBeVisible();
  await expect(main(page).getByRole("radio", { name: bank, exact: true })).toBeVisible();
}

async function capture(page: Page, screen: string, step?: number) {
  const project = test.info().project.name;
  const mobile = project.startsWith("mobile-");
  await expect(page.locator("html")).toHaveAttribute("data-rd-theme", project.split("-")[1]);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  if (step && mobile) await expect(main(page).getByText(`Step ${step} of 3`)).toBeVisible();
  if (step && !mobile)
    await expect(main(page).getByRole("region", { name: "Service overview" })).toBeVisible();
  await page.screenshot({
    path: join(__dirname, "__screens__", project, `credit-${screen}.png`),
    animations: "disabled",
    fullPage: Boolean(step),
  });
}

const next = (page: Page) => main(page).getByRole("button", { name: "Next", exact: true }).click();

async function openDeposit(page: Page) {
  await main(page).getByRole("radio", { name: bank, exact: true }).check();
  await next(page);
  await expect(main(page).getByRole("heading", { name: "Deposit", exact: true })).toBeVisible();
}

async function review(page: Page) {
  const content = main(page);
  await content.getByRole("tab", { name: "NEFT" }).click();
  await content.getByLabel("Amount (₹)").fill("1500.25");
  await content.getByLabel("Deposit date (IST)").fill(today());
  await content.getByLabel("UTR / reference").fill(utr);
  await content.getByLabel("Branch name").fill("Main Branch");
  await content.getByLabel("Branch code").fill("FICT001");
  await next(page);
  await expect(content.getByRole("heading", { name: "Slip & review" })).toBeVisible();
  await content.getByLabel("Deposit slip", { exact: true }).setInputFiles({
    name: "deposit-slip.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-"),
  });
  await content.getByRole("textbox", { name: /^Remarks/ }).fill("Wallet funding by NEFT");
  const deposit = content.getByRole("region", { name: "Deposit", exact: true });
  await expect(deposit.getByText(`UTR / reference ${utr}`, { exact: true })).toBeVisible();
}

test("company account, deposit, inline validation and slip review", async ({ page }) => {
  await openCredit(page);
  await capture(page, "company-account", 1);

  await openDeposit(page);
  await capture(page, "deposit", 2);
  await main(page).getByRole("tab", { name: "NEFT" }).click();
  await main(page).getByLabel("Amount (₹)").fill("0.99");
  await next(page);
  await expect(main(page).getByText(/Enter an amount from/)).toBeVisible();
  await expect(
    main(page).getByText("Enter 6–22 letters or digits for the UTR or reference."),
  ).toBeVisible();
  await capture(page, "inline-validation", 2);

  await review(page);
  await capture(page, "slip-review", 3);
});

test("pending result, Today and credit request slip", async ({ page }) => {
  await openCredit(page);
  await openDeposit(page);
  await review(page);
  await main(page).getByRole("button", { name: "Submit request" }).click();
  const tpin = page.getByRole("dialog", { name: "Confirm with TPIN" });
  await tpin.getByLabel("TPIN", { exact: true }).fill("135790");
  await tpin.getByRole("button", { name: "Confirm", exact: true }).click();
  const result = page.getByRole("dialog", { name: "Request submitted" });
  await expect(result.getByText("Request ID", { exact: true })).toBeVisible();
  await capture(page, "pending");
  await result.getByRole("button", { name: "Track this request" }).click();
  await expect(page).toHaveURL(/\/credit\?tab=today\b/);
  const content = main(page);
  const mobile = test.info().project.name.startsWith("mobile-");
  const pending = content
    .getByRole(mobile ? "listitem" : "row")
    .filter({
      has: mobile
        ? page.getByText("Pending", { exact: true })
        : page.getByRole("button", { name: "Cancel", exact: true }),
    })
    .first();
  if (mobile) await pending.getByText("Details", { exact: true }).click();
  await expect(pending.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
  await capture(page, "today");
  await pending.getByRole("button", { name: "Invoice", exact: true }).click();
  const invoice = page.getByRole("dialog", { name: "Credit request slip" });
  await expect(invoice.getByRole("button", { name: "Print", exact: true })).toBeVisible();
  await capture(page, "invoice");
});

for (const [state, title] of [
  ["success", "Request approved"],
  ["failed", "Request rejected"],
] as const) {
  test(`${state} result`, async ({ page }) => {
    // MSW creates pending requests. Replace the detail response solely for these screenshots.
    await page.addInitScript((decision) => {
      const fetchMock = window.fetch;
      window.fetch = async (input, init) => {
        const response = await fetchMock(input, init);
        const request = input instanceof Request ? input : new Request(input, init);
        const method = init?.method ?? request.method;
        if (
          method !== "GET" ||
          !response.ok ||
          !/^\/v1\/credit\/requests\/[\da-f-]{36}$/.test(new URL(request.url).pathname)
        )
          return response;
        return Response.json({
          ...(await response.json()),
          state: decision,
          reason: decision === "failed" ? { code: "AMOUNT_MISMATCH" } : null,
        });
      };
    }, state);
    await openCredit(page);
    await openDeposit(page);
    await review(page);
    await main(page).getByRole("button", { name: "Submit request" }).click();
    const tpin = page.getByRole("dialog", { name: "Confirm with TPIN" });
    await tpin.getByLabel("TPIN", { exact: true }).fill("135790");
    await tpin.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    await capture(page, state);
  });
}
