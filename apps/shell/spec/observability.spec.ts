import { afterEach, expect, it, vi } from "vitest";
import {
  initializeObservability,
  installGlobalErrorHandlers,
  scrubEvent,
  scrubText,
  scrubUrl,
} from "../src/observability";

const sentryMock = vi.hoisted(() => ({ loaded: 0 }));
vi.mock("@sentry/react", () => {
  sentryMock.loaded++;
  return { init: vi.fn(), captureException: vi.fn(), withScope: vi.fn() };
});

afterEach(() => vi.restoreAllMocks());

it("redacts sensitive keys and identifying values in events", () => {
  const event = scrubEvent({
    message: "mobile 9876543210 aadhaar 1234 5678 9012 PAN ABCDE1234F email a@b.com ref 123456789",
    request: {
      url: "https://example.test/service/abc123?mobile=9876543210",
      data: "secret",
      headers: { authorization: "Bearer secret" },
    },
    extra: {
      password: "secret",
      authorization: "Bearer secret",
      otp: "123456",
      aadhaar: "123456789012",
      mobile: "9876543210",
      safe: "ok",
    },
  });
  expect(event.message).not.toMatch(/9876543210|1234 5678 9012|ABCDE1234F|a@b.com|123456789/);
  expect(event.request).not.toHaveProperty("data");
  expect(event.request).not.toHaveProperty("headers");
  const extra = event.extra as Record<string, unknown>;
  for (const key of ["password", "authorization", "otp", "aadhaar", "mobile"])
    expect(extra[key]).toBe("[REDACTED]");
  expect(extra.safe).toBe("ok");
  expect(event.request?.url).not.toContain("abc123");
});

it("redacts URLs and long digit runs", () => {
  expect(scrubUrl("https://example.test/users/abc123/profile?q=9000000000")).toBe(
    "https://example.test/users/:id/profile",
  );
  expect(
    scrubText(
      "email me@example.test, mobile 9876543210, PAN ABCDE1234F, Aadhaar 123456789012 https://example.test/users/abc123?q=private",
    ),
  ).toBe(
    "email [REDACTED], mobile [REDACTED], PAN [REDACTED], Aadhaar [REDACTED] https://example.test/users/:id",
  );
});

it("reports a global error only once", () => {
  vi.stubEnv("NODE_ENV", "development");
  const report = vi.spyOn(console, "error").mockImplementation(() => {});
  const remove = installGlobalErrorHandlers();
  const error = new Error("failure");
  window.dispatchEvent(new ErrorEvent("error", { error, message: "failure" }));
  const rejection = Object.assign(new Event("unhandledrejection"), {
    promise: Promise.resolve(),
    reason: error,
  });
  window.dispatchEvent(rejection);
  remove();
  expect(report).toHaveBeenCalledTimes(1);
});

it("does not load the Sentry SDK when the public DSN is empty", async () => {
  const before = sentryMock.loaded;
  await initializeObservability({ apiUrl: "https://api.example.test", remotes: {}, flags: {} });
  expect(sentryMock.loaded).toBe(before);
});
