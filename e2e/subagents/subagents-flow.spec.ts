import { expect, test as base, type Page } from "@playwright/test";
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
const list = (page: Page) => main(page).getByRole("list", { name: "Sub-agents" });
const rows = (page: Page) => list(page).getByRole("listitem");
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const tpinDialog = (page: Page) => page.getByRole("dialog", { name: "Confirm with TPIN" });

async function enterTpin(page: Page, value: string) {
  const dialog = tpinDialog(page);
  await dialog.getByLabel("TPIN", { exact: true }).fill(value);
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
}

async function fillForm(page: Page, mobile: string, pinCode: string) {
  const dialog = page.getByRole("dialog", { name: "Add sub-agent" });
  await dialog.getByLabel("First name").fill("Fatima");
  await dialog.getByLabel("Last name").fill("Fictional");
  await dialog.getByLabel("Mobile number").fill(mobile);
  await dialog.getByLabel("Address").fill("7 Test Lane");
  await dialog.getByRole("button", { name: "State" }).click();
  await page.getByRole("option", { name: "Maharashtra", exact: true }).click();
  await dialog.getByLabel("PIN code").fill(pinCode);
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
  await main(page).getByLabel("Search by name or mobile").fill("chitra");
  await main(page).getByRole("button", { name: "Search", exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Chitra Demo")).toBeVisible();
  await main(page).getByLabel("Search by name or mobile").fill("");
  await main(page).getByRole("button", { name: "Search", exact: true }).click();
  await expect(rows(page)).toHaveCount(5);
  await main(page).getByRole("button", { name: "Status" }).click();
  await page.getByRole("option", { name: "Pending", exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, "Dev Pending")).toBeVisible();
  await main(page).getByRole("button", { name: "Status" }).click();
  await page.getByRole("option", { name: "All", exact: true }).click();
  await expect(rows(page)).toHaveCount(5);

  // Create: client-side validation, then TPIN.
  await main(page).getByRole("button", { name: "Add sub-agent", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Add sub-agent" });
  await form.getByRole("button", { name: "Continue to TPIN" }).click();
  await expect(form.getByText("Required", { exact: true })).toHaveCount(4);
  await form.getByLabel("Mobile number").fill("12345");
  await form.getByLabel("PIN code").fill("41");
  await form.getByRole("button", { name: "Continue to TPIN" }).click();
  await expect(form.getByText("Enter a 10-digit mobile number")).toBeVisible();
  await expect(form.getByText("Enter a 6-digit PIN code")).toBeVisible();
  await fillForm(page, "9811100001", "411001");
  await form.getByRole("button", { name: "Continue to TPIN" }).click();
  await enterTpin(page, wrongTpin);
  await expect(tpinDialog(page)).toContainText(/Incorrect TPIN\.\s+\d+ attempts? left\./);
  await enterTpin(page, tpin);
  await expect(page).toHaveURL(/\/subagents\/[0-9a-f-]{36}$/);
  await expect(main(page).getByRole("heading", { name: "Fatima Fictional" })).toBeVisible();
  await expect(main(page).getByText("Pending", { exact: true })).toBeVisible();
  await expect(main(page).getByRole("button", { name: /activate sub-agent/i })).toHaveCount(0);

  // Same mobile again, then an unknown PIN code.
  await main(page).getByRole("link", { name: "Back to sub-agents" }).click();
  await expect(rows(page)).toHaveCount(6);
  await main(page).getByRole("button", { name: "Add sub-agent", exact: true }).click();
  await fillForm(page, "9811100001", "411001");
  await form.getByRole("button", { name: "Continue to TPIN" }).click();
  await enterTpin(page, tpin);
  await expect(form.getByRole("alert")).toContainText("already registered");
  await form.getByLabel("Mobile number").fill("9811100002");
  await form.getByLabel("PIN code").fill("411000");
  await form.getByRole("button", { name: "Continue to TPIN" }).click();
  await enterTpin(page, tpin);
  await expect(form.getByRole("alert")).toContainText("Enter a valid PIN code");
  await form.getByRole("button", { name: "Cancel" }).click();

  // Deactivate and activate Asha.
  await row(page, "Asha Fictional").getByRole("link", { name: /^View/ }).click();
  await main(page).getByRole("button", { name: "Deactivate sub-agent" }).click();
  const confirm = page.getByRole("dialog", { name: "Deactivate Asha Fictional?" });
  await confirm.getByLabel("Reason (optional)").fill("Field audit");
  await confirm.getByRole("button", { name: "Continue to TPIN" }).click();
  await enterTpin(page, tpin);
  await expect(main(page).getByText("Inactive", { exact: true })).toBeVisible();
  await main(page).getByRole("button", { name: "Activate sub-agent" }).click();
  await page
    .getByRole("dialog", { name: "Activate Asha Fictional?" })
    .getByRole("button", { name: "Continue to TPIN" })
    .click();
  await enterTpin(page, tpin);
  await expect(main(page).getByText("Active", { exact: true })).toBeVisible();

  // Services and limit.
  const services = main(page).getByRole("list", { name: "Services" });
  await services.getByLabel("Money transfer").check();
  await services.getByLabel("Bill payments").uncheck();
  const limit = main(page).getByLabel("Limit (₹)");
  await limit.fill("100001");
  await expect(main(page).getByText(/Cannot be more than your own limit/)).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Save changes" })).toBeDisabled();
  await limit.fill("40000");
  await main(page).getByRole("button", { name: "Save changes" }).click();
  await enterTpin(page, tpin);
  await expect(tpinDialog(page)).toBeHidden();
  await expect(main(page).getByRole("button", { name: "Save changes" })).toBeDisabled();
  await page.reload();
  const saved = main(page).getByRole("list", { name: "Services" });
  await expect(saved.getByLabel("Money transfer")).toBeChecked();
  await expect(saved.getByLabel("Bill payments")).not.toBeChecked();
  await expect(saved.getByLabel("Recharge")).toBeChecked();
  await expect(main(page).getByLabel("Limit (₹)")).toHaveValue("40000");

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
  await expect(account.getByRole("menuitem", { name: "Profile", exact: true })).toBeVisible();
  await expect(account.getByRole("menuitem", { name: "Sub-agents", exact: true })).toHaveCount(0);

  await page.goto("/subagents");
  await expect(page.getByText("Sub-agents are not available")).toBeVisible();
  for (const path of ["/v1/subagents", "/v1/subagents/states"]) {
    const response = await page.request.get(`${apiUrl()}${path}`);
    expect(response.status()).toBe(403);
    expect((await response.json()).code).toBe("SUBAGENT_NOT_MANAGER");
  }
});
