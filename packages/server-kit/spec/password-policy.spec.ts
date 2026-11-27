import { describe, expect, it } from "vitest";
import { passwordProblem } from "@rd/server-kit/password-policy";

describe("password policy", () => {
  it.each([
    "1234567890QWERTY",
    "Ｐ＠ｓｓｗ０ｒｄ１２３！",
    "ＢＨＡＲＡＴ２０２６!",
    "P4y7m-2026!",
    "W3lc0m3@2026",
    "distributor2026!",
    "1990!!!!!!!!",
  ])("rejects common passwords and predictable variants (%s)", (password) => {
    expect(passwordProblem(password, {})).toBe("COMMON");
  });

  it.each([
    "Lantern-9876543210-Ridge",
    "Lantern-543210-Ridge",
    "Lantern-Bh4tt-Ridge",
    "Lantern-शर्मा-Ridge",
  ])("rejects account details inside a password (%s)", (password) => {
    expect(passwordProblem(password, { name: "Dev Bhatt-शर्मा", mobile: "+91 9876543210" })).toBe(
      "PERSONAL",
    );
  });

  it.each([
    "abaabababbba",
    "aaaaaaaaa!Xz",
    "Xabcdefghi!7",
    "Xihgfedcba!7",
    "X012345678!z",
    "ABxyABxyABxy#67",
    "Kite3Xw0bKite3Xw0b#Z!",
  ])("rejects low diversity and long runs (%s)", (password) => {
    expect(passwordProblem(password, {})).toBe("REPETITIVE");
  });

  it("accepts a strong passphrase, short name tokens, and runs below the threshold", () => {
    expect(passwordProblem("Monsoon-Lantern-82-Ridge", {})).toBeNull();
    expect(passwordProblem("Dev-Lantern-82-Ridge", { name: "Dev Bhatt" })).toBeNull();
    expect(passwordProblem("Xabcdefgh!7Z", {})).toBeNull();
  });
});
