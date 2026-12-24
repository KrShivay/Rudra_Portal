import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../contracts/sdk-config");
const JOURNEYS = [
  "journey-shop-visit.json",
  "journey-loan-visit.json",
  "journey-loan-call.json",
  "journey-collection.json",
];

function collect(node: unknown, out: Record<string, string>): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((n) => collect(n, out));
  const o = node as Record<string, unknown>;
  if (typeof o.key === "string" && typeof o.en === "string" && Object.keys(o).length === 2) {
    out[o.key] = o.en;
    return;
  }
  Object.values(o).forEach((v) => collect(v, out));
}

const en: Record<string, string> = {};
for (const f of JOURNEYS) {
  collect(JSON.parse(readFileSync(resolve(root, "samples", f), "utf8")), en);
}
const hi = JSON.parse(readFileSync(resolve(root, "i18n/sdk.journeys.hi.json"), "utf8")) as Record<
  string,
  string
>;

const tokens = (s: string) => (s.match(/<[A-Za-z]+>|\{[^}]*\}/g) ?? []).sort();

describe("sdk.journeys Hindi pack", () => {
  it("has a Hindi value for every English key of the three journeys, and nothing extra", () => {
    expect(Object.keys(en).length).toBeGreaterThan(150);
    expect(Object.keys(en).filter((k) => !hi[k])).toEqual([]);
    expect(Object.keys(hi).filter((k) => !(k in en))).toEqual([]);
  });

  it("keeps placeholders and uses Devanagari text", () => {
    for (const [k, v] of Object.entries(hi)) {
      expect(tokens(v), k).toEqual(tokens(en[k]!));
      expect(/[\u0900-\u097F]/.test(v) || /^[A-Za-z0-9 ]+$/.test(v), k).toBe(true);
    }
  });
});
