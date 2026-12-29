import { expect, it } from "vitest";
import { errorTag } from "../src/error-tag.js";

it("names the innermost cause and never its message", () => {
  const cause = Object.assign(new Error("private detail"), {
    name: "PostgresError",
    code: "42501",
  });
  const tag = errorTag(new Error("Failed query: private sql", { cause }));
  expect(tag).toEqual({ errorName: "PostgresError", errorCode: "42501" });
});

it("drops anything that is not a plain name or code", () => {
  expect(errorTag(Object.assign(new Error("x"), { code: "has private text" }))).toEqual({
    errorName: "Error",
    errorCode: undefined,
  });
  for (const value of [undefined, null, "text", 5])
    expect(errorTag(value)).toEqual({ errorName: undefined, errorCode: undefined });
});
