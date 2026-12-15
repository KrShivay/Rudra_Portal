import { expect, it } from "vitest";
import { sessionCookieName, sessionCookieSettings } from "../src/platform/session.js";
import { testConfig } from "./helpers.js";

it("uses the configured admin session cookie name and Secure attribute", () => {
  const secureConfig = testConfig();
  expect(sessionCookieName(secureConfig)).toBe("__Host-asid");
  expect(sessionCookieSettings(secureConfig)).toMatchObject({
    name: "__Host-asid",
    options: { secure: true, httpOnly: true, sameSite: "strict", path: "/" },
  });
  const insecureConfig = { ...secureConfig, SESSION_COOKIE_SECURE: false };
  expect(sessionCookieName(insecureConfig)).toBe("asid");
  expect(sessionCookieSettings(insecureConfig)).toMatchObject({
    name: "asid",
    options: { secure: false, httpOnly: true, sameSite: "strict", path: "/" },
  });
});
