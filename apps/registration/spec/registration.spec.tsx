import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLanguage, ThemeProvider } from "@rd/ui";
import { Component as RegistrationPage } from "../src/RegistrationPage";
import { useStore } from "react-redux";
import { isAllowedRegistrationTarget } from "../src/redirect";
import { parseServerPidOptions } from "../src/pid-options";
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
        capture: React.useCallback(
          async (options?: unknown) => {
            const res = await rdServiceMock.captureBiometric(options);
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
          },
          [state.device],
        ),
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
        http.get(`${apiUrl}/portal/registration/v1`, () =>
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
        http.get(`${apiUrl}/portal/registration/v1/example_bank`, () =>
          HttpResponse.json(formStep),
        ),
        http.post(`${apiUrl}/portal/registration/v1/example_bank`, () =>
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
        http.get(`${apiUrl}/portal/registration/v1/business_details`, () => {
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
        http.post(`${apiUrl}/portal/registration/v1/business_details`, () =>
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
        http.get(`${apiUrl}/portal/registration/v1/business_details`, () =>
          HttpResponse.json({
            stepId: "step-0",
            kind: "info",
            messageCode: "REGISTRATION_REQUIRED",
            action: "continue",
          }),
        ),
        http.post(`${apiUrl}/portal/registration/v1/business_details`, ({ request }) => {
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
        http.get(`${apiUrl}/portal/registration/v1/example_bank`, () =>
          HttpResponse.json({
            stepId: "step-1",
            kind: "otp",
            challengeId: "11111111-1111-4111-8111-111111111111",
            resendAfter: new Date(now - 1000).toISOString(),
            expiresAt: new Date(now + 300_000).toISOString(),
          }),
        ),
        http.post(`${apiUrl}/portal/registration/v1/example_bank`, async ({ request }) => {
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
        http.get(`${apiUrl}/portal/registration/v1/example_bank`, () =>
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
        http.post(`${apiUrl}/portal/registration/v1/example_bank`, async ({ request }) => {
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

const otpStep = (n: number) => ({
  stepId: `step-${n}`,
  kind: "otp",
  challengeId: "11111111-1111-4111-8111-111111111111",
  resendAfter: new Date(Date.now() - 1000).toISOString(),
  expiresAt: new Date(Date.now() + 300_000).toISOString(),
});

describe("Idempotency-Key per action", () => {
  it("uses a new key when the action changes on the same step after an uncertain failure", async () => {
    const seen: { action: string; key: string }[] = [];
    await open(RegistrationPage, {
      url: "/registration/example_bank",
      handlers: [
        http.get(`${apiUrl}/portal/registration/v1/example_bank`, () =>
          HttpResponse.json(otpStep(1)),
        ),
        http.post(`${apiUrl}/portal/registration/v1/example_bank`, async ({ request }) => {
          const body = (await request.json()) as { payload: { action: string } };
          seen.push({
            action: body.payload.action,
            key: request.headers.get("idempotency-key") ?? "",
          });
          return seen.length === 1
            ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })
            : HttpResponse.json(otpStep(1));
        }),
      ],
    });
    fireEvent.change(await screen.findByTestId("registration-example_bank-otp"), {
      target: { value: "123456" },
    });
    fireEvent.click(await screen.findByTestId("registration-example_bank-submit"));
    await waitFor(() => expect(seen).toHaveLength(1));
    fireEvent.click(await screen.findByTestId("registration-example_bank-resend"));
    await waitFor(() => expect(seen).toHaveLength(2));
    expect(seen.map((entry) => entry.action)).toEqual(["verify", "resend"]);
    expect(seen[0]?.key).toBeTruthy();
    expect(seen[1]?.key).not.toBe(seen[0]?.key);
  });
});

describe("Sensitive values stay out of Redux", () => {
  it("never puts the submitted OTP in dispatched actions or store state", async () => {
    const dispatched: string[] = [];
    let store: ReturnType<typeof useStore> | undefined;
    function Probe() {
      store = useStore();
      return <RegistrationPage />;
    }
    await open(Probe, {
      url: "/registration/example_bank",
      handlers: [
        http.get(`${apiUrl}/portal/registration/v1/example_bank`, () =>
          HttpResponse.json(otpStep(1)),
        ),
        http.post(`${apiUrl}/portal/registration/v1/example_bank`, () =>
          HttpResponse.json({ stepId: "step-2", kind: "done", status: "active" }),
        ),
      ],
    });
    const original = store!.dispatch;
    store!.dispatch = ((action: unknown) => {
      if (action && typeof action === "object") dispatched.push(JSON.stringify(action));
      return original(action as never);
    }) as typeof original;
    fireEvent.change(await screen.findByTestId("registration-example_bank-otp"), {
      target: { value: "987654" },
    });
    fireEvent.click(await screen.findByTestId("registration-example_bank-submit"));
    expect(await screen.findByText("Active")).toBeVisible();
    store!.dispatch = original;
    expect(dispatched.join("\n")).not.toContain("987654");
    expect(JSON.stringify(store!.getState())).not.toContain("987654");
  });
});

describe("Server instructions", () => {
  it("follows an allowed redirect on the list and ignores others", async () => {
    const { router } = await open(RegistrationPage, {
      url: "/registration",
      handlers: [
        http.get(`${apiUrl}/portal/registration/v1`, () =>
          HttpResponse.json({
            items: [],
            redirect: { target: "/registration/example_bank", reason: "continue" },
          }),
        ),
        http.get(`${apiUrl}/portal/registration/v1/example_bank`, () =>
          HttpResponse.json(otpStep(1)),
        ),
      ],
    });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registration/example_bank"));
  });

  it("does not follow a list redirect outside the allowlist", async () => {
    const { router } = await open(RegistrationPage, {
      url: "/registration",
      handlers: [
        http.get(`${apiUrl}/portal/registration/v1`, () =>
          HttpResponse.json({ items: [], redirect: { target: "/dmt", reason: "x" } }),
        ),
      ],
    });
    expect(await screen.findByTestId("registration-list")).toBeVisible();
    expect(router.state.location.pathname).toBe("/registration");
  });

  it("captures with the validated pidOptions from Core", async () => {
    rdServiceMock.discoverBiometricDevice.mockResolvedValue({
      ok: true,
      device: { id: "d", name: "Dev", port: 1 },
    });
    rdServiceMock.captureBiometric.mockResolvedValue({
      ok: true,
      device: { id: "d", name: "Dev", port: 1 },
      pidData: "<PidData/>",
      qScore: 70,
    });
    await open(RegistrationPage, {
      url: "/registration/example_bank",
      handlers: [
        http.get(`${apiUrl}/portal/registration/v1/example_bank`, () =>
          HttpResponse.json({
            stepId: "step-2",
            kind: "biometric",
            capture: {
              provider: "rd",
              modality: "finger",
              pidOptions:
                '<PidOptions ver="1.0"><Opts fType="0" fCount="2" env="PP" wadh="abc=" timeout="20000"/></PidOptions>',
            },
          }),
        ),
        http.post(`${apiUrl}/portal/registration/v1/example_bank`, () =>
          HttpResponse.json({ stepId: "step-3", kind: "done", status: "active" }),
        ),
      ],
    });
    fireEvent.click(await screen.findByTestId("registration-example_bank-detect"));
    fireEvent.click(await screen.findByTestId("registration-example_bank-capture"));
    await waitFor(() =>
      expect(rdServiceMock.captureBiometric).toHaveBeenCalledWith({
        fType: 0,
        fCount: 2,
        env: "PP",
        wadh: "abc=",
        timeoutMs: 20_000,
      }),
    );
  });

  it("falls back to defaults when pidOptions are missing or out of range", () => {
    const defaults = { fType: 2, fCount: 1, env: "P", timeoutMs: 15_000 };
    expect(parseServerPidOptions('<PidOptions ver="1.0"/>', "finger")).toEqual(defaults);
    expect(parseServerPidOptions(undefined, "finger")).toEqual(defaults);
    expect(parseServerPidOptions('<Opts fType="9" env="P"/>', "finger")).toEqual(defaults);
    expect(parseServerPidOptions('<Opts fCount="50"/>', "finger")).toEqual(defaults);
    expect(parseServerPidOptions('<Opts env="X"/>', "finger")).toEqual(defaults);
    expect(parseServerPidOptions('<Opts timeout="10"/>', "finger")).toEqual(defaults);
    expect(parseServerPidOptions('<Opts wadh="<bad>"/>', "finger")).toEqual(defaults);
    expect(parseServerPidOptions('<Opts fType="2"/>', "face")).toEqual({
      ...defaults,
      fType: 4,
    });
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

describe("OtpStepView UX-4.45", () => {
  it("shows expiry once, makes expired OTP read-only, and highlights Resend", async () => {
    const { OtpStepView } = await import("../src/RegistrationSteps");
    const onSubmit = vi.fn();
    render(
      <ThemeProvider>
        <OtpStepView
          option="example_bank"
          step={{
            stepId: "otp-1",
            kind: "otp",
            challengeId: "ch-1",
            expiresAt: new Date(Date.now() - 1000).toISOString(),
            resendAfter: new Date(Date.now() - 1000).toISOString(),
          }}
          busy={false}
          onSubmit={onSubmit}
        />
      </ThemeProvider>,
    );

    const expiredMessages = screen.getAllByText(/expired/i);
    expect(expiredMessages).toHaveLength(1);
    const input = screen.getByTestId("registration-example_bank-otp") as HTMLInputElement;
    expect(input).toHaveAttribute("readonly");
    expect(screen.getByTestId("registration-example_bank-submit")).toBeDisabled();
    const resend = screen.getByTestId("registration-example_bank-resend");
    expect(resend).toBeEnabled();
    expect(resend.className).toContain("MuiButton-contained");
  });
});
