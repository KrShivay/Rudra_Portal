import type { ErrorEvent } from "@sentry/node";
import { describe, expect, it } from "vitest";
import { initSentry, reportSentryError, scrubSentryEvent } from "../src/sentry.js";

describe("initSentry without a DSN", () => {
  it("does not initialize the SDK when the DSN is empty or unset", async () => {
    for (const dsn of [undefined, ""]) {
      const handle = await initSentry({
        service: "rd-test",
        version: "0.0.0",
        dsn,
        environment: "test",
        tracesSampleRate: 0,
      });
      expect(handle).toBeUndefined();
    }
    expect(() =>
      reportSentryError(new Error("boom"), {
        requestId: "req-12345678",
        code: "INTERNAL_ERROR",
        reason: "UNHANDLED_EXCEPTION",
        route: "/portal/auth/v1/me",
      }),
    ).not.toThrow();
  });
});

describe("Sentry PII scrubbing (BFF event shape)", () => {
  it("strips mobile numbers, OTP, PIN/TPIN, Aadhaar, tokens, cookies, bodies, headers, query strings, user IP, and sensitive breadcrumbs", () => {
    const mobile = "9876543210";
    const otp = "482910";
    const pin = "1357";
    const tpin = "246890";
    const aadhaar = "1234 5678 9012";
    const aadhaarCompact = "123456789012";
    const bearerToken = "app_secret_token_9876543210abcdef";
    const cookieVal = "__Host-sid=super_secret_session_value";
    const idemKey = "11111111-2222-4333-8444-555555555555";

    const dirtyEvent: ErrorEvent = {
      type: undefined,
      message: `Failed for +91 ${mobile} with Bearer ${bearerToken} and ${cookieVal}`,
      user: {
        id: "agent-1",
        ip_address: "203.0.113.42",
        email: "agent@example.com",
        username: mobile,
      },
      request: {
        url: `https://api.example.com/app/transactions/v1/transactions?mobile=${mobile}&otp=${otp}`,
        method: "POST",
        query_string: `mobile=${mobile}&otp=${otp}`,
        headers: {
          authorization: `Bearer ${bearerToken}`,
          cookie: cookieVal,
          "idempotency-key": idemKey,
          "x-forwarded-for": "203.0.113.42",
        },
        cookies: { "__Host-sid": "super_secret_session_value" },
        data: {
          mobile,
          otp,
          pin,
          tpin,
          aadhaar: aadhaarCompact,
        },
      },
      tags: {
        requestId: "req-12345678",
        code: "INTERNAL_ERROR",
        reason: "UNHANDLED_EXCEPTION",
        route: "/app/transactions/v1/transactions",
        service: "rd-bff",
        release: "rd-bff@0.1.0",
        mobile,
      },
      extra: {
        mobileNumber: mobile,
        otp,
        pin,
        tpin,
        aadhaar,
        token: bearerToken,
        cookie: cookieVal,
        nested: {
          agentMobile: mobile,
          newTpin: tpin,
          note: `Aadhaar ${aadhaar} otp=${otp} pin=${pin}`,
        },
      },
      exception: {
        values: [
          {
            type: "Error",
            value: `Core rejected ${mobile} aadhaar=${aadhaarCompact} token=${bearerToken}`,
          },
        ],
      },
      breadcrumbs: [
        {
          type: "http",
          category: "http",
          message: `POST /portal/auth/v1/login cookie=${cookieVal}`,
          data: {
            url: `https://core.internal/v1/tx?token=${bearerToken}`,
            method: "POST",
            headers: { authorization: `Bearer ${bearerToken}`, cookie: cookieVal },
            body: { mobile, pin, tpin, otp, aadhaar: aadhaarCompact },
            status_code: 500,
          },
        },
      ],
    };

    const scrubbed = scrubSentryEvent(dirtyEvent);
    const serialized = JSON.stringify(scrubbed);

    expect(scrubbed.user).toBeUndefined();
    expect(scrubbed.request?.data).toBeUndefined();
    expect(scrubbed.request?.cookies).toBeUndefined();
    expect(scrubbed.request?.query_string).toBeUndefined();
    expect(scrubbed.request?.headers).toBeUndefined();
    expect(scrubbed.request?.url).toBe("https://api.example.com/app/transactions/v1/transactions");

    expect(scrubbed.tags).toMatchObject({
      requestId: "req-12345678",
      code: "INTERNAL_ERROR",
      reason: "UNHANDLED_EXCEPTION",
      route: "/app/transactions/v1/transactions",
      service: "rd-bff",
      release: "rd-bff@0.1.0",
      mobile: "[REDACTED]",
    });

    expect(scrubbed.breadcrumbs?.[0]?.data).toEqual({
      url: "https://core.internal/v1/tx",
      method: "POST",
      status_code: 500,
    });

    for (const secret of [
      mobile,
      otp,
      pin,
      tpin,
      aadhaar,
      aadhaarCompact,
      bearerToken,
      "super_secret_session_value",
      idemKey,
      "203.0.113.42",
      "agent@example.com",
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("strips mobile, OTP, PIN/TPIN, Aadhaar, tokens, cookies, request bodies, headers, query strings and IP", () => {
    const mobile = "9876543210";
    const otp = "482910";
    const pin = "1357";
    const tpin = "246890";
    const aadhaar = "123456789012";
    const token = "app_secret_token_9876543210abcdef";
    const cookie = "__Host-sid=admin_secret_cookie";

    const dirty: ErrorEvent = {
      type: undefined,
      user: { id: "staff-1", ip_address: "203.0.113.99" },
      request: {
        url: `https://admin.example.com/admin/agents/v1?mobile=${mobile}`,
        query_string: `mobile=${mobile}`,
        headers: { authorization: `Bearer ${token}`, cookie },
        cookies: { "__Host-sid": "admin_secret_cookie" },
        data: { mobile, otp, pin, tpin, aadhaar },
      },
      tags: {
        requestId: "req-12345678",
        code: "INTERNAL_ERROR",
        reason: "UNHANDLED_EXCEPTION",
        route: "/admin/agents/v1",
      },
      extra: { mobile, otp, pin, tpin, aadhaar, token, cookie },
      breadcrumbs: [
        {
          type: "http",
          category: "http",
          data: { url: `https://core.internal/agents?mobile=${mobile}`, headers: { cookie } },
        },
      ],
    };

    const scrubbed = scrubSentryEvent(dirty);
    const serialized = JSON.stringify(scrubbed);

    expect(scrubbed.user).toBeUndefined();
    expect(scrubbed.request?.data).toBeUndefined();
    expect(scrubbed.request?.headers).toBeUndefined();
    expect(scrubbed.request?.cookies).toBeUndefined();
    expect(scrubbed.request?.query_string).toBeUndefined();
    expect(scrubbed.tags).toMatchObject({
      requestId: "req-12345678",
      code: "INTERNAL_ERROR",
      reason: "UNHANDLED_EXCEPTION",
      route: "/admin/agents/v1",
    });

    for (const secret of [
      mobile,
      otp,
      pin,
      tpin,
      aadhaar,
      token,
      "admin_secret_cookie",
      "203.0.113.99",
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });
});
