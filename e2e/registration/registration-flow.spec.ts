import { expect, test as base } from "@playwright/test";
import { resetFixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { credential, signInAgent, type Credentials } from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

test.beforeEach(async () => {
  await resetFixtures();
});

test("lists registration options and resumes business_details across reload", async ({
  page,
  credentials,
}) => {
  await signInAgent(page, credential(credentials, "agent1"));
  await page.goto("/registration");

  await expect(page.getByTestId("registration-list")).toBeVisible();
  await expect(page.getByTestId("registration-option-example_bank")).toBeVisible();
  await expect(page.getByTestId("registration-option-business_details")).toBeVisible();

  await page.getByTestId("registration-business_details-continue").click();
  await expect(page).toHaveURL(/\/registration\/business_details$/);

  await page.reload();
  await expect(page.getByTestId("registration-business_details-form")).toBeVisible();
});
