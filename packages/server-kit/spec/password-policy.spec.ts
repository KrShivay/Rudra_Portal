import { describe, expect, it } from "vitest";
import { newPasswordSchema, passwordProblem } from "@rd/server-kit/password-policy";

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

describe("new password rule", () => {
  const code = (password: string) =>
    newPasswordSchema.safeParse(password).error?.issues[0]?.message;

  it.each(["abcdef12", "abcdefghij1234567890", "ab1!@# ?", `a1${"😀".repeat(18)}`])(
    "accepts 8 to 20 code points with a letter and a digit (%s)",
    (password) => {
      expect(code(password)).toBeUndefined();
    },
  );

  it.each(["abcde12", "abcdefghij12345678901", `a1${"😀".repeat(5)}`, "x1".repeat(600)])(
    "rejects a length outside 8 to 20 code points (%s)",
    (password) => {
      expect(code(password)).toBe("FIELD_PASSWORD_LENGTH");
    },
  );

  it.each(["abcdefgh", "12345678", "अबकखगघ१२३४", "abcd\t1234", "abcd\n1234"])(
    "rejects a missing letter or digit and unprintable characters (%s)",
    (password) => {
      expect(code(password)).toBe("FIELD_PASSWORD_COMPOSITION");
    },
  );

  it.each([
    "password1",
    "Password@123",
    "welcome123",
    "india123",
    "qwer1234",
    "a1b2c3d4",
    "chennai1",
    "shivam123",
    "recharge123",
    "temp@123",
  ])("keeps blocking common passwords that satisfy the rule (%s)", (password) => {
    expect(code(password)).toBeUndefined();
    expect(passwordProblem(password, {})).toBe("COMMON");
  });
});
