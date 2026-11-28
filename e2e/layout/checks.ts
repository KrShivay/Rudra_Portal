import { expect, test, type Locator, type Page } from "@playwright/test";

export interface LayoutCheckOptions {
  /** Locator for the page's primary action control. */
  primaryAction: Locator;
  /** Whether to check that top/mobile navigation is reachable (skip on signed-out pages). */
  expectNav?: boolean;
  /** Navigation locators to check (first visible one must be inside the viewport). */
  navLocators?: Locator[];
}

export async function applyTextZoomIfDesktop(page: Page) {
  if (test.info().project.name !== "desktop-1280-text200") return;

  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

async function checkHorizontalOverflow(page: Page): Promise<string[]> {
  const result = await page.evaluate(() => {
    const root = document.scrollingElement ?? document.documentElement;
    const innerWidth = window.innerWidth;
    const scrollWidth = root.scrollWidth;
    if (scrollWidth <= innerWidth + 1) return null;

    let widestSelector = "document";
    let widestRight = scrollWidth;
    let widestWidth = scrollWidth;

    const describe = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      const id = el.id ? `#${el.id}` : "";
      const role = el.getAttribute("role");
      const label = el.getAttribute("aria-label");
      const cls =
        typeof el.className === "string" && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}`
          : "";
      const extra = label ? `[aria-label="${label}"]` : role ? `[role="${role}"]` : "";
      return `${tag}${id}${cls}${extra}`;
    };

    for (const el of document.querySelectorAll("body *")) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right > innerWidth + 1 && rect.right >= widestRight) {
        widestRight = Math.round(rect.right);
        widestWidth = Math.round(rect.width);
        widestSelector = describe(el);
      }
    }

    return `horizontal overflow: scrollWidth=${scrollWidth} > innerWidth=${innerWidth} (widest: ${widestSelector}, width=${widestWidth}, right=${widestRight})`;
  });

  return result ? [result] : [];
}

async function checkPrimaryAction(page: Page, target: Locator): Promise<string[]> {
  if ((await target.count()) === 0) {
    return ["primary action button not found"];
  }
  const btn = target.first();
  if (!(await btn.isVisible())) {
    return ["primary action button is not visible"];
  }
  await btn.scrollIntoViewIfNeeded();
  const box = await btn.boundingBox();
  const vp = page.viewportSize();
  if (!box || !vp) {
    return ["primary action button has no boundingBox"];
  }
  if (
    box.width <= 0 ||
    box.height <= 0 ||
    box.x < -1 ||
    box.y < -1 ||
    box.x + box.width > vp.width + 1 ||
    box.y + box.height > vp.height + 1
  ) {
    return [
      `primary action button outside viewport: box=(${Math.round(box.x)},${Math.round(box.y)},${Math.round(box.width)}x${Math.round(box.height)}) viewport=${vp.width}x${vp.height}`,
    ];
  }
  return [];
}

async function checkClippedControls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const findings: string[] = [];
    const seen = new Set<string>();
    const controls = document.querySelectorAll('button, [role="tab"], .MuiChip-root');
    for (const el of controls) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
        const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
        const label = el.getAttribute("aria-label") || text || el.tagName.toLowerCase();
        const key = `${label}:${el.scrollWidth}:${el.clientWidth}`;
        if (!seen.has(key)) {
          seen.add(key);
          findings.push(
            `clipped text in "${label}" (scrollWidth=${el.scrollWidth} > clientWidth=${el.clientWidth})`,
          );
        }
      }
    }
    return findings;
  });
}

async function checkNavigationReachable(page: Page, locators: Locator[]): Promise<string[]> {
  const vp = page.viewportSize();
  if (!vp) return ["no viewport size for navigation check"];

  for (const loc of locators) {
    if ((await loc.count()) > 0 && (await loc.first().isVisible())) {
      const box = await loc.first().boundingBox();
      if (
        box &&
        box.width > 0 &&
        box.height > 0 &&
        box.x >= -1 &&
        box.y >= -1 &&
        box.x + box.width <= vp.width + 1 &&
        box.y + box.height <= vp.height + 1
      ) {
        return [];
      }
      return [
        `navigation control outside viewport: ${box ? `${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}x${Math.round(box.height)}` : "no box"}`,
      ];
    }
  }
  return ["top navigation / menu button not visible or reachable"];
}

export async function collectLayoutFindings(
  page: Page,
  pageName: string,
  options: LayoutCheckOptions,
): Promise<string[]> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await applyTextZoomIfDesktop(page);

  const issues: string[] = [...(await checkHorizontalOverflow(page))];

  if (options.expectNav !== false) {
    const defaultNavs = [
      page.getByRole("button", { name: "Open navigation" }),
      page.getByRole("navigation", { name: "Main navigation" }),
      page.getByRole("navigation", { name: "Bottom navigation" }),
    ];
    issues.push(...(await checkNavigationReachable(page, options.navLocators ?? defaultNavs)));
  }

  issues.push(
    ...(await checkPrimaryAction(page, options.primaryAction)),
    ...(await checkClippedControls(page)),
  );

  return issues.map((issue) => `[${pageName}] ${issue}`);
}

export function assertNoLayoutFindings(findings: string[]) {
  expect.soft(findings, findings.join("\n")).toEqual([]);
}
