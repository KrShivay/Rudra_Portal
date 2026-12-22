import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "@rd/ui";
import { Component as RegistrationPage } from "../src/RegistrationPage";
import { isAllowedRegistrationTarget } from "../src/redirect";
import { apiUrl, open } from "./harness";

const rdServiceMock = vi.hoisted(() => ({
  discoverBiometricDevice: vi.fn(),
  captureBiometric: vi.fn(),
}));

vi.mock("@rd/platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@rd/platform")>();
  return {
    ...actual,
    useBiometricCapture: () => {
      const [state, setState] = React.useState<{
        status: "idle" | "detecting" | "ready" | "capturing" | "captured" | "error";
        device?: { id: string; name: string; port: number };
        pidData?: string;
        qScore?: number | null;
        error?: { ok: false; code: string };
      }>({ status: "idle" });

      return {
        ...state,
        reset: React.useCallback(() => setState({ status: "idle" }), []),
        detect: React.useCallback(async () => {
          const res = await rdServiceMock.discoverBiometricDevice();
          if (res.ok) {
            setState({ status: "ready", device: res.device });
          } else {
            setState({ status: "error", error: res });
          }
          return res;
        }, []),
        capture: React.useCallback(async () => {
          const res = await rdServiceMock.captureBiometric();
          if (res.ok) {
            setState({
              status: "captured",
              device: res.device,
              pidData: res.pidData,
              qScore: res.qScore,
            });
          } else {
            setState({ status: "error", device: state.device, error: res });
          }
          return res;
        }, [state.device]),
      };
    },
  };
});

afterEach(() => {
  setLanguage("en");
  vi.clearAllMocks();
});

describe("Registration list", () => {
  it("renders server options with status pills, reasons, and Retry only when retryAllowed is true", async () => {
    await open(RegistrationPage, {
      url: "/registration",
      handlers: [
        http.get(`${apiUrl}/v1/registration`, () =>
          HttpResponse.json({
            items: [
              {
                option: "example_bank",
                titleCode: "REGISTRATION_EXAMPLE_BANK",
                status: "rejected",
                reasonCode: "REGISTRATION_REJECTED",
                retryAllowed: true,
              },
              {
                option: "terminal_bank",
                titleCode: "REGISTRATION_TERMINAL_BANK",
                title: { en: "Terminal bank", hi: "टर्मिनल बैंक" },
                status: "rejected",
                reasonCode: "REGISTRATION_REJECTED",
                retryAllowed: false,
              },
              {
                option: "business_details",
                titleCode: "REGISTRATION_BUSINESS_DETAILS",
                status: "not_started",
                retryAllowed: false,
              },
            ],
          }),
        ),
      ],
    });

    expect(await screen.findByTestId("registration-list")).toBeVisible();
    expect(screen.getByTestId("registration-option-example_bank")).toHaveTextContent(
      "Example bank",
    );
    expect(screen.getByTestId("registration-example_bank-retry")).toBeVisible();
    expect(screen.queryByTestId("registration-terminal_bank-retry")).toBeNull();
    expect(screen.getByTestId("registration-business_details-continue")).toBeVisible();
  });
});

describe("Form step validation and server fieldErrors", () => {
  const formStep = {
    stepId: "step-0",
    kind: "form" as const,
    fieldSchemaVersion: 1 as const,
    fields: [
      {
        key: "shopName",
        type: "text" as const,
        label: { key: "field.shopName", en: "Shop name" },
        required: true,
      },
      {
        key: "aadhaar",
        type: "aadhaar" as const,
        label: { key: "field.aadhaar", en: "Aadhaar number" },
        required: true,
      },
    ],
    hi: {
      "field.shopName": "दुकान का नाम",
      "field.aadhaar": "आधार नंबर",
    },
  };

  it("validates all fields at once, focuses the first invalid field, and maps server fieldErrors", async () => {
    await open(RegistrationPage, {
      url: "/registration/example_bank",
      handlers: [
        http.get(`${apiUrl}/v1/registration/example_bank`, () => HttpResponse.json(formStep)),
        http.post(`${apiUrl}/v1/registration/example_bank`, () =>
          HttpResponse.json(
            {
              code: "REGISTRATION_FORM_INVALID",
              fieldErrors: { shopName: "REGISTRATION_FIELD_VALUE_INVALID" },
            },
            { status: 400 },
          ),
        ),
      ],
    });

    await screen.findByTestId("registration-example_bank-form");
    fireEvent.click(screen.getByTestId("registration-example_bank-submit"));

    expect(await screen.findByTestId("registration-example_bank-shopName-error")).toHaveTextContent(
      "This field is required.",
    );
    expect(screen.getByTestId("registration-example_bank-aadhaar-error")).toBeVisible();
    expect(document.activeElement).toBe(screen.getByTestId("registration-example_bank-shopName"));

    fireEvent.change(screen.getByTestId("registration-example_bank-shopName"), {
      target: { value: "Sample shop" },
    });
    const aadhaarInput = screen.getByTestId("registration-example_bank-aadhaar");
    fireEvent.change(aadhaarInput, { target: { value: "234567890124" } });

    fireEvent.click(screen.getByTestId("registration-example_bank-submit"));
    expect(await screen.findByTestId("registration-example_bank-shopName-error")).toHaveTextContent(
      "Enter a valid value.",
    );
  });
});

describe("Stale 409 refetch and Idempotency-Key reuse", () => {
  it("refetches the current step on 409 REGISTRATION_STEP_STALE", async () => {
    let getCount = 0;
    await open(RegistrationPage, {
      url: "/registration/business_details",
      handlers: [
        http.get(`${apiUrl}/v1/registration/business_details`, () => {
          getCount += 1;
          if (getCount === 1) {
            return HttpResponse.json({
              stepId: "step-0",
              kind: "info",
              messageCode: "REGISTRATION_REQUIRED",
              action: "continue",
            });
          }
          return HttpResponse.json({
            stepId: "step-1",
            kind: "done",
            status: "pending_review",
          });
        }),
        http.post(`${apiUrl}/v1/registration/business_details`, () =>
          HttpResponse.json({ code: "REGISTRATION_STEP_STALE" }, { status: 409 }),
        ),
      ],
    });

    fireEvent.click(await screen.findByTestId("registration-business_details-continue"));
    expect(await screen.findByText("Pending review")).toBeVisible();
    expect(getCount).toBe(2);
  });

  it("reuses the same Idempotency-Key across an uncertain 500 retry", async () => {
    const seenKeys: string[] = [];
    await open(RegistrationPage, {
      url: "/registration/business_details",
      handlers: [
        http.get(`${apiUrl}/v1/registration/business_details`, () =>
          HttpResponse.json({
            stepId: "step-0",
            kind: "info",
            messageCode: "REGISTRATION_REQUIRED",
            action: "continue",
          }),
        ),
        http.post(`${apiUrl}/v1/registration/business_details`, ({ request }) => {
          seenKeys.push(request.headers.get("idempotency-key") ?? "");
          if (seenKeys.length === 1) {
            return HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 });
          }
          return HttpResponse.json({
            stepId: "step-1",
            kind: "done",
            status: "active",
          });
        }),
      ],
    });

    fireEvent.click(await screen.findByTestId("registration-business_details-continue"));
    expect(await screen.findByTestId("registration-business_details-error")).toBeVisible();

    fireEvent.click(screen.getByTestId("registration-business_details-continue"));
    expect(await screen.findByText("Active")).toBeVisible();
    expect(seenKeys).toHaveLength(2);
    expect(seenKeys[0]).toBeTruthy();
    expect(seenKeys[0]).toBe(seenKeys[1]);
  });
});

describe("OTP resend and Biometric retry", () => {
  it("handles OTP resend when cooldown has elapsed", async () => {
    const now = Date.now();
    let resent = false;
    await open(RegistrationPage, {
      url: "/registration/example_bank",
      handlers: [
        http.get(`${apiUrl}/v1/registration/example_bank`, () =>
          HttpResponse.json({
            stepId: "step-1",
            kind: "otp",
            challengeId: "11111111-1111-4111-8111-111111111111",
            resendAfter: new Date(now - 1000).toISOString(),
            expiresAt: new Date(now + 300_000).toISOString(),
          }),
        ),
        http.post(`${apiUrl}/v1/registration/example_bank`, async ({ request }) => {
          const body = (await request.json()) as { payload: { action: string } };
          if (body.payload.action === "resend") {
            resent = true;
            return HttpResponse.json({
              stepId: "step-2",
              kind: "otp",
              challengeId: "22222222-2222-4222-8222-222222222222",
              resendAfter: new Date(Date.now() + 15_000).toISOString(),
              expiresAt: new Date(Date.now() + 300_000).toISOString(),
            });
          }
          return HttpResponse.json({ stepId: "step-3", kind: "done", status: "active" });
        }),
      ],
    });

    const resendBtn = await screen.findByTestId("registration-example_bank-resend");
    expect(resendBtn).toBeEnabled();
    fireEvent.click(resendBtn);
    await waitFor(() => expect(resent).toBe(true));
    expect(screen.getByTestId("registration-example_bank-resend")).toBeDisabled();
  });

  it("submits rd_missing on RD discovery error and retries back to biometric", async () => {
    rdServiceMock.discoverBiometricDevice.mockResolvedValue({
      ok: false,
      code: "DEVICE_NOT_FOUND",
    });

    const payloads: unknown[] = [];
    await open(RegistrationPage, {
      url: "/registration/example_bank",
      handlers: [
        http.get(`${apiUrl}/v1/registration/example_bank`, () =>
          HttpResponse.json({
            stepId: "step-2",
            kind: "biometric",
            capture: {
              provider: "rd",
              modality: "finger",
              pidOptions: "<PidOptions/>",
            },
          }),
        ),
        http.post(`${apiUrl}/v1/registration/example_bank`, async ({ request }) => {
          const body = (await request.json()) as { payload: { outcome?: string; action?: string } };
          payloads.push(body.payload);
          if (body.payload.outcome === "rd_missing") {
            return HttpResponse.json({
              stepId: "step-3",
              kind: "info",
              messageCode: "REGISTRATION_RD_MISSING",
              action: "retry",
            });
          }
          return HttpResponse.json({
            stepId: "step-4",
            kind: "biometric",
            capture: {
              provider: "rd",
              modality: "finger",
              pidOptions: "<PidOptions/>",
            },
          });
        }),
      ],
    });

    fireEvent.click(await screen.findByTestId("registration-example_bank-detect"));
    const retryBtn = await screen.findByTestId("registration-example_bank-retry");
    expect(retryBtn).toBeVisible();
    fireEvent.click(retryBtn);
    expect(await screen.findByTestId("registration-example_bank-detect")).toBeVisible();
    expect(payloads).toEqual([{ outcome: "rd_missing" }, { action: "retry" }]);
  });
});

describe("isAllowedRegistrationTarget", () => {
  it("accepts exact web registration routes and rejects anything else", () => {
    expect(isAllowedRegistrationTarget("/registration")).toBe(true);
    expect(isAllowedRegistrationTarget("/registration/example_bank")).toBe(true);
    expect(isAllowedRegistrationTarget("/registration/shop-1_a")).toBe(true);

    expect(isAllowedRegistrationTarget("")).toBe(false);
    expect(isAllowedRegistrationTarget("/dashboard")).toBe(false);
    expect(isAllowedRegistrationTarget("/registration/")).toBe(false);
    expect(isAllowedRegistrationTarget("/registration/Example_Bank")).toBe(false);
    expect(isAllowedRegistrationTarget("/registration/example_bank?foo=1")).toBe(false);
    expect(isAllowedRegistrationTarget("/registration/example_bank#hash")).toBe(false);
    expect(isAllowedRegistrationTarget("/registration/example%2fbank")).toBe(false);
    expect(isAllowedRegistrationTarget("https://evil.example/registration")).toBe(false);
    expect(isAllowedRegistrationTarget("rd://registration/example_bank")).toBe(false);
  });
});
