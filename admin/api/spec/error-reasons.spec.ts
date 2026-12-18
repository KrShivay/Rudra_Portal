import { expect, it } from "vitest";
import { checkErrorReasonRegistry } from "../../../bff/spec/error-reason-registry.js";

it("requires a registered, unique reason at every Admin API error site", () => {
  expect(checkErrorReasonRegistry(new URL("../", import.meta.url), true)).toEqual([]);
});
