import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { fixtures } from "../support/helpers";
import { localSecrets } from "../support/local-deploy";
import { openServicesMenu } from "../support/navigation";
import { signInAgent, type Credentials } from "../support/session";

const test = base.extend<{}, { credentials: Credentials }>({
  credentials: [
    async ({}, use) => use(await localSecrets("fixtures.env.enc")),
    { scope: "worker" },
  ],
});

async function tabUntilFocused(page: Page, target: Locator, maxTabs = 40) {
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press("Tab");
    const isFocused = await target.evaluate((el) => document.activeElement === el);
    if (isFocused) return true;
  }
  return false;
}

async function hasVisibleFocusIndicator(locator: Locator) {
  return locator.evaluate((el) => {
    const check = (node: Element) => {
      const style = window.getComputedStyle(node);
      const hasOutline = style.outlineStyle !== "none" && style.outlineWidth !== "0px";
      const hasBoxShadow = style.boxShadow !== "none" && style.boxShadow !== "";
      return {
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
        boxShadow: style.boxShadow,
        visible: hasOutline || hasBoxShadow,
      };
    };
    const self = check(el);
    if (self.visible) return self;
    const root = el.closest(".MuiInputBase-root");
    if (!root) return self;
    const rootFocus = check(root);
    if (rootFocus.visible) return rootFocus;
    // Outlined inputs show focus as a thicker coloured border (WCAG 2.4.7).
    const outline = root.querySelector(".MuiOutlinedInput-notchedOutline");
    const borderWidth = outline ? window.getComputedStyle(outline).borderTopWidth : "0px";
    return { ...rootFocus, borderWidth, visible: parseFloat(borderWidth) >= 2 };
  });
}

test("tab order reaches primary action on login and visible focus indicator exists", async ({
  page,
}) => {
  await page.goto("/login");
  const mobileInput = page.getByLabel("Mobile number");
  await expect(mobileInput).toBeVisible();
  expect(await tabUntilFocused(page, mobileInput), "Tab should reach Mobile number").toBe(true);

  // The focused style lands a render after the focus event.
  await expect
    .poll(async () => (await hasVisibleFocusIndicator(mobileInput)).visible, {
      message: "Mobile number input shows a visible focus indicator",
    })
    .toBe(true);

  const signInBtn = page.getByRole("button", { name: "Sign in" });
  expect(await tabUntilFocused(page, signInBtn), "Tab should reach Sign in button").toBe(true);

  const btnFocus = await hasVisibleFocusIndicator(signInBtn);
  expect(btnFocus.visible, `Button focus indicator: ${JSON.stringify(btnFocus)}`).toBe(true);
});

test("tab order reaches primary action on a service form and Escape closes dialog returning focus", async ({
  page,
  credentials,
}) => {
  await signInAgent(page, credentials, fixtures.ready);

  // Escape closes Services menu/dialog and returns focus to opener
  const mobile = test.info().project.name.startsWith("mobile-");
  const opener = mobile
    ? page
        .getByRole("navigation", { name: "Bottom navigation" })
        .getByRole("button", { name: "Services", exact: true })
    : page
        .getByRole("navigation", { name: "Main navigation" })
        .getByRole("button", { name: "Services", exact: true });

  if (mobile) {
    await opener.click();
    await expect(page.getByRole("dialog", { name: /^Services\b/ })).toBeVisible();
  } else {
    await openServicesMenu(page);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: /^Services\b/ })).toHaveCount(0);
  await expect(opener).toBeFocused();

  // Tab order on Recharge service form
  await page.goto("/recharge");
  const main = page.getByRole("main");
  const mobileField = main.getByRole("textbox", { name: "Mobile number" });
  await expect(mobileField).toBeVisible();
  await mobileField.focus();

  const nextBtn = main.getByRole("button", { name: "Next" });
  expect(await tabUntilFocused(page, nextBtn), "Tab should reach Next button on /recharge").toBe(
    true,
  );

  const nextFocus = await hasVisibleFocusIndicator(nextBtn);
  expect(nextFocus.visible, `Service button focus indicator: ${JSON.stringify(nextFocus)}`).toBe(
    true,
  );
});
