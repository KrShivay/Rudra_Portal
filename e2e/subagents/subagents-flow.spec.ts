import { expect, test as base, type Page } from "@playwright/test";
import { geoHeaders } from "../support/geo";
import { apiUrl, fixtures, resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { agentId, auditRows, credential, signInAgent, type Credentials } from "../support/session";
import { openAccountMenu } from "../support/navigation";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const main = (page: Page) => page.getByRole("main");
const list = (page: Page) => main(page).getByTestId("subagents-list");
const rows = (page: Page) => list(page).getByTestId(/^subagents-row-/);
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const tpinDialog = (page: Page) => page.getByTestId("subagent-tpin");

async function enterTpin(page: Page, value: string) {
  const dialog = tpinDialog(page);
  await dialog.getByTestId("subagent-tpin-input").fill(value);
  await dialog.getByTestId("subagent-tpin-confirm").click();
}

async function fillForm(page: Page, mobile: string, pinCode: string) {
  const dialog = page.getByTestId("subagent-create-dialog");
  await dialog.getByTestId("subagent-create-first-name").fill("Fatima");
  await dialog.getByTestId("subagent-create-last-name").fill("Fictional");
  await dialog.getByTestId("subagent-create-mobile").fill(mobile);
  await dialog.getByTestId("subagent-create-address").fill("7 Test Lane");
  await dialog.getByTestId("subagent-create-state").click();
  await page.getByTestId("subagent-create-state-mh").click();
  await dialog.getByTestId("subagent-create-pin-code").fill(pinCode);
  return dialog;
}

test.beforeEach(async () => {
  await resetFixtures();
});

test("a distributor lists, searches, creates, deactivates and edits sub-agents", async ({
  page,
  credentials,
}) => {
  const tpin = credential(credentials, "TEST_FIXTURE_TPIN");
  const wrongTpin = tpin === "111111" ? "222222" : "111111";
  await signInAgent(page, credentials, fixtures.distributor);
  const id = await agentId(page, apiUrl());

  await (
    await openAccountMenu(page)
  )
    .getByRole("menuitem", { name: "Sub-agents", exact: true })
    .click();
  await expect(page).toHaveURL(/\/subagents$/);
  // The simulator also lists the `ready` fixture agent, the network suite's member.
  await expect(rows(page)).toHaveCount(5);
  await expect(row(page, "Ready Agent").getByText(/XXXXXX0002/)).toBeVisible();
  for (const suffix of ["0001", "0003", "0004"])
    await expect(list(page).getByText(new RegExp(`XXXXXX${suffix}`))).toBeVisible();
  expect(await list(page).innerText()).not.toMatch(/\d{10}/);

  // Search and status filter, then clear both.
  await main(page).getByTestId("subagents-search-input").fill("chitra");
  await main(page).getByTestId("subagents-search-submit").click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Chitra Demo")).toBeVisible();
  await main(page).getByTestId("subagents-search-input").fill("");
  await main(page).getByTestId("subagents-search-submit").click();
  await expect(rows(page)).toHaveCount(5);
  await main(page).getByTestId("subagents-status").click();
  await page.getByTestId("subagents-status-pending").click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Dev Pending")).toBeVisible();
  await main(page).getByTestId("subagents-status").click();
  await page.getByTestId("subagents-status-all").click();
  await expect(rows(page)).toHaveCount(5);

  // Create: client-side validation, then TPIN.
  await main(page).getByTestId("subagents-add").click();
  const form = page.getByTestId("subagent-create-dialog");
  await form.getByTestId("subagent-create-submit").click();
  await expect(form.getByText("Required", { exact: true })).toHaveCount(4);
  await form.getByTestId("subagent-create-mobile").fill("12345");
  await form.getByTestId("subagent-create-pin-code").fill("41");
  await form.getByTestId("subagent-create-submit").click();
  await expect(form.getByText("Enter a 10-digit mobile number")).toBeVisible();
  await expect(form.getByText("Enter a 6 digit PIN code.")).toBeVisible();
  await fillForm(page, "9811100001", "411001");
  await form.getByTestId("subagent-create-submit").click();
  await enterTpin(page, wrongTpin);
  await expect(tpinDialog(page)).toContainText(/Incorrect TPIN\.\s+\d+ attempts? left\./);
  await enterTpin(page, tpin);
  await expect(page).toHaveURL(/\/subagents\/[0-9a-f-]{36}$/);
  await expect(
    main(page).getByTestId("subagent-header").getByRole("heading", { name: "Fatima Fictional" }),
  ).toBeVisible();
  await expect(main(page).getByText("Pending", { exact: true })).toBeVisible();
  await expect(main(page).getByTestId(/^subagent-status-(active|inactive)$/)).toHaveCount(0);

  // Same mobile again, then an unknown PIN code.
  await main(page).getByTestId("subagent-back").click();
  await expect(rows(page)).toHaveCount(6);
  await main(page).getByTestId("subagents-add").click();
  await fillForm(page, "9811100001", "411001");
  await form.getByTestId("subagent-create-submit").click();
  await enterTpin(page, tpin);
  await expect(form.getByTestId("subagent-create-error")).toContainText("already registered");
  await form.getByTestId("subagent-create-mobile").fill("9811100002");
  await form.getByTestId("subagent-create-pin-code").fill("411000");
  await form.getByTestId("subagent-create-submit").click();
  await enterTpin(page, tpin);
  await expect(form.getByTestId("subagent-create-error")).toContainText("Enter a valid PIN code");
  await form.getByTestId("subagent-create-cancel").click();

  // Deactivate and activate Asha.
  await row(page, "Asha Fictional")
    .getByTestId(/^subagents-view-/)
    .click();
  await main(page).getByTestId("subagent-status-inactive").click();
  const confirm = page.getByTestId("subagent-status-dialog");
  await confirm.getByTestId("subagent-status-reason").fill("Field audit");
  await confirm.getByTestId("subagent-status-submit").click();
  await enterTpin(page, tpin);
  await expect(main(page).getByText("Inactive", { exact: true })).toBeVisible();
  await main(page).getByTestId("subagent-status-active").click();
  await page.getByTestId("subagent-status-dialog").getByTestId("subagent-status-submit").click();
  await enterTpin(page, tpin);
  await expect(main(page).getByText("Active", { exact: true })).toBeVisible();

  // Services and limit.
  const services = main(page).getByTestId("subagent-services-list");
  await services.getByTestId("subagent-service-bc").check();
  await services.getByTestId("subagent-service-bbps").uncheck();
  const limit = main(page).getByTestId("subagent-limit");
  await limit.fill("100001");
  await expect(main(page).getByText(/Cannot be more than your own limit/)).toBeVisible();
  // Save stays available on an invalid limit and moves to the field instead of asking for the TPIN.
  await main(page).getByTestId("subagent-services-save").click();
  await expect(limit).toBeFocused();
  await expect(tpinDialog(page)).toBeHidden();
  await limit.fill("40000");
  await main(page).getByTestId("subagent-services-save").click();
  await enterTpin(page, tpin);
  await expect(tpinDialog(page)).toBeHidden();
  await expect(main(page).getByTestId("subagent-services-save")).toBeDisabled();
  await page.reload();
  const saved = main(page).getByTestId("subagent-services-list");
  await expect(saved.getByTestId("subagent-service-bc")).toBeChecked();
  await expect(saved.getByTestId("subagent-service-bbps")).not.toBeChecked();
  await expect(saved.getByTestId("subagent-service-recharge")).toBeChecked();
  await expect(main(page).getByTestId("subagent-limit")).toHaveValue("40000");

  // The audit log holds ids and codes, never names, mobiles, addresses or the TPIN.
  const audit = await auditRows(id, "subagent.");
  const actions = audit.map((entry) => entry.action);
  for (const action of ["subagent.created", "subagent.status.set", "subagent.services.updated"])
    expect(actions).toContain(action);
  const text = JSON.stringify(audit);
  for (const secret of ["Fatima", "Asha", "9811100001", "7 Test Lane", tpin])
    expect(text).not.toContain(secret);
});

test("other roles do not see sub-agents", async ({ page, credentials }) => {
  await signInAgent(page, credentials, fixtures.ready);
  const account = await openAccountMenu(page);
  await expect(account.getByTestId("shell-account-profile")).toBeVisible();
  await expect(account.getByRole("menuitem", { name: "Sub-agents", exact: true })).toHaveCount(0);

  await page.goto("/subagents");
  await expect(page.getByTestId("subagents-forbidden")).toBeVisible();
  for (const path of ["/portal/subagents/v1", "/portal/subagents/v1/states"]) {
    const response = await page.request.get(`${apiUrl()}${path}`, { headers: geoHeaders() });
    expect(response.status()).toBe(403);
    expect((await response.json()).code).toBe("SUBAGENT_NOT_MANAGER");
  }
});
