import { expect, test as base, type Page } from "@playwright/test";
import { fixtures, resetFixtures } from "../support/helpers";
import { adminOrigin, kycOrigin, localSecrets } from "../support/local-deploy";
import { credential, signInAgent, signInStaff, type Credentials } from "../support/session";
import { assertNoLayoutFindings, collectLayoutFindings } from "./checks";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

const main = (page: Page) => page.getByRole("main");

// Another suite may have done the day's AePS authentication, which hides the prompt checked here.
test.beforeAll(resetFixtures);

test("signed-out login and recovery pages", async ({ page }) => {
  const findings: string[] = [];

  await page.goto("/login");
  const signIn = page.getByTestId("signin-submit");
  await expect(signIn).toBeVisible();
  findings.push(
    ...(await collectLayoutFindings(page, "login", {
      primaryAction: signIn,
      expectNav: false,
    })),
  );

  await page.goto("/recover/password");
  const sendOtp = page.getByTestId("recovery-send-otp");
  await expect(sendOtp).toBeVisible();
  findings.push(
    ...(await collectLayoutFindings(page, "recover-password", {
      primaryAction: sendOtp,
      expectNav: false,
    })),
  );

  await page.goto("/recover/pin");
  const recoverPinAction = page
    .getByTestId("recovery-send-otp")
    .or(page.getByTestId("signin-submit"));
  await expect(recoverPinAction).toBeVisible();
  findings.push(
    ...(await collectLayoutFindings(page, "recover-pin", {
      primaryAction: recoverPinAction,
      expectNav: false,
    })),
  );

  assertNoLayoutFindings(findings);
});

test("signed-in agent portal pages", async ({ page, credentials }) => {
  const findings: string[] = [];

  await signInAgent(page, credentials, fixtures.ready);

  // Dashboard home (also hosts Notices)
  await expect(main(page).getByRole("region", { name: "Today's volume" })).toBeVisible();
  await expect(main(page).getByRole("status", { name: "Loading today's volume" })).toBeHidden();
  const dashboardAction = main(page)
    .getByRole("button", { name: /New transaction/ })
    .or(main(page).getByRole("link", { name: "Add money" }));
  await expect(dashboardAction).toBeVisible();
  await expect(
    main(page)
      .getByRole("region", { name: "Recent transactions" })
      .getByRole("link", { name: "Review more transactions in Reports" }),
  ).toBeVisible();
  findings.push(
    ...(await collectLayoutFindings(page, "dashboard-home", {
      primaryAction: dashboardAction,
    })),
  );

  // Reports with filter panel open
  await page.goto("/reports");
  const filterButton = main(page).getByRole("button", { name: "Filter", exact: true });
  const todayTab = main(page).getByRole("tab", { name: "Today" });
  await expect(filterButton.or(todayTab)).toBeVisible();
  if (await filterButton.isVisible()) {
    await filterButton.click();
  }
  await expect(todayTab).toBeVisible();
  findings.push(
    ...(await collectLayoutFindings(page, "reports-filters", {
      primaryAction: todayTab,
    })),
  );

  // One service per kind (open forms only, no money transactions)
  const services = [
    {
      path: "/recharge",
      name: "service-recharge",
      ready: () => main(page).getByRole("textbox", { name: /Mobile number|Subscriber ID/ }),
      primary: () => main(page).getByRole("button", { name: "Next", exact: true }),
    },
    {
      path: "/bbps",
      name: "service-bbps",
      primary: () =>
        main(page).getByRole("tabpanel", { name: "Pay bill" }).getByRole("button").first(),
    },
    {
      path: "/dmt",
      name: "service-dmt",
      ready: () => main(page).getByRole("textbox", { name: "Customer mobile number" }),
      primary: () => main(page).getByRole("button", { name: "Look up" }),
    },
    {
      path: "/aeps",
      name: "service-aeps",
      prepare: async () => {
        const dialog = page.getByRole("dialog", { name: "Authenticate for today" });
        const inline = main(page).getByTestId("aeps-customer-authenticate");
        await expect(dialog.or(inline)).toBeVisible();
        if (await dialog.isVisible()) {
          await dialog.getByRole("button", { name: "Cancel" }).click();
          await expect(dialog).toBeHidden();
          await page.evaluate(() => window.scrollTo(0, 0));
        }
      },
      primary: () => main(page).getByTestId("aeps-customer-authenticate"),
    },
    {
      path: "/settlement",
      name: "service-settlement",
      primary: () => main(page).getByRole("button", { name: /^(Next|Go to Accounts)$/ }),
    },
    {
      path: "/upi",
      name: "service-upi",
      ready: () => main(page).getByRole("textbox", { name: "Customer mobile number" }),
      primary: () => main(page).getByRole("button", { name: "Review", exact: true }),
    },
    {
      path: "/pg",
      name: "service-pg",
      ready: () => main(page).getByRole("textbox", { name: "Customer mobile" }),
      primary: () => main(page).getByRole("button", { name: "Look up customer", exact: true }),
    },
  ];

  for (const service of services) {
    await page.goto(service.path);
    if ("prepare" in service && service.prepare) {
      await service.prepare();
    }
    const primary = service.primary();
    if (service.ready) {
      await expect(service.ready()).toBeVisible();
    }
    await expect(primary).toBeVisible();
    findings.push(
      ...(await collectLayoutFindings(page, service.name, {
        primaryAction: primary,
      })),
    );
  }

  // Profile and Security
  await page.goto("/profile");
  const profileAction = main(page).getByRole("link", { name: /My details/ });
  await expect(profileAction).toBeVisible();
  findings.push(
    ...(await collectLayoutFindings(page, "profile", {
      primaryAction: profileAction,
    })),
  );

  await page.goto("/profile/security");
  const securityAction = main(page).getByRole("button", { name: "Log out all other devices" });
  await expect(securityAction).toBeVisible();
  await expect(
    main(page)
      .getByRole("table", { name: "Active sessions" })
      .or(main(page).getByText("No active sessions")),
  ).toBeVisible();
  findings.push(
    ...(await collectLayoutFindings(page, "profile-security", {
      primaryAction: securityAction,
    })),
  );

  // Support (Help & support)
  await page.goto("/support");
  const supportAction = main(page).getByTestId("support-ticket-submit");
  await expect(supportAction).toBeVisible();
  await expect(main(page).getByTestId("support-tickets-loading")).toBeHidden();
  findings.push(
    ...(await collectLayoutFindings(page, "support", {
      primaryAction: supportAction,
    })),
  );

  assertNoLayoutFindings(findings);
});

test("admin web landing page", async ({ browser, credentials }) => {
  const { viewport, isMobile, hasTouch } = test.info().project.use;
  const context = await browser.newContext({
    baseURL: adminOrigin(),
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
    viewport,
    isMobile,
    hasTouch,
  });
  try {
    const page = await context.newPage();
    await signInStaff(page, credentials, "admin");
    const adminAction = page.getByRole("main").getByRole("button", { name: "Create user" });
    await expect(adminAction).toBeVisible();
    const findings = await collectLayoutFindings(page, "admin-landing", {
      primaryAction: adminAction,
      navLocators: [
        page.getByRole("button", { name: "Menu" }),
        page.getByRole("button", { name: "Open navigation" }),
        page.getByRole("navigation", { name: "Main navigation" }),
      ],
    });
    assertNoLayoutFindings(findings);
  } finally {
    await context.close();
  }
});

test("kyc web landing page", async ({ browser, credentials }) => {
  const { viewport, isMobile, hasTouch } = test.info().project.use;
  const context = await browser.newContext({
    baseURL: kycOrigin(),
    ignoreHTTPSErrors: true,
    reducedMotion: "reduce",
    viewport,
    isMobile,
    hasTouch,
  });
  try {
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByRole("textbox", { name: "Staff email" }).fill("kyc_officer@backoffice.example");
    await page.getByLabel(/^Password\b/).fill(credential(credentials, "ADMIN_FIXTURE_PASSWORD"));
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "My queue", exact: true })).toBeVisible();
    const kycAction = page
      .getByRole("main")
      .getByRole("button", { name: /^(Search|Filters)$/ })
      .first();
    await expect(kycAction).toBeVisible();
    await expect(
      page
        .getByRole("main")
        .getByRole("region", { name: /results$/ })
        .first(),
    ).not.toHaveAttribute("aria-busy", "true");

    const findings = await collectLayoutFindings(page, "kyc-landing", {
      primaryAction: kycAction,
      navLocators: [
        page.getByRole("button", { name: "Open navigation" }),
        page.getByRole("navigation", { name: "KYC navigation" }),
      ],
    });
    assertNoLayoutFindings(findings);
  } finally {
    await context.close();
  }
});
