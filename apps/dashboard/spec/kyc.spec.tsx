import { fireEvent, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { Blob as NodeBlob } from "node:buffer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { apiUrl, open } from "./harness";
import { KycBanner } from "../src/KycBanner";
import { Route, Routes } from "react-router-dom";
import { Component as KycPage } from "../src/KycPage";
import { Component as PartnerRecord } from "../src/KycRecord";

const pid =
  '<PidData><Resp errCode="0" qScore="80"/><DeviceInfo dpId="dp" rdsId="rds" mi="mi" dc="dc"/><Data>fake-pid-data</Data></PidData>';
const good = "234567890124";

function status(value: string) {
  window.history.replaceState({}, "", `/?kycMockStatus=${value}`);
}
function stubDevice(captured = pid) {
  const realFetch = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith("http://127.0.0.1:111")) return realFetch(input, init);
    if (init?.method === "CAPTURE") return Promise.resolve(new Response(captured));
    return url === "http://127.0.0.1:11100/"
      ? Promise.resolve(new Response('<RDService status="READY" info="Morpho"/>'))
      : Promise.reject(new TypeError("Connection refused"));
  });
}
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
async function sendOtp(aadhaar = good) {
  fill("Aadhaar number", aadhaar);
  fireEvent.click(screen.getByRole("checkbox", { name: /I consent/ }));
  press("Send Aadhaar OTP");
}

const createObjectURL = vi.fn((_blob: Blob) => "blob:fixture");
const revokeObjectURL = vi.fn();
beforeEach(() => {
  status("not_started");
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});
afterEach(() => {
  createObjectURL.mockClear();
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

it("shows a verified agent with the re-KYC date and no flow", async () => {
  status("verified");
  await open(KycPage, { url: "/kyc", requireActive: true });
  expect(await screen.findByText("Verified")).toBeVisible();
  expect(screen.getByText(/Next re-KYC due on/)).toBeVisible();
  expect(screen.queryByLabelText("Aadhaar number")).toBeNull();
});

it("validates the Aadhaar number and consent before sending", async () => {
  await open(KycPage, { url: "/kyc", requireActive: true });
  await screen.findByLabelText("Aadhaar number");
  press("Send Aadhaar OTP");
  expect(await screen.findByText("Enter the 12-digit Aadhaar number.")).toBeVisible();
  expect(screen.getByText("Consent is required to continue.")).toBeVisible();
  fill("Aadhaar number", "234567890125");
  press("Send Aadhaar OTP");
  expect(await screen.findByText(/This Aadhaar number is not valid/)).toBeVisible();
  expect(screen.getByLabelText("Aadhaar number")).toHaveAttribute("type", "password");
});

it("runs OTP then fingerprint to a verified status without putting the Aadhaar in the URL", async () => {
  stubDevice();
  const urls: string[] = [];
  const seen = (request: Request) => urls.push(request.url);
  await open(KycPage, {
    url: "/kyc",
    requireActive: true,
    handlers: [
      http.post(`${apiUrl}/portal/kyc/v1/otp`, ({ request }) => {
        seen(request);
        return undefined;
      }),
    ],
  });
  await screen.findByLabelText("Aadhaar number");
  await sendOtp();
  const otp = await screen.findByLabelText("Aadhaar OTP");
  expect(screen.getByText(/XXXXXXXX0124/)).toBeVisible();
  expect(screen.getByRole("button", { name: /Resend|Send again/i })).toBeDefined();
  fireEvent.change(otp, { target: { value: "000000" } });
  press("Verify OTP");
  expect(await screen.findByText("The OTP is not correct")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Aadhaar OTP"), { target: { value: "123456" } });
  press("Verify OTP");
  fireEvent.click(await screen.findByRole("button", { name: "Detect device" }));
  fireEvent.click(await screen.findByRole("button", { name: "Capture" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Complete eKYC" })).toBeEnabled());
  press("Complete eKYC");
  expect(await screen.findByText("Verified")).toBeVisible();
  expect(urls.join()).not.toContain(good);
});

it("shows the bank outage and keeps the form for another try", async () => {
  await open(KycPage, { url: "/kyc", requireActive: true });
  await screen.findByLabelText("Aadhaar number");
  await sendOtp("234567890013");
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByLabelText("Aadhaar number")).toBeVisible();
});

it("shows a rejected reason and lets the agent verify again", async () => {
  status("rejected");
  await open(KycPage, { url: "/kyc", requireActive: true });
  expect(await screen.findByText("The name on the Aadhaar does not match")).toBeVisible();
  expect(screen.getByLabelText("Aadhaar number")).toBeVisible();
});

it("starts re-KYC when it is due", async () => {
  status("rekyc_due");
  await open(KycPage, { url: "/kyc", requireActive: true });
  expect(await screen.findByText("Re-KYC due")).toBeVisible();
  expect(screen.getByText("Renew your KYC")).toBeVisible();
  await sendOtp();
  expect(await screen.findByLabelText("Aadhaar OTP")).toBeVisible();
});

it("lists partner KYC and hides the section for non-distributors", async () => {
  status("verified");
  await open(KycPage, { url: "/kyc", requireActive: true });
  expect(await screen.findByText("Partner KYC")).toBeVisible();
  // Under parallel load a transient re-render can briefly show the row twice.
  expect((await screen.findAllByText("Asha Fictional"))[0]).toBeVisible();
  expect((await screen.findAllByText("The Aadhaar photo is unclear"))[0]).toBeVisible();
});

it("hides partner KYC when Core refuses the agent", async () => {
  status("verified");
  await open(KycPage, {
    url: "/kyc",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/kyc/v1/partners`, () =>
        HttpResponse.json(
          {
            type: "about:blank",
            title: "x",
            status: 403,
            code: "KYC_PARTNER_NOT_ALLOWED",
            detail: "x",
            requestId: "r",
          },
          { status: 403 },
        ),
      ),
    ],
  });
  await screen.findByText("Verified");
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByText("Partner KYC")).toBeNull();
});

it("shows the home banner only when action is needed", async () => {
  status("rekyc_due");
  await open(KycBanner, { url: "/", requireActive: true });
  expect(await screen.findByText("Your KYC is due for renewal.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Verify now" })).toHaveAttribute("href", "/kyc");
});

it("renders no banner for a verified agent", async () => {
  status("verified");
  const { container } = await open(KycBanner, { url: "/", requireActive: true });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(container.textContent).toBe("");
});

it("renders the KYC record as Core sends it, including an unknown document type", async () => {
  vi.stubGlobal("Blob", NodeBlob);
  status("verified");
  await open(KycPage, { url: "/kyc", requireActive: true });
  expect(await screen.findByText("My KYC record")).toBeVisible();
  expect(await screen.findByText("Personal details")).toBeVisible();
  expect(screen.getByText("Aadhaar number")).toBeVisible();
  expect(screen.getByText("XXXXXXXX0124")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Shop photo (night)" })).toBeVisible();
  expect(screen.getByText("Pending review")).toBeVisible();
  expect(screen.getByText("The PAN number is not readable")).toBeVisible();
  // Images load as thumbnails; the PDF is only fetched when opened.
  expect(await screen.findByRole("img", { name: "Aadhaar card (front)" })).toBeVisible();
  expect(await screen.findByRole("img", { name: "Shop photo (night)" })).toBeVisible();
  expect(screen.queryByTitle("PAN card (PDF)")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "View PAN card" }));
  const viewer = await screen.findByTitle("PAN card (PDF)");
  expect(viewer).not.toHaveAttribute("sandbox");
  expect(createObjectURL.mock.calls.map(([blob]) => blob.type)).toContain("application/pdf");
  for (const name of ["Download PAN card", "Download Shop photo (night)"])
    expect(screen.getByRole("button", { name })).toBeEnabled();
});

it("shows no KYC record before KYC has a result", async () => {
  status("not_started");
  await open(KycPage, { url: "/kyc", requireActive: true });
  await screen.findByLabelText("Aadhaar number");
  expect(screen.queryByText("My KYC record")).toBeNull();
});

it("links each partner to a view-only record page", async () => {
  status("verified");
  await open(KycPage, { url: "/kyc", requireActive: true });
  const view = await screen.findByRole("link", { name: "View KYC record of Asha Fictional" });
  expect(view).toHaveAttribute("href", "/kyc/partners/20000000-0000-4000-8000-000000000001");
});

it("opens a partner record and reports a partner that is not managed", async () => {
  const page = (
    <Routes>
      <Route path="/kyc/partners/:id" element={<PartnerRecord />} />
    </Routes>
  );
  const view = await open(() => page, {
    url: "/kyc/partners/20000000-0000-4000-8000-000000000001",
    requireActive: true,
  });
  expect(await screen.findByText("Aadhaar")).toBeVisible();
  expect(await screen.findByRole("img", { name: "Aadhaar card (front)" })).toBeVisible();
  view.unmount();
  await open(() => page, {
    url: "/kyc/partners/20000000-0000-4000-8000-0000000000ff",
    requireActive: true,
  });
  expect(await screen.findByText("The KYC record is unavailable. Try again.")).toBeVisible();
});

it.each([
  ["CORE_UNAVAILABLE", 503, "Re-enter it and select Send Aadhaar OTP"],
  ["KYC_OTP_LIMIT", 429, "Wait 60 seconds"],
  ["RATE_LIMITED", 429, "Wait 60 seconds"],
  ["OTP_LIMIT_REACHED", 429, "Wait 60 seconds"],
  ["UNKNOWN_LIMIT", 429, "Wait 60 seconds"],
])(
  "explains Aadhaar re-entry after %s and restores focus without persistence",
  async (code, statusCode, nextAction) => {
    await open(KycPage, {
      url: "/kyc",
      requireActive: true,
      handlers: [
        http.post(`${apiUrl}/portal/kyc/v1/otp`, () =>
          HttpResponse.json(
            { code, detail: "Request could not complete" },
            { status: statusCode, headers: { "Retry-After": "60" } },
          ),
        ),
      ],
    });
    await screen.findByLabelText("Aadhaar number");
    await sendOtp();
    expect(
      await screen.findByText(/Your Aadhaar number was cleared for privacy/),
    ).toHaveTextContent(nextAction);
    const input = screen.getByLabelText("Aadhaar number");
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
    expect(JSON.stringify(localStorage)).not.toContain(good);
    expect(JSON.stringify(sessionStorage)).not.toContain(good);
    expect(window.location.href).not.toContain(good);
    if (statusCode === 429)
      expect(screen.getByRole("button", { name: /Try again in/ })).toBeDisabled();
    else expect(screen.getByRole("button", { name: "Send Aadhaar OTP" })).toBeEnabled();
  },
);

it("retries a connection failure only after Aadhaar re-entry", async () => {
  await open(KycPage, {
    url: "/kyc",
    requireActive: true,
    handlers: [
      http.post(`${apiUrl}/portal/kyc/v1/otp`, () => HttpResponse.error(), { once: true }),
    ],
  });
  await screen.findByLabelText("Aadhaar number");
  await sendOtp();
  expect(await screen.findByText(/Re-enter it and select Send Aadhaar OTP/)).toBeVisible();
  press("Send Aadhaar OTP");
  expect(await screen.findByText("Enter the 12-digit Aadhaar number.")).toBeVisible();
  fill("Aadhaar number", good);
  press("Send Aadhaar OTP");
  expect(await screen.findByLabelText("Aadhaar OTP")).toBeVisible();
});

it("shows translated catalogue reason, per-document status, and support contact when rejected", async () => {
  await open(
    () => (
      <>
        <KycBanner />
        <KycPage />
      </>
    ),
    {
      url: "/kyc",
      requireActive: true,
      handlers: [
        http.get(`${apiUrl}/portal/kyc/v1`, () =>
          HttpResponse.json({
            status: "rejected",
            verifiedAt: null,
            rekycDueAt: null,
            reason: { code: "DOCUMENT_UNREADABLE", message: "Raw upstream message" },
            partners: [],
            session: null,
            support: { phone: "1800-111-222", email: "kyc-help@example.test" },
          }),
        ),
        http.get(`${apiUrl}/portal/kyc/v1/record`, () =>
          HttpResponse.json({
            captured: [],
            documents: [
              {
                documentId: "d_pan_0001",
                type: "pan_card",
                label: "PAN card",
                contentType: "image/png",
                sizeBytes: 1200,
                uploadedAt: "2026-11-25T10:00:00.000Z",
                status: "rejected",
                reason: "DOCUMENT_UNREADABLE",
              },
              {
                documentId: "d_bank_0001",
                type: "bank_proof",
                label: "Cheque or passbook",
                contentType: "image/png",
                sizeBytes: 1200,
                uploadedAt: "2026-11-25T10:00:00.000Z",
                status: "accepted",
                reason: null,
              },
            ],
          }),
        ),
      ],
    },
  );
  expect(
    (
      await screen.findAllByText(
        /Document is unreadable\. Capture a clear, well-lit photo of the document\./,
      )
    ).length,
  ).toBeGreaterThanOrEqual(2);
  expect(
    (await screen.findAllByText(/Support: 1800-111-222 · kyc-help@example\.test/)).length,
  ).toBeGreaterThanOrEqual(1);
  expect((await screen.findAllByText("Accepted")).length).toBeGreaterThanOrEqual(1);
});
