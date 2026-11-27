import { expect, test as base, type Page } from "@playwright/test";
import { apiUrl, fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import {
  agentId,
  credential,
  signInAgent,
  simClearScenarios,
  simPost,
  type Credentials,
} from "../support/session";
import { openServicesMenu } from "../support/navigation";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const unit = 194_700; // RD Fingerprint Scanner, total per unit in paise
const start = 1_000_000;
const main = (page: Page) => page.getByRole("main");
const balance = (page: Page, paise: number) =>
  expect(page.getByLabel(/^Balance: ₹/)).toHaveAttribute(
    "aria-label",
    `Balance: ${inr.format(paise / 100)}`,
    { timeout: 30_000 },
  );
const bookings = (page: Page) => main(page).getByRole("table", { name: "Device bookings" });
const rowFor = (page: Page, id: string) =>
  bookings(page)
    .getByRole("row")
    .filter({ has: page.getByRole("button", { name: `Track booking ${id}` }) });
const tpinDialog = (page: Page) => page.getByRole("dialog", { name: "Confirm booking with TPIN" });

async function openDevices(page: Page) {
  await (
    await openServicesMenu(page)
  )
    .getByRole("menuitem", { name: "Device booking", exact: true })
    .click();
  await expect(main(page).getByRole("heading", { name: "Device booking" })).toBeVisible();
}

async function fillAddress(page: Page) {
  const form = page.getByRole("dialog", { name: "Book RD Fingerprint Scanner" });
  await form.getByLabel("Address line 1").fill("12 Market Road");
  await form.getByLabel("City").fill("Pune");
  await form.getByLabel("State", { exact: true }).fill("Maharashtra");
  await form.getByLabel("PIN code").fill("411001");
  return form;
}

async function enterTpin(page: Page, value: string) {
  await tpinDialog(page).getByLabel("TPIN", { exact: true }).fill(value);
  await tpinDialog(page).getByRole("button", { name: "Confirm", exact: true }).click();
}

// Book one scanner; returns the booking id from the BFF response.
async function book(page: Page, tpin: string) {
  await main(page).getByRole("button", { name: "Book RD Fingerprint Scanner" }).click();
  const form = await fillAddress(page);
  await form.getByRole("button", { name: "Continue to TPIN" }).click();
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/v1/devices/bookings" &&
      response.request().method() === "POST",
  );
  await enterTpin(page, tpin);
  const response = await created;
  return { id: (await response.json()).id as string, status: response.status() };
}

test.beforeEach(async () => {
  await resetFixtures();
  await simClearScenarios();
});
test.afterAll(async () => {
  await simClearScenarios();
});

test("books an RD device with a TPIN and follows it to delivery", async ({ page, credentials }) => {
  const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
  const wrongTpin = tpin === "111111" ? "222222" : "111111";
  await signInAgent(page, credentials, fixtures.ready);
  const id = await agentId(page, apiUrl());
  await simPost("/_sim/wallets", { agentId: id, balance: start });
  await page.reload();
  await openDevices(page);
  await balance(page, start);

  // Catalogue: the desktop scanner is on the list but cannot be booked.
  await expect(main(page).getByRole("heading", { name: "RD Fingerprint Scanner" })).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Book RD Desktop Scanner" })).toBeDisabled();

  // Form validation, then wrong and right TPIN.
  await main(page).getByRole("button", { name: "Book RD Fingerprint Scanner" }).click();
  const form = page.getByRole("dialog", { name: "Book RD Fingerprint Scanner" });
  await expect(form.getByLabel("Recipient name")).not.toHaveValue("");
  await form.getByRole("button", { name: "Continue to TPIN" }).click();
  await expect(form.getByText("Required", { exact: true })).toHaveCount(3);
  await form.getByLabel("PIN code").fill("123");
  await form.getByRole("button", { name: "Continue to TPIN" }).click();
  await expect(form.getByText("Enter a 6-digit PIN code")).toBeVisible();
  await form.getByRole("button", { name: "Cancel" }).click();

  await main(page).getByRole("button", { name: "Book RD Fingerprint Scanner" }).click();
  await (await fillAddress(page)).getByRole("button", { name: "Continue to TPIN" }).click();
  await enterTpin(page, wrongTpin);
  await expect(tpinDialog(page)).toContainText(/Incorrect TPIN\.\s+\d+ attempts? left\./);
  await balance(page, start);
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/v1/devices/bookings" &&
      response.request().method() === "POST" &&
      response.ok(),
  );
  await enterTpin(page, tpin);
  const booking = (await (await created).json()) as { id: string };
  await expect(page.getByText("Booked 1 × RD Fingerprint Scanner").first()).toBeVisible();
  const row = rowFor(page, booking.id);
  await expect(row.getByText("Booked", { exact: true })).toBeVisible();
  await balance(page, start - unit);

  // Core dispatches, then delivers; the detail drawer shows history, courier and tracking number.
  await simPost("/_sim/devices/dispatch", { agentId: id, id: booking.id, status: "dispatched" });
  await simPost("/_sim/devices/dispatch", { agentId: id, id: booking.id, status: "delivered" });
  await page.reload();
  await expect(row.getByText("Delivered", { exact: true })).toBeVisible();
  await row.getByRole("button", { name: `Track booking ${booking.id}` }).click();
  const drawer = page.getByRole("dialog", { name: "Booking details" });
  const history = drawer.getByRole("list", { name: "Booking history" });
  for (const status of ["Booked", "Dispatched", "Delivered"])
    await expect(history.getByText(status, { exact: true })).toBeVisible();
  await expect(drawer.getByText("Simulator Courier")).toBeVisible();
  await expect(drawer.getByText(`SIM-${booking.id}`).first()).toBeVisible();
});

test("a reversed booking shows Cancelled, then Refunded, and the wallet is credited back", async ({
  page,
  credentials,
}) => {
  const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
  await signInAgent(page, credentials, fixtures.ready);
  const id = await agentId(page, apiUrl());
  await simPost("/_sim/wallets", { agentId: id, balance: start });
  await simPost("/_sim/scenarios", {
    agentId: id,
    service: "devices",
    scenario: "reversal",
    remaining: 1,
    pendingMs: 2000,
  });
  await page.reload();
  await openDevices(page);
  const { id: bookingId } = await book(page, tpin);
  const row = rowFor(page, bookingId);
  await expect(row.getByText("Booked", { exact: true })).toBeVisible();
  const status = async () => {
    await page.reload();
    return row
      .getByRole("cell")
      .nth(1)
      .innerText()
      .catch(() => "");
  };
  await expect.poll(status, { timeout: 60_000, intervals: [2_000] }).toMatch(/Cancelled|Refunded/);
  await expect.poll(status, { timeout: 60_000, intervals: [3_000] }).toMatch(/Refunded/);
  await balance(page, start);
});

test("a one-use unavailable rule shows a retryable error and the same order then books", async ({
  page,
  credentials,
}) => {
  const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
  await signInAgent(page, credentials, fixtures.ready);
  const id = await agentId(page, apiUrl());
  await simPost("/_sim/wallets", { agentId: id, balance: start });
  await simPost("/_sim/scenarios", {
    agentId: id,
    service: "devices",
    scenario: "unavailable",
    remaining: 1,
  });
  await page.reload();
  await openDevices(page);
  await main(page).getByRole("button", { name: "Book RD Fingerprint Scanner" }).click();
  const form = await fillAddress(page);
  await form.getByRole("button", { name: "Continue to TPIN" }).click();
  await enterTpin(page, tpin);
  await expect(form.getByRole("alert")).toBeVisible();
  await balance(page, start);
  await form.getByRole("button", { name: "Continue to TPIN" }).click();
  await enterTpin(page, tpin);
  await expect(page.getByText("Booked 1 × RD Fingerprint Scanner").first()).toBeVisible();
  await balance(page, start - unit);
});
