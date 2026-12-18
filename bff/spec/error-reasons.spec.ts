import { expect, it } from "vitest";
import { checkErrorReasonRegistry } from "./error-reason-registry.js";

it("requires and registers each error reason exactly once across the BFF and simulator", () => {
  expect(checkErrorReasonRegistry(new URL("../", import.meta.url))).toEqual([]);
});
