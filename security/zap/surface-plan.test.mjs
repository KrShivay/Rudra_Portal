import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildPlan, scannedContract, surfaces } from "./surface-plan.mjs";

const read = (name) =>
  JSON.parse(readFileSync(new URL(`../../contracts/${name}/openapi.json`, import.meta.url)));

test("each surface scans its reads and only the listed writes", () => {
  for (const [target, { probe, writes }] of Object.entries(surfaces)) {
    const { paths } = scannedContract(target);
    assert.ok("get" in paths[probe], `${target} probe is missing from the contract`);
    const written = Object.entries(paths)
      .filter(([, item]) => ["post", "put", "patch", "delete"].some((method) => method in item))
      .map(([path]) => path);
    assert.deepEqual(written.sort(), [...writes].sort(), target);
    assert.match(buildPlan(target, "8443").env.contexts[0].urls[0], /\.v2\.localhost:8443\/$/);
  }
});

test("every read route belongs to one signed-in run", () => {
  const own = Object.values(surfaces).map((surface) => surface.includes);
  const other = /^\/(?:portal|sales|admin|healthz|readyz|metrics)(?:\/|$)/;
  for (const spec of [read("bff-api"), read("admin-api")])
    for (const path of Object.keys(spec.paths))
      assert.equal(
        own.filter((includes) => includes(path)).length,
        other.test(path) ? 0 : 1,
        `${path} is not in exactly one scan`,
      );
});
