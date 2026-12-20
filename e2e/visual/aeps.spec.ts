import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });

const main = (page: Page) => page.getByRole("main");
// Home tiles only; Recent transactions rows also start with the service name.
const serviceTile = (page: Page, name: RegExp) =>
  page.getByRole("region", { name: "Start a transaction" }).getByRole("button", { name });
const mainButton = (page: Page, name: string | RegExp) =>
  main(page).getByRole("button", { name, exact: true });
const tab = (page: Page, name: string) => main(page).getByRole("tab", { name, exact: true });

async function openAeps(page: Page, scenario = "success") {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("http://127.0.0.1:111")) {
        if (init?.method === "CAPTURE") {
          return Promise.resolve(
            new Response(
              '<PidData><Resp errCode="0" qScore="80"/><DeviceInfo dpId="dp" rdsId="rds" mi="mi" dc="dc"/><Data>fake-pid-data</Data></PidData>',
            ),
          );
        }
        if (url === "http://127.0.0.1:11100/")
          return Promise.resolve(new Response('<RDService status="READY" info="Morpho"/>'));
        return Promise.reject(new TypeError("Device not present"));
      }
      return original(input, init);
    };
  });
  await page.goto(`/login?apiMockScenario=${scenario}`);
  await page.getByLabel("Mobile number").fill("9999000001");
  await page.getByLabel(/^Password\b/).fill("fictional-password");
  await page.getByLabel("Captcha answer").fill("3");
  await button(page, "Sign in").click();
  await expect(page.getByRole("heading", { name: "Home", exact: true, level: 1 })).toBeVisible();
  await serviceTile(page, /^aeps/i).click();
  await expect(page.getByRole("dialog", { name: "Authenticate for today" })).toBeVisible();
}

async function captureFingerprint(
  page: Page,
  scope: Page | ReturnType<Page["getByRole"]> = main(page),
) {
  await scope.getByRole("button", { name: "Detect device", exact: true }).click();
  await scope.getByRole("button", { name: "Capture", exact: true }).click();
}

async function authenticate(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Authenticate for today" });
  await dialog.getByRole("checkbox", { name: /my fingerprint/ }).check();
  await captureFingerprint(page, dialog);
  await dialog.getByRole("button", { name: "Authenticate", exact: true }).click();
  await expect(main(page).getByText(/^Authenticated until /)).toBeVisible();
}

async function capture(page: Page, name: string) {
  const project = test.info().project.name;
  await expect(page.locator("html")).toHaveAttribute(
    "data-rd-theme",
    project.endsWith("-dark") ? "dark" : "light",
  );
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  if (
    project.startsWith("desktop") &&
    /-(customer|fingerprint)$/.test(name) &&
    !/^(withdrawal|aadhaar-pay)-customer$/.test(name)
  ) {
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight))
      .toBe(true);
  }
  await page.screenshot({
    path: join(__dirname, "__screens__", project, `aeps-${name}.png`),
    animations: "disabled",
    fullPage: true,
  });
}

async function customer(page: Page, kind: string, amount?: string) {
  await tab(page, kind).click();
  await expect(tab(page, kind)).toHaveAttribute("aria-selected", "true");
  const content = main(page);
  await content.getByRole("combobox", { name: "Bank" }).fill("Acorn");
  await content.getByRole("option", { name: "Acorn Bank" }).click();
  await content.getByLabel("Customer mobile number").fill("9876543210");
  await content.getByLabel("Aadhaar number", { exact: true }).fill("234567890124");
  if (amount) await content.getByLabel("Amount (₹)").fill(amount);
  await content.getByRole("checkbox", { name: /customer has consented/ }).check();
}

async function fingerprint(page: Page) {
  await mainButton(page, "Next").click();
  await expect(main(page).getByRole("heading", { name: "Fingerprint" })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Change Customer" })).toBeVisible();
  await expect(mainButton(page, "Detect device")).toBeVisible();
  if (test.info().project.name.startsWith("mobile")) {
    await expect(main(page).getByText("Step 2 of 2")).toBeVisible();
  }
}

async function pay(page: Page, tpinScreenshot?: string) {
  await captureFingerprint(page);
  const dialog = page.getByRole("dialog", { name: "Confirm with TPIN" });
  if (tpinScreenshot) {
    await expect(dialog).toBeVisible();
    await capture(page, tpinScreenshot);
  }
  await dialog.getByLabel("TPIN", { exact: true }).fill("135790");
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
}

test("AePS agent authentication, scrollable tabs and bank search", async ({ page }) => {
  await openAeps(page);
  await capture(page, "auth-gate");
  await authenticate(page);
  await expect(main(page).getByRole("tablist")).toBeVisible();
  await capture(page, "tabs");
  const bank = main(page).getByRole("combobox", { name: "Bank" });
  await bank.fill("bank");
  await expect(main(page).getByRole("option", { name: "Acorn Bank" })).toBeVisible();
  await expect(main(page).getByRole("option", { name: "Cedar Bank" })).toBeVisible();
  await capture(page, "bank-search");
});

for (const { kind, name, amount } of [
  { kind: "Cash withdrawal", name: "withdrawal", amount: "1000" },
  { kind: "Balance enquiry", name: "balance" },
  { kind: "Mini statement", name: "mini-statement" },
  { kind: "Aadhaar Pay", name: "aadhaar-pay", amount: "250" },
]) {
  test(`AePS ${kind} steps and result`, async ({ page }) => {
    await openAeps(page);
    await authenticate(page);
    await customer(page, kind, amount);
    await capture(page, `${name}-customer`);
    await fingerprint(page);
    await capture(page, `${name}-fingerprint`);
    await pay(page, name === "withdrawal" ? "tpin" : undefined);
    const result = page.getByRole("dialog", { name: `${kind} successful` });
    await expect(result).toBeVisible();
    if (name === "withdrawal") {
      await expect(result.getByText("Pay ₹1,000.00 cash to the customer.")).toBeVisible();
    } else if (name === "balance") {
      await expect(result.getByText(/Customer's bank balance:/)).toBeVisible();
    } else if (name === "mini-statement") {
      await expect(result.getByRole("table", { name: "Mini statement" })).toContainText(
        "ATM withdrawal",
      );
    }
    await capture(page, `${name}-success`);
  });
}

test("AePS pending and failed withdrawal dialogs", async ({ page }) => {
  await openAeps(page, "aeps-withdrawal-pending-decline");
  await authenticate(page);
  await customer(page, "Cash withdrawal", "1000");
  await fingerprint(page);
  await pay(page, "tpin");
  await expect(page.getByRole("dialog", { name: "Cash withdrawal pending" })).toBeVisible();
  await capture(page, "pending");
  await expect(page.getByRole("dialog", { name: "Cash withdrawal failed" })).toBeVisible();
  await capture(page, "failed");
});

test("AePS Today and invoice", async ({ page }) => {
  await openAeps(page);
  await authenticate(page);
  await tab(page, "Today").click();
  await expect(page).toHaveURL(/\/aeps\?tab=today$/);
  const report = main(page).getByRole(
    test.info().project.name.startsWith("mobile") ? "list" : "table",
    { name: "Report" },
  );
  const firstRow = report
    .getByRole(test.info().project.name.startsWith("mobile") ? "listitem" : "row")
    .nth(test.info().project.name.startsWith("mobile") ? 0 : 1);
  if (test.info().project.name.startsWith("mobile")) {
    await firstRow.getByText("Details", { exact: true }).click();
  }
  const action = firstRow.getByRole("button", { name: "Invoice" });
  await expect(action).toBeVisible();
  await capture(page, "today");
  await action.click();
  const invoice = page.getByRole("dialog", { name: "Payment receipt" });
  const receipt = invoice.getByRole("article", { name: "Payment receipt" });
  await expect(receipt).toContainText("9999004321");
  await expect(receipt).toContainText("XXXX XXXX 0124");
  await capture(page, "invoice");
});
