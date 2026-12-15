import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

export interface A11yOptions {
  include?: string | string[];
  exclude?: string | string[];
  disable?: string[];
}

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function expectNoA11yViolations(page: Page, options: A11yOptions = {}) {
  let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);

  if (options.include) {
    const targets = Array.isArray(options.include) ? options.include : [options.include];
    for (const selector of targets) builder = builder.include(selector);
  }
  if (options.exclude) {
    const targets = Array.isArray(options.exclude) ? options.exclude : [options.exclude];
    for (const selector of targets) builder = builder.exclude(selector);
  }
  if (options.disable && options.disable.length > 0) {
    builder = builder.disableRules(options.disable);
  }

  const results = await builder.analyze();
  await test.info().attach("axe-results.json", {
    body: JSON.stringify(results, null, 2),
    contentType: "application/json",
  });

  const failing = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );

  if (failing.length > 0) {
    const rows = failing.flatMap((v) =>
      v.nodes.map((node) => ({
        rule: v.id,
        impact: v.impact ?? "unknown",
        target: node.target.join(" "),
        help: v.help,
      })),
    );
    console.error(`\n[a11y] ${failing.length} serious/critical rule(s) failed on ${page.url()}:`);
    console.table(rows);
  }

  expect(failing, `Expected no serious/critical WCAG 2.2 AA violations on ${page.url()}`).toEqual(
    [],
  );
}
