import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";

import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { subscribeApiErrors, type TransactionView } from "@rd/api-client";
import { istToday } from "@rd/history";
import { createHandlers } from "@rd/api-client/mocks";
import {
  ApiStoreProvider,
  ConfigProvider,
  SessionProvider,
  useTransactionEvents,
} from "@rd/platform";
import { amountInWords, setLanguage, ThemeProvider, ToastProvider } from "@rd/ui";
import { amountError } from "../src/Transfer";
import { isValidAadhaar } from "@rd/ui";
import { routes } from "../src/routes";

vi.mock("use-sync-external-store/shim/with-selector", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useSyncExternalStoreWithSelector: (
      subscribe: Parameters<typeof useSyncExternalStore>[0],
      getSnapshot: () => unknown,
      getServerSnapshot: () => unknown,
      selector: (value: unknown) => unknown,
    ) => selector(useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)),
  };
});

const apiUrl = "http://localhost:3001";
const config = { apiUrl, remotes: {}, flags: {} };
const server = setupServer();
const known = "9876543210";
const unknown = "9123456780";
const aadhaar = "234567890124";
const grouped = "2345 6789 0124";
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function TransactionEvents() {
  useTransactionEvents();
  return null;
}

async function open(overrides: Parameters<typeof server.use> = [], path = "/dmt") {
  server.use(...overrides, ...createHandlers(apiUrl));
  await fetch(apiUrl + "/portal/auth/v1/login", { method: "POST" });
  const router = createMemoryRouter(routes.routes, {
    initialEntries: [path],
    future: { v7_relativeSplatPath: true },
  });
  render(
    <ThemeProvider>
      <ToastProvider>
        <ConfigProvider config={config}>
          <ApiStoreProvider>
            <SessionProvider>
              <TransactionEvents />
              <main>
                <RouterProvider router={router} future={{ v7_startTransition: true }} />
              </main>
            </SessionProvider>
          </ApiStoreProvider>
        </ConfigProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
  return router;
}

const main = () => within(screen.getByRole("main"));
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const field = (name: string | RegExp) =>
  screen.getByLabelText(name, { exact: false, selector: "input:not([type=radio])" });
const fill = (name: string | RegExp, value: string) =>
  fireEvent.change(field(name), { target: { value } });

async function lookup(mobile: string) {
  fireEvent.change(await screen.findByLabelText("Customer mobile number", { exact: false }), {
    target: { value: mobile },
  });
  fireEvent.click(screen.getByRole("button", { name: "Look up" }));
}

async function openKyc(tab?: "Fingerprint") {
  await open();
  await lookup(known);
  fireEvent.click(await screen.findByRole("button", { name: "Complete Aadhaar KYC" }));
  await screen.findByRole("heading", { name: "Complete Aadhaar KYC" });
  if (tab) fireEvent.click(screen.getByRole("tab", { name: tab }));
}

it("shows the wallet context and the sender limits once a sender is loaded", async () => {
  await open();
  expect(screen.queryByRole("heading", { name: "Wallet balance" })).toBeNull();
  expect(screen.queryByRole("meter")).toBeNull();
  await lookup(known);
  expect(await screen.findByRole("meter", { name: "Sender monthly limit" })).toBeVisible();
  expect(screen.getByText("Left after")).toBeVisible();
  expect(screen.getByRole("tab", { name: "Transfer history" })).toBeVisible();
});

it("shows the masked sender and the saved beneficiaries", async () => {
  await open();
  await lookup(known);
  const card = await screen.findByRole("region", { name: "Sender details" });
  expect(within(card).getByText("Meera Fictional")).toBeVisible();
  expect(within(card).getByText("••••3210")).toBeVisible();
  expect(within(card).getByText("Active")).toBeVisible();
  expect(within(card).getByText("KYC pending")).toBeVisible();
  expect(screen.queryByRole("list", { name: "Saved beneficiaries" })).toBeNull();
  fireEvent.click(button("Next"));
  const list = await screen.findByRole("list", { name: "Saved beneficiaries" });
  expect(await within(list).findByText("Ravi Fictional")).toBeVisible();
  // The visible account details also tell a screen reader which account a name stands for.
  expect(within(list).getByRole("radio", { name: "Ravi Fictional" })).toHaveAccessibleDescription(
    /^Fictional Bank\s*Account number 1234567890\s*IFSC FICT0000001$/,
  );
  expect(
    within(list).getByRole("button", { name: "Delete Anita Sample" }),
  ).toHaveAccessibleDescription(/^Sample Bank\s*Account number XXXXXX4321\s*IFSC SAMP0000001$/);
  expect(screen.getByRole("region", { name: "Sender" })).toHaveTextContent("Meera Fictional");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Select a beneficiary to continue.")).toBeVisible();
  act(() => setLanguage("hi"));
  try {
    expect(screen.getByText("आगे बढ़ने के लिए लाभार्थी चुनें।")).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
  const search = main().getByRole("combobox", { name: "Search beneficiaries" });
  expect(search).toHaveValue("");
  expect(search).toHaveAttribute("autocomplete", "off");
  fireEvent.focus(search);
  fireEvent.change(search, { target: { value: "unmatched" } });
  expect(await main().findByText("No matching beneficiaries")).toBeVisible();
  expect(list).toBeVisible();
  for (const value of ["Ravi", "Fictional Bank", "1234567890", "FICT0000001"]) {
    fireEvent.change(search, { target: { value } });
    const option = await main().findByRole("option", { name: /^Ravi Fictional/ });
    expect(option).toHaveTextContent("Fictional Bank · 1234567890 · FICT0000001");
    expect(option).toHaveTextContent("Not verified");
  }
  fireEvent.click(main().getByRole("option", { name: /^Ravi Fictional/ }));
  expect(within(list).getByRole("radio", { name: "Ravi Fictional" })).toBeChecked();
  expect(search).toHaveValue("Ravi Fictional");
  fireEvent.click(button("Back"));
  expect(await screen.findByRole("region", { name: "Sender details" })).toBeVisible();
});

it("keeps a longer saved list available for account management when the search is empty", async () => {
  await open([
    http.post(`${apiUrl}/portal/dmt/v1/senders/beneficiaries/lookup`, () =>
      HttpResponse.json({
        items: Array.from({ length: 6 }, (_, index) => ({
          id: String(index),
          name: `Beneficiary ${index + 1}`,
          bankName: "Fictional Bank",
          ifsc: "FICT0000001",
          accountMasked: `XXXXXX789${index}`,
          verified: false,
          verifiedName: null,
        })),
      }),
    ),
  ]);
  await lookup(known);
  await main().findByRole("region", { name: "Sender details" });
  fireEvent.click(button("Next"));
  const list = () => main().queryByRole("list", { name: "Saved beneficiaries" });
  expect(await main().findByRole("list", { name: "Saved beneficiaries" })).toBeVisible();
  const search = main().getByRole("combobox", { name: "Search beneficiaries" });
  fireEvent.focus(search);
  fireEvent.change(search, { target: { value: "Beneficiary 6" } });
  expect(list()).toBeNull();
  expect(await main().findByRole("option", { name: /^Beneficiary 6/ })).toBeVisible();
  fireEvent.change(search, { target: { value: "" } });
  expect(list()).toBeVisible();
  expect(main().getByRole("button", { name: "Delete Beneficiary 1" })).toBeVisible();
});

it("validates the mobile number before looking up", async () => {
  await open();
  await lookup("5123456789");
  expect(await screen.findByText(/starting with 6, 7, 8 or 9/)).toBeVisible();
  expect(screen.queryByRole("region", { name: "Sender details" })).toBeNull();
});

it("registers an unknown sender with the customer OTP and shows the active sender", async () => {
  await open();
  await lookup(unknown);
  expect(await screen.findByRole("heading", { name: "Register sender" })).toBeVisible();
  fireEvent.click(button("Register and send OTP"));
  expect(await screen.findByText("Enter the customer's name.")).toBeVisible();
  fill("Customer name", "Nikhil Fictional");
  fireEvent.click(button("Register and send OTP"));
  const otp = await screen.findByLabelText("Customer OTP");
  expect(screen.getByRole("timer")).toBeVisible();
  fireEvent.change(otp, { target: { value: "000000" } });
  fireEvent.click(button("Verify OTP"));
  expect(await screen.findByText(/The OTP is wrong or has expired/)).toBeVisible();
  fireEvent.change(screen.getByLabelText("Customer OTP"), { target: { value: "123456" } });
  fireEvent.click(button("Verify OTP"));
  expect(await screen.findByRole("heading", { name: "Complete Aadhaar KYC" })).toBeVisible();
  expect(screen.queryByRole("region", { name: "Sender details" })).toBeNull();
  fireEvent.click(button("Back to sender"));
  const card = await screen.findByRole("region", { name: "Sender details" });
  expect(card).toHaveTextContent("Nikhil Fictional");
  expect(within(card).getByText("Active")).toBeVisible();
});

it("publishes sender lookup failures to the API error bus and offers Retry", async () => {
  const report = vi.fn();
  const unsubscribe = subscribeApiErrors(report);
  let calls = 0;
  try {
    await open([
      http.post(`${apiUrl}/portal/dmt/v1/senders/lookup`, async ({ request }) => {
        expect(new URL(request.url).search).toBe("");
        expect(await request.json()).toEqual({ mobile: known });
        calls++;
        if (calls === 1) return problem(429, "Fictional rate limit");
        return HttpResponse.json({
          mobile: known,
          name: "Meera Fictional",
          status: "active",
          kyc: "none",
          limits: { monthly: 2_500_000, used: 0, available: 2_500_000 },
        });
      }),
    ]);
    await lookup(known);
    expect(await main().findByText("Sender unavailable")).toBeVisible();
    expect(main().queryByText("Fictional rate limit")).toBeNull();
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ status: 429 }), {
      endpointName: "getDmtSender",
    });
    fireEvent.click(main().getByRole("button", { name: "Retry" }));
    expect(await main().findByText("Meera Fictional")).toBeVisible();
    expect(calls).toBe(2);
  } finally {
    unsubscribe();
  }
});

it("verifies Aadhaar with an OTP, groups the number and clears the field after sending", async () => {
  await openKyc();
  const input = field("Aadhaar number");
  expect(input).toHaveAttribute("type", "password");
  fireEvent.click(button("Show Aadhaar number"));
  expect(input).toHaveAttribute("type", "text");
  expect(input).toHaveAttribute("inputmode", "numeric");
  expect(input).toHaveAttribute("autocomplete", "off");
  fill("Aadhaar number", aadhaar);
  expect(input).toHaveValue(grouped);
  fireEvent.click(screen.getByRole("checkbox", { name: /consented to Aadhaar-based e-KYC/ }));
  fireEvent.click(button("Send Aadhaar OTP"));
  const otp = await screen.findByLabelText("Aadhaar OTP");
  expect(screen.queryByLabelText("Aadhaar number")).toBeNull();
  fireEvent.change(otp, { target: { value: "000000" } });
  fireEvent.click(button("Verify e-KYC"));
  expect(await screen.findByText(/The OTP is wrong or has expired/)).toBeVisible();
  fireEvent.change(screen.getByLabelText("Aadhaar OTP"), { target: { value: "123456" } });
  fireEvent.click(button("Verify e-KYC"));
  const card = await screen.findByRole("region", { name: "Sender details" });
  await waitFor(() => expect(within(card).getByText("KYC verified")).toBeVisible());
  expect(card).not.toHaveTextContent("Aadhaar XXXXXXXX0000");
  expect(await screen.findByRole("region", { name: "Sender monthly limit" })).toHaveTextContent(
    "₹2,00,000.00",
  );
  expect(screen.queryByRole("heading", { name: "Complete Aadhaar KYC" })).toBeNull();
});

it("requires consent and a valid Aadhaar number before anything is sent", async () => {
  let sent = 0;
  await openKyc();
  server.use(
    http.post(`${apiUrl}/portal/dmt/v1/senders/kyc/otp`, () => {
      sent++;
      return HttpResponse.json({ kycRef: "x" });
    }),
  );
  fill("Aadhaar number", aadhaar);
  fireEvent.click(button("Send Aadhaar OTP"));
  expect(await screen.findByText("Consent is required to continue.")).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { name: /consented/ }));
  fill("Aadhaar number", "234567890123");
  fireEvent.click(button("Send Aadhaar OTP"));
  expect(await screen.findByText(/not valid/)).toBeVisible();
  fill("Aadhaar number", "2345");
  fireEvent.click(button("Send Aadhaar OTP"));
  expect(await screen.findByText("Enter the 12-digit Aadhaar number.")).toBeVisible();
  expect(sent).toBe(0);
});

it("requires at least ₹100 per transfer", () => {
  expect(amountError("99.99", 1_000_000)).toBe("DMT_AMOUNT_MINIMUM");
  expect(amountError("100", 1_000_000)).toBeUndefined();
});

it("checks the Verhoeff digit", () => {
  expect(isValidAadhaar(aadhaar)).toBe(true);
  expect(isValidAadhaar("234567890123")).toBe(false);
  expect(isValidAadhaar("23456789012")).toBe(false);
});

const info = '<RDService status="READY" info="Morpho"/>';
const pid = (score: number) =>
  `<PidData><Resp errCode="0" qScore="${score}"/><DeviceInfo dpId="dp" rdsId="rds" mi="mi" dc="dc"/><Data>fake-pid-data</Data></PidData>`;

function mockRdService(score: number) {
  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("http://127.0.0.1:111")) {
      if (init?.method === "CAPTURE") {
        calls.push("CAPTURE");
        return Promise.resolve(new Response(pid(score)));
      }
      return url === "http://127.0.0.1:11100/"
        ? Promise.resolve(new Response(info))
        : Promise.reject(new TypeError("Connection refused"));
    }
    return realFetch(input, init);
  });
  return calls;
}

async function capture() {
  fireEvent.click(await screen.findByRole("button", { name: "Detect device" }));
  fireEvent.click(await screen.findByRole("button", { name: "Capture" }));
  await screen.findByText(/Biometric captured/);
}

it("verifies Aadhaar by fingerprint, sends the PID once and drops it afterwards", async () => {
  let received:
    { mobile?: string; pidData?: string; deviceInfo?: unknown; aadhaar?: string } | undefined;
  mockRdService(80);
  await openKyc("Fingerprint");
  server.use(
    http.post(`${apiUrl}/portal/dmt/v1/senders/kyc/biometric`, async ({ request }) => {
      received = (await request.json()) as typeof received;
      return HttpResponse.json({
        mobile: known,
        name: "Meera Fictional",
        status: "active",
        kyc: "verified",
        aadhaarMasked: "XXXXXXXX0124",
        limits: { monthly: 20_000_000, used: 0, available: 20_000_000 },
      });
    }),
  );
  expect(button("Verify with fingerprint")).toBeEnabled();
  fill("Aadhaar number", aadhaar);
  fireEvent.click(screen.getByRole("checkbox", { name: /consented/ }));
  await capture();
  fireEvent.click(button("Verify with fingerprint"));
  const card = await screen.findByRole("region", { name: "Sender details" });
  await waitFor(() => expect(within(card).getByText("KYC verified")).toBeVisible());
  expect(received).toMatchObject({
    mobile: known,
    aadhaar,
    pidData: pid(80),
    deviceInfo: { dpId: "dp", rdsId: "rds", mi: "mi", dc: "dc" },
  });
  expect(document.body.textContent).not.toContain("fake-pid-data");
  expect(JSON.stringify(window.localStorage)).not.toContain(aadhaar);
  expect(JSON.stringify(window.sessionStorage)).not.toContain(aadhaar);
});

it("shows the KYC failure message, clears Aadhaar and requires a new capture", async () => {
  mockRdService(80);
  await openKyc("Fingerprint");
  server.use(
    http.post(`${apiUrl}/portal/dmt/v1/senders/kyc/biometric`, () =>
      HttpResponse.json(
        { code: "KYC_FAILED", title: "x", status: 422 },
        { status: 422, headers: { "Content-Type": "application/problem+json" } },
      ),
    ),
  );
  fill("Aadhaar number", aadhaar);
  fireEvent.click(screen.getByRole("checkbox", { name: /consented/ }));
  await capture();
  fireEvent.click(button("Verify with fingerprint"));
  expect(await screen.findByText(/Aadhaar e-KYC did not succeed/)).toBeVisible();
  expect(field("Aadhaar number")).toHaveValue("");
  expect(button("Verify with fingerprint")).toBeEnabled();
  expect(screen.getByRole("button", { name: "Detect device" })).toBeVisible();
});

it("shows the capture error from a poor fingerprint and does not submit", async () => {
  mockRdService(10);
  await openKyc("Fingerprint");
  fireEvent.click(await screen.findByRole("button", { name: "Detect device" }));
  fireEvent.click(await screen.findByRole("button", { name: "Capture" }));
  expect(await screen.findByText(/Capture quality is too low/)).toBeVisible();
  expect(button("Verify with fingerprint")).toBeEnabled();
});

it.each([
  ["en", "This service is not active on your account. Register to start using it.", "Register"],
  [
    "hi",
    "यह सेवा आपके खाते पर चालू नहीं है। इसका उपयोग शुरू करने के लिए पंजीकरण करें।",
    "पंजीकरण करें",
  ],
] as const)(
  "offers Registration instead of the sender flow in %s",
  async (language, text, label) => {
    setLanguage(language);
    await open([
      http.get(`${apiUrl}/portal/auth/v1/me`, () =>
        HttpResponse.json({
          id: "00000000-0000-4000-8000-000000000001",
          mobile: "9000000001",
          name: "Fictional Agent",
          role: "agent",
          entitlements: [{ serviceCode: "recharge", enabled: true }],
          required: [],
          agentCode: "10000001",
          moneyBlockedUntil: null,
        }),
      ),
    ]);
    expect(await screen.findByText(text)).toBeVisible();
    const register = screen.getByTestId("dmt-access-unavailable-register");
    expect(register).toHaveTextContent(label);
    expect(register).toHaveAttribute("href", "/registration");
    expect(screen.queryByTestId("dmt-panel")).toBeNull();
    act(() => setLanguage("en"));
  },
);

type View = TransactionView;
type Receipt = NonNullable<TransactionView["dmtReceipt"]>;
const problem = (status: number, code: string) =>
  HttpResponse.json(
    { code, title: code, status },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
const completedAt = "2026-11-19T06:30:00.000Z";

function transferReceipt(over: Partial<Receipt> = {}): Receipt {
  return {
    bankRef: "BANK-100",
    utr: "UTR-200",
    kind: "transfer",
    senderMobile: known,
    beneficiaryName: "Ravi Fictional",
    bankName: "Fictional Bank",
    accountNumber: "1234567890",
    ifsc: "FICT0000001",
    mode: "imps",
    amount: 100_000,
    fee: 2000,
    completedAt,
    ...over,
  };
}

// Stand-in for the BC part of the transaction API: the shared mock does not settle `bc`.
function bcApi(outcome: {
  state?: View["state"];
  reason?: NonNullable<View["reason"]>["code"];
  receipt?: Receipt;
  create?: () => Response;
}) {
  const store = new Map<string, View>();
  const bodies: { service: string; amount: number; details: Record<string, unknown> }[] = [];
  const handlers = [
    http.post(`${apiUrl}/portal/transactions/v1/transactions`, async ({ request }) => {
      const body = (await request.json()) as (typeof bodies)[number];
      bodies.push(body);
      if (outcome.create) return outcome.create();
      const id = crypto.randomUUID();
      const state = outcome.state ?? "success";
      const view: View = {
        id,
        service: "bc",
        amount: body.amount,
        state,
        reason: outcome.reason ? { code: outcome.reason } : null,
        partnerRef: null,
        createdAt: completedAt,
        updatedAt: completedAt,
        completedAt: state === "pending" ? null : completedAt,
        reversedAt: null,
        ...(state === "success" && { dmtReceipt: outcome.receipt ?? transferReceipt() }),
      };
      store.set(id, view);
      const summary: Record<string, unknown> = { ...view };
      delete summary.dmtReceipt;
      return HttpResponse.json(summary, {
        status: 201,
        headers: { "X-Request-ID": "dmt-fixture-ref" },
      });
    }),
    http.get(`${apiUrl}/portal/transactions/v1/transactions/:id`, ({ params }) =>
      HttpResponse.json(store.get(String(params.id))),
    ),
  ];
  return { handlers, bodies, store };
}

async function enterTpin() {
  const tpin = await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  fireEvent.change(within(tpin).getByLabelText("TPIN", { exact: true }), {
    target: { value: "135790" },
  });
  fireEvent.click(within(tpin).getByRole("button", { name: /^Confirm$/ }));
}

async function openSender() {
  await lookup(known);
  await screen.findByRole("region", { name: "Sender details" });
  fireEvent.click(button("Next"));
  await screen.findByRole("list", { name: "Saved beneficiaries" });
  return main();
}

async function getFee(amount = "1000") {
  fireEvent.click(await screen.findByRole("radio", { name: "Ravi Fictional" }));
  fireEvent.click(button("Next"));
  await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", amount);
}

it("shows the amount validation message in English and Hindi", async () => {
  await open();
  await openSender();
  await getFee("99.99");
  fireEvent.click(button(/Review and confirm/));
  expect(
    await screen.findByText("Enter an amount of at least ₹100 with up to two decimal places."),
  ).toBeVisible();
  act(() => setLanguage("hi"));
  try {
    expect(screen.getByText("कम से कम ₹100 की राशि दर्ज करें (अधिकतम दो दशमलव)।")).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
});

async function review() {
  await getFee();
  await waitFor(() => expect(button(/Review and confirm/)).toBeEnabled());
  fireEvent.click(button(/Review and confirm/));
  const region = await screen.findByRole("region", { name: "Confirm" });
  for (const label of ["Amount sent", "Customer fee", "Cash to collect", "Wallet debit"]) {
    expect(within(region).getByText(label)).toBeVisible();
  }
  return region;
}

async function runTransfer() {
  await review();
  fireEvent.click(button("Continue to TPIN"));
  await enterTpin();
}

it("clears the selected beneficiary and amount when changing the sender", async () => {
  await open();
  await openSender();
  await getFee();
  await waitFor(() => expect(button("Back")).toBeEnabled());
  fireEvent.click(button("Back"));
  await screen.findByRole("list", { name: "Saved beneficiaries" });
  fireEvent.click(button("Back"));
  fireEvent.click(await screen.findByRole("button", { name: "Change mobile number" }));
  expect(screen.getByLabelText("Customer mobile number")).toHaveValue("");
  await lookup(known);
  await screen.findByRole("region", { name: "Sender details" });
  fireEvent.click(button("Next"));
  const beneficiary = await screen.findByRole("radio", { name: "Ravi Fictional" });
  expect(beneficiary).not.toBeChecked();
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Select a beneficiary to continue.")).toBeVisible();
  fireEvent.click(beneficiary);
  fireEvent.click(button("Next"));
  expect(await screen.findByLabelText("Amount (₹)")).toHaveValue("");
});

it("validates a new beneficiary, looks up the IFSC and adds it", async () => {
  await open();
  const list = await openSender();
  fireEvent.click(await list.findByRole("button", { name: "Add beneficiary" }));
  fill("Beneficiary name", "Asha Fictional");
  fireEvent.change(
    screen.getByLabelText(/^Account number/, { selector: "input:not([type=radio])" }),
    { target: { value: "123456789012" } },
  );
  fill("Confirm account number", "123456789013");
  fill("IFSC", "zzzz0000000");
  expect(field("IFSC")).toHaveValue("ZZZZ0000000");
  expect(await screen.findByText("IFSC not found")).toBeVisible();
  fireEvent.click(
    within(screen.getByRole("dialog", { name: "Add beneficiary" })).getByRole("button", {
      name: /^Add$/,
    }),
  );
  expect(await screen.findByText("The account numbers do not match.")).toBeVisible();
  fill("Confirm account number", "123456789012");
  fill("IFSC", "FICT0000002");
  expect(await screen.findByText("Fictional Bank, Harbour branch")).toBeVisible();
  const form = screen.getByRole("form", { name: "Add beneficiary" });
  fireEvent.click(within(form).getByRole("button", { name: /^Add$/ }));
  const added = await screen.findByRole("radio", { name: "Asha Fictional" });
  expect(added.closest("li")).toHaveTextContent("Not verified");
  expect(added).toHaveAccessibleDescription(
    /^Fictional Bank\s*Account number 123456789012\s*IFSC FICT0000002$/,
  );
});

it("rejects a short account number and a bad IFSC before sending", async () => {
  let sent = 0;
  await open([
    http.post(`${apiUrl}/portal/dmt/v1/senders/beneficiaries`, () => {
      sent++;
      return problem(422, "VALIDATION_ERROR");
    }),
  ]);
  const list = await openSender();
  fireEvent.click(await list.findByRole("button", { name: "Add beneficiary" }));
  fill("Beneficiary name", "Asha Fictional");
  fireEvent.change(
    screen.getByLabelText(/^Account number/, { selector: "input:not([type=radio])" }),
    { target: { value: "12345" } },
  );
  fill("IFSC", "FICT");
  fireEvent.submit(screen.getByRole("form", { name: "Add beneficiary" }));
  expect(await screen.findByText("Enter the account number (9 to 18 digits).")).toBeVisible();
  expect(screen.getByText("Enter the 11-character IFSC.")).toBeVisible();
  expect(sent).toBe(0);
});

async function beneficiaryForm(account: string, name = "Entered name") {
  fireEvent.click(main().getByRole("button", { name: "Add beneficiary" }));
  const form = within(await screen.findByRole("form", { name: "Add beneficiary" }));
  for (const label of ["Beneficiary name", "Account number", "Confirm account number", "IFSC"]) {
    const field = form.getByLabelText(label, { exact: true });
    expect(field).toHaveValue("");
    expect(field).toHaveAttribute("autocomplete", "off");
  }
  fireEvent.change(form.getByLabelText("Beneficiary name"), { target: { value: name } });
  fireEvent.change(form.getByLabelText("Account number", { exact: true }), {
    target: { value: account },
  });
  fireEvent.change(form.getByLabelText("Confirm account number"), { target: { value: account } });
  fireEvent.change(form.getByLabelText("IFSC", { selector: "input[name=ifsc]" }), {
    target: { value: "FICT0000001" },
  });
  await form.findByText("Fictional Bank, Central branch");
  return form;
}

async function verifyAndAdd(form: Awaited<ReturnType<typeof beneficiaryForm>>) {
  fireEvent.click(form.getByRole("button", { name: "Verify & add" }));
  const fee = within(await screen.findByRole("dialog", { name: "Verify & add" }));
  expect(
    await fee.findByText(
      "A verification fee of ₹3.00 is charged even if you do not add the account.",
    ),
  ).toBeVisible();
  fireEvent.click(fee.getByRole("button", { name: "Continue to TPIN" }));
  expect(await screen.findByLabelText("TPIN", { exact: true })).toHaveValue("");
  expect(screen.getByLabelText("TPIN", { exact: true })).toHaveAttribute(
    "autocomplete",
    "new-password",
  );
  await enterTpin();
}

it("confirms a mismatched bank name and upgrades an unverified account in place", async () => {
  await open();
  await openSender();
  const account = "123456789042";
  const form = await beneficiaryForm(account);
  fireEvent.click(form.getByRole("button", { name: /^Add$/ }));
  expect(await screen.findByText("Entered name")).toBeVisible();
  await verifyAndAdd(await beneficiaryForm(account));
  const dialog = await screen.findByRole("dialog", { name: "Account holder name differs" });
  expect(
    await within(dialog).findByText(
      /Entered name: Entered name\. Bank account holder: ASHA FICTIONAL\./,
    ),
  ).toBeVisible();
  expect(dialog).toHaveTextContent(account);
  expect(dialog).toHaveTextContent("FICT0000001");
  expect(dialog).toHaveTextContent("Fictional Bank");
  expect(dialog).toHaveTextContent("BANK-");
  fireEvent.click(within(dialog).getByRole("button", { name: "Add beneficiary" }));
  const saved = await screen.findByRole("radio", { name: "ASHA FICTIONAL" });
  expect(saved).toBeChecked();
  expect(saved.closest("li")).toHaveTextContent("Verified");
  expect(main().queryByRole("radio", { name: "Entered name" })).toBeNull();
  expect(main().getAllByRole("radio")).toHaveLength(3);
});

it("leaves the list alone when verification is declined", async () => {
  await open();
  await openSender();
  await verifyAndAdd(await beneficiaryForm("123456789042"));
  const result = within(await screen.findByRole("dialog", { name: "Account holder name differs" }));
  await result.findByRole("button", { name: "Add beneficiary" });
  fireEvent.click(result.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(main().getAllByRole("radio")).toHaveLength(2);
});

it("offers an explicit unverified add after failure", async () => {
  await open();
  await openSender();
  await verifyAndAdd(await beneficiaryForm("123456789013"));
  const dialog = await screen.findByRole("dialog", { name: "Verification failed" });
  expect(dialog).toHaveTextContent("The bank declined the transaction.");
  expect(within(dialog).getByRole("button", { name: "Copy support details" })).toBeVisible();
  expect(screen.queryByRole("radio", { name: "Entered name" })).toBeNull();
  fireEvent.click(within(dialog).getByRole("button", { name: "Add without verifying" }));
  const saved = await screen.findByRole("radio", { name: "Entered name" });
  expect(saved.closest("li")).toHaveTextContent("Not verified");
});

it("fetches the verification receipt after a pending payment succeeds over SSE", async () => {
  const source = Object.assign(new EventTarget(), { close: vi.fn() });
  vi.stubGlobal(
    "EventSource",
    vi.fn(function () {
      return source;
    }),
  );
  const api = bcApi({ state: "pending" });
  const accountNumber = "123456789011";
  await open(api.handlers);
  await openSender();
  await verifyAndAdd(await beneficiaryForm(accountNumber));
  const dialog = await screen.findByRole("dialog", { name: "Verification pending" });
  expect(within(dialog).queryByRole("button", { name: "Add beneficiary" })).toBeNull();
  expect(within(dialog).getByRole("button", { name: "Copy support details" })).toBeVisible();
  expect(within(dialog).getByText(/Ref (?:10000001 · )?dmt-fixt/)).toBeVisible();
  const view = [...api.store.values()][0]!;
  const success = {
    ...view,
    state: "success" as const,
    completedAt,
    partnerRef: "BANK-LIVE",
  };
  api.store.set(view.id, {
    ...success,
    dmtReceipt: transferReceipt({
      kind: "verify",
      amount: 0,
      fee: 300,
      beneficiaryName: "RAVI FICTIONAL",
      accountNumber,
      verificationRef: "verified-ref",
    }),
  });
  await act(async () => {
    source.dispatchEvent(new MessageEvent("transaction", { data: JSON.stringify(success) }));
  });
  expect(await screen.findByRole("dialog", { name: "Verification successful" })).toBe(dialog);
  expect(
    await within(dialog).findByRole("button", { name: "Add beneficiary" }, { timeout: 4500 }),
  ).toBeVisible();
});

it("deletes a beneficiary after confirming", async () => {
  await open();
  const list = await openSender();
  fireEvent.click(await list.findByRole("button", { name: "Delete Ravi Fictional" }));
  const dialog = await screen.findByRole("dialog", { name: "Delete beneficiary" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Keep" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByText("Ravi Fictional")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Delete Ravi Fictional" }));
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "Delete beneficiary" })).getByRole("button", {
      name: "Delete beneficiary",
    }),
  );
  await waitFor(() => expect(list.queryByText("Ravi Fictional")).toBeNull());
  expect(list.getByText("Anita Sample")).toBeVisible();
});

it("verifies an account with the fee, TPIN and warns when the bank name differs", async () => {
  const api = bcApi({
    receipt: transferReceipt({ kind: "verify", mode: undefined, amount: 0, fee: 300 }),
  });
  let verified = false;
  let listCalls = 0;
  await open([
    ...api.handlers,
    http.post(`${apiUrl}/portal/dmt/v1/senders/beneficiaries/lookup`, () => {
      listCalls += 1;
      return HttpResponse.json({
        items: [
          {
            id: "00000000-0000-4000-8000-000000000301",
            name: "Ravi Fictional",
            bankName: "Fictional Bank",
            ifsc: "FICT0000001",
            accountMasked: "XXXXXX7890",
            verified,
            verifiedName: verified ? "Ravindra Fictional" : null,
          },
        ],
      });
    }),
  ]);
  const list = await openSender();
  fireEvent.click(await list.findByRole("button", { name: "Verify account Ravi Fictional" }));
  const dialog = await screen.findByRole("dialog", { name: "Verify account" });
  expect(await within(dialog).findByText(/Verification fee ₹3\.00/)).toBeVisible();
  verified = true;
  fireEvent.click(within(dialog).getByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();
  expect(await screen.findByText(/Account holder name differs/)).toBeVisible();
  expect(api.bodies[0]).toMatchObject({
    service: "bc",
    amount: 300,
    details: {
      kind: "verify",
      senderMobile: known,
      beneficiaryId: "00000000-0000-4000-8000-000000000301",
    },
  });
  expect(api.bodies[0]?.details).not.toHaveProperty("quoteRef");
  expect(
    await screen.findByText(
      /Entered name: Ravi Fictional\. Bank account holder: Ravindra Fictional\./,
    ),
  ).toBeVisible();
  // The beneficiaries refetch after success must not close the dialog.
  await waitFor(() => expect(listCalls).toBeGreaterThan(1));
  const still = await screen.findByRole("dialog", { name: "Account holder name differs" });
  expect(within(still).getByText(/Account holder name differs/)).toBeVisible();
  expect(
    within(still).getByText(
      /Entered name: Ravi Fictional\. Bank account holder: Ravindra Fictional\./,
    ),
  ).toBeVisible();
  fireEvent.click(within(still).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Verify account" })).toBeNull());
});

it("quotes, confirms, takes the TPIN and shows a successful transfer with its receipt", async () => {
  const api = bcApi({});
  await open(api.handlers);
  await openSender();
  await getFee("30000");
  fireEvent.click(button(/Review and confirm/));
  expect(await screen.findByText(/over the sender's available limit of ₹25,000\.00/)).toBeVisible();
  fill("Amount (₹)", "1000");
  fireEvent.click(screen.getByRole("radio", { name: "NEFT" }));
  await waitFor(() => expect(button(/Review and confirm/)).toBeEnabled());
  expect(screen.queryByRole("region", { name: "Fee quote" })).toBeNull();
  fireEvent.click(button(/Review and confirm/));
  const dialog = await screen.findByRole("region", { name: "Confirm" });
  const card = within(dialog).getByRole("region", { name: "Fee quote" });
  expect(card).toHaveTextContent("Amount sent₹1,000.00");
  expect(card).toHaveTextContent("Customer fee₹20.00");
  expect(card).toHaveTextContent("Cash to collect₹1,020.00");
  expect(dialog).toHaveTextContent("NEFT");
  const senderSummary = screen.getByRole("region", { name: "Sender" });
  expect(senderSummary).toHaveTextContent("Meera Fictional");
  expect(senderSummary).toHaveTextContent("••••3210");
  const beneficiarySummary = screen.getByRole("region", { name: "Beneficiary" });
  expect(beneficiarySummary).toHaveTextContent("Fictional Bank · ••••7890 · FICT0000001");
  expect(beneficiarySummary).not.toHaveTextContent("1234567890");
  fireEvent.click(button("Back"));
  expect(await screen.findByLabelText("Amount (₹)")).toHaveValue("1000");
  fireEvent.click(button(/Review and confirm/));
  fireEvent.click(await screen.findByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();
  const result = await screen.findByRole("dialog", { name: "Transfer successful" });
  expect(result).toHaveTextContent("₹1,000.00");
  expect(result).toHaveTextContent("Customer fee₹20.00");
  expect(api.bodies[0]).toMatchObject({
    service: "bc",
    amount: 102_000,
    details: {
      kind: "transfer",
      senderMobile: known,
      beneficiaryId: "00000000-0000-4000-8000-000000000301",
      mode: "neft",
      quoteRef: expect.any(String),
    },
  });
  fireEvent.click(within(result).getByRole("button", { name: "Invoice" }));
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  for (const text of [
    "BANK-100",
    "UTR-200",
    "1234567890",
    "IMPS",
    "₹1,000.00",
    "₹20.00",
    "₹1,020.00",
  ])
    expect(receipt).toHaveTextContent(text);
  const open_ = vi.spyOn(window, "open").mockImplementation(() => null);
  fireEvent.click(button("Share on WhatsApp"));
  const text = decodeURIComponent(String(open_.mock.calls[0]?.[0]).split("text=")[1] ?? "");
  open_.mockRestore();
  expect(text).toContain("Payment receipt");
  expect(text).toContain("Beneficiary: Ravi Fictional");
  expect(text).toContain("Account number: 1234567890");
  expect(text).toContain("IFSC: FICT0000001");
  expect(text).toContain("Mode: IMPS");
  expect(text).toContain("Bank reference: BANK-100");
  expect(text).toContain("UTR: UTR-200");
  expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
});

it("shows the verification receipt title and rows", async () => {
  const api = bcApi({
    receipt: transferReceipt({
      kind: "verify",
      mode: undefined,
      utr: undefined,
      amount: 0,
      fee: 300,
    }),
  });
  await open(api.handlers);
  const list = await openSender();
  fireEvent.click(await list.findByRole("button", { name: "Verify account Ravi Fictional" }));
  const dialog = await screen.findByRole("dialog", { name: "Verify account" });
  await within(dialog).findByText(/Verification fee/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();
  fireEvent.click(await screen.findByRole("button", { name: "View receipt" }));
  const receipt = await screen.findByRole("article", { name: "Payment receipt" });
  expect(receipt).toHaveTextContent("Verification amount");
  expect(receipt).not.toHaveTextContent("UTR");
});

it("checks the exact pending transfer and reopens it after dismissal", async () => {
  const api = bcApi({ state: "pending" });
  const checked: string[] = [];
  const router = await open([
    http.get(`${apiUrl}/portal/transactions/v1/transactions/:id`, ({ params }) => {
      checked.push(String(params.id));
      return HttpResponse.json(api.store.get(String(params.id)));
    }),
    ...api.handlers,
  ]);
  await openSender();
  await runTransfer();
  const pending = await screen.findByRole("dialog", { name: "Transfer pending" });
  const [transfer] = [...api.store.values()];
  expect(pending).toHaveTextContent(transfer!.id);
  expect(pending).toHaveTextContent("Last checked");
  expect(pending).toHaveTextContent(/paused for 10 minutes/);
  expect(within(pending).getByRole("button", { name: "Invoice" })).toBeVisible();
  const check = within(pending).getByRole("button", { name: "Check status" });
  await waitFor(() => expect(check).toBeEnabled());
  const before = checked.length;
  fireEvent.click(check);
  await waitFor(() => expect(checked.length).toBeGreaterThan(before));
  expect(checked.every((id) => id === transfer!.id)).toBe(true);

  fireEvent.click(within(pending).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(pending).not.toBeVisible());
  api.store.set(transfer!.id, { ...transfer!, state: "reversed", reversedAt: completedAt });
  const review = await screen.findByRole("main");
  fireEvent.click(within(review).getByRole("button", { name: "Check status" }));
  expect(await screen.findByRole("dialog", { name: "Transfer reversed" })).toBeVisible();
  await act(() => router.navigate(`/dmt?tab=today&transactionId=${transfer!.id}`));
  const record = await screen.findByRole("dialog", { name: "Transaction status" });
  expect(record).toHaveTextContent(transfer!.id);
  expect(within(record).getByText("Reversed")).toBeVisible();
  expect(api.bodies).toHaveLength(1);
});

it("shows the reason when the monthly limit is exceeded", async () => {
  const api = bcApi({ state: "failed", reason: "LIMIT_EXCEEDED" });
  await open(api.handlers);
  await openSender();
  await runTransfer();
  const result = await screen.findByRole("dialog", { name: "Transfer failed" });
  expect(within(result).getByText("This is over the sender's monthly limit.")).toBeVisible();
  expect(within(result).getByText(/Ref (?:10000001 · )?dmt-fixt/)).toBeVisible();
  fireEvent.click(within(result).getByRole("button", { name: "Close" }));
  expect(await screen.findByRole("region", { name: "Confirm" })).toBeVisible();
  fireEvent.click(button("View result"));
  fireEvent.click(await screen.findByRole("button", { name: "New transfer" }));
  expect(await screen.findByLabelText("Customer mobile number")).toHaveValue("");
});

it("asks for a new fee and preserves the BFF message", { timeout: 15_000 }, async () => {
  const detail = "This fee quote expired. Request a new quote.";
  const api = bcApi({
    create: () =>
      HttpResponse.json(
        { code: "QUOTE_INVALID", detail },
        { status: 422, headers: { "X-Request-ID": "quote-fixture-ref" } },
      ),
  });
  await open(api.handlers);
  await openSender();
  await runTransfer();
  const dialog = await screen.findByRole("dialog", { name: "Transfer failed" });
  expect(within(dialog).getByText(detail)).toBeVisible();
  expect(within(dialog).getByText(/Ref (?:10000001 · )?quote-fi/)).toBeVisible();
  fireEvent.click(button("Close"));
  fireEvent.click(await screen.findByRole("button", { name: "Get new fee" }));
  await screen.findByLabelText("Amount (₹)");
  await waitFor(() => expect(button(/Review and confirm/)).toBeEnabled());
});

it("expires the quote on screen and fetches a new one", async () => {
  let calls = 0;
  await open([
    http.post(`${apiUrl}/portal/dmt/v1/quote`, () => {
      calls++;
      return HttpResponse.json({
        quoteRef: `quote-${calls}`,
        amount: 100_000,
        fee: 2000,
        total: 102_000,
        expiresAt: new Date(Date.now() + (calls === 1 ? 1200 : 300_000)).toISOString(),
      });
    }),
  ]);
  await openSender();
  await getFee();
  expect(
    await screen.findByText("Fee quote expired, get a new fee.", {}, { timeout: 4000 }),
  ).toBeVisible();
  fireEvent.click(button(/Review and confirm/));
  expect(screen.queryByRole("region", { name: "Confirm" })).toBeNull();
  fireEvent.click(button("Get new fee"));
  await waitFor(() => expect(calls).toBe(2));
  await waitFor(() => expect(button(/Review and confirm/)).toBeEnabled());
  fireEvent.click(button(/Review and confirm/));
  expect(await screen.findByRole("region", { name: "Fee quote" })).toHaveTextContent(
    "Cash to collect",
  );
});

const row = (id: number, state: View["state"], reason: View["reason"] = null): View => ({
  id: `00000000-0000-4000-8000-0000000004${String(id).padStart(2, "0")}`,
  service: "bc",
  amount: id * 100_000,
  state,
  reason,
  partnerRef: null,
  createdAt: "2026-11-19T06:30:00.000Z",
  updatedAt: completedAt,
  completedAt,
  reversedAt: null,
});

it("uses the history URL and opens the shared invoice", async () => {
  const queries: URLSearchParams[] = [];
  const item = {
    ...row(1, "success"),
    accountNumber: "1234567890",
    beneficiaryName: "Ravi Fictional",
  };
  const router = await open(
    [
      http.get(`${apiUrl}/portal/reports/v1/reports`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return HttpResponse.json({ items: [item], nextCursor: null });
      }),
      http.get(`${apiUrl}/portal/transactions/v1/transactions/:id`, () =>
        HttpResponse.json({ ...item, dmtReceipt: transferReceipt() }),
      ),
    ],
    "/dmt/history",
  );
  expect(await screen.findByRole("tab", { name: "Transfer" })).toBeVisible();
  expect(router.state.location.pathname + router.state.location.search).toBe("/dmt?tab=today");
  const invoice = await screen.findByRole("button", { name: "Invoice" });
  expect(queries[0]?.get("service")).toBe("bc");
  expect(queries[0]?.get("from")).toBe(istToday());
  expect(queries[0]?.get("to")).toBe(istToday());
  expect(screen.getByText("1234567890")).toBeVisible();
  fireEvent.click(invoice);
  expect(await screen.findByRole("article", { name: "Payment receipt" })).toBeVisible();
  fireEvent.click(button("Close"));
  fireEvent.click(screen.getByRole("tab", { name: "Transfer" }));
  expect(await screen.findByRole("tab", { name: "Transfer history" })).toBeVisible();
  expect(router.state.location.search).toBe("");
  await act(() => router.navigate(-1));
  expect(await screen.findByRole("tab", { name: "Transfer" })).toBeVisible();
});

it(
  "updates the open pending dialog when a success arrives over SSE",
  { timeout: 10_000 },
  async () => {
    const source = Object.assign(new EventTarget(), { close: vi.fn() });
    vi.stubGlobal(
      "EventSource",
      vi.fn(function () {
        return source;
      }),
    );
    const api = bcApi({ state: "pending" });
    await open(api.handlers);
    await openSender();
    await runTransfer();
    const dialog = await screen.findByRole("dialog", { name: "Transfer pending" });
    expect(dialog).toHaveTextContent("Last checked");
    expect(within(dialog).getByText(/Ref (?:10000001 · )?dmt-fixt/)).toBeVisible();
    const view = [...api.store.values()][0]!;
    const done = { ...view, state: "success" as const, partnerRef: "BANK-LIVE", completedAt };
    api.store.set(view.id, done);
    await act(async () => {
      source.dispatchEvent(
        new MessageEvent("transaction", {
          data: JSON.stringify(done),
        }),
      );
    });
    expect(await screen.findByRole("dialog", { name: "Transfer successful" })).toBe(dialog);
    expect(within(dialog).getByText("BANK-LIVE")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Invoice" })).toBeVisible();
    expect(within(dialog).queryByRole("button", { name: "Copy support details" })).toBeNull();
  },
);

it(
  "keeps an unknown money outcome inline and the review available for retry",
  { timeout: 10_000 },
  async () => {
    const api = bcApi({ create: () => problem(500, "Fictional bank unavailable") });
    await open(api.handlers);
    await openSender();
    await runTransfer();
    expect(await screen.findByRole("button", { name: "Retry transfer" })).toBeEnabled();
    expect(screen.getByRole("main")).toHaveTextContent(
      "The transfer status is unknown and no transaction ID was returned.",
    );
    expect(main().queryByText("Fictional bank unavailable")).toBeNull();
    expect(
      screen.queryByText("Fictional bank unavailable", { selector: ".MuiAlert-message" }),
    ).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(main().getByRole("button", { name: "Retry transfer" }));
    expect(await screen.findByRole("dialog", { name: "Confirm with TPIN" })).toBeVisible();
  },
);

it.each([
  [0, "Zero rupees"],
  [101, "One rupee and one paisa"],
  [1_200_000, "Twelve thousand rupees"],
  [
    12_345_625,
    "One lakh twenty-three thousand four hundred fifty-six rupees and twenty-five paise",
  ],
  [10_000_000_005, "Ten crore rupees and five paise"],
  [NaN, undefined],
])("spells %s paise in Indian English", (paise, expected) => {
  expect(amountInWords(paise)).toBe(expected);
});

it("sets the amount from eligible chips and previews the wallet after the full debit", async () => {
  await open([
    http.get(`${apiUrl}/portal/wallet/v1/wallet`, () =>
      HttpResponse.json({ balance: 500_000, available: 300_000, held: 200_000 }),
    ),
  ]);
  await openSender();
  await getFee("");
  const wallet = screen.getByRole("complementary", { name: "Transfer context" });
  expect(wallet).not.toHaveTextContent("After this transfer");
  expect(screen.getByText("Up to ₹25,000.00")).toBeVisible();
  expect(screen.getByText(/Available to spend/)).toHaveTextContent("₹ ••••");
  fireEvent.click(button("Show balance"));
  expect(screen.getByText(/Available to spend/)).toHaveTextContent("₹3,000.00");
  expect(screen.queryByRole("region", { name: "Wallet balance" })).toBeNull();
  expect(button("₹1,000")).toBeEnabled();
  expect(button("₹2,000")).toBeEnabled();
  expect(button("₹5,000")).toBeDisabled();
  expect(button("₹10,000")).toBeDisabled();
  fireEvent.click(button("₹1,000"));
  expect(field("Amount (₹)")).toHaveValue("1000");
  expect(screen.getByText("One thousand rupees")).toBeVisible();
  await waitFor(() => expect(wallet).toHaveTextContent("After this transfer ₹1,980.00"));
  expect(screen.getByRole("meter")).toHaveAttribute("aria-valuenow", "100000");
  fill("Amount (₹)", "3500");
  expect(wallet).not.toHaveTextContent("After this transfer");
  fireEvent.click(button(/Review and confirm/));
  expect(await screen.findByText("The amount is over the available wallet balance.")).toBeVisible();
});

it("uses Change to revisit completed steps and keeps the selected beneficiary", async () => {
  await open();
  await openSender();
  await review();
  fireEvent.click(button("Change Beneficiary"));
  expect(await screen.findByRole("radio", { name: "Ravi Fictional" })).toBeChecked();
  fireEvent.click(button("Change Sender"));
  expect(await screen.findByRole("region", { name: "Sender details" })).toHaveTextContent(
    "••••3210",
  );
  fireEvent.click(button("Next"));
  expect(await screen.findByRole("radio", { name: "Ravi Fictional" })).toBeChecked();
});

it("uses Enter and Esc with the current step and gives the TPIN dialog its own Esc", async () => {
  await open();
  const mobile = await screen.findByLabelText("Customer mobile number", { exact: false });
  fireEvent.change(mobile, { target: { value: known } });
  fireEvent.keyDown(mobile, { key: "Enter" });
  await screen.findByRole("region", { name: "Sender details" });
  fireEvent.keyDown(document.body, { key: "Enter" });
  fireEvent.click(await screen.findByRole("radio", { name: "Ravi Fictional" }));
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Search beneficiaries" }), {
    key: "Enter",
  });
  expect(screen.queryByLabelText("Amount (₹)")).toBeNull();
  fireEvent.keyDown(document.body, { key: "Enter" });
  await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "1000");
  await waitFor(() => expect(button(/Review and confirm/)).toBeEnabled());
  fireEvent.keyDown(field("Amount (₹)"), { key: "Escape" });
  expect(await screen.findByRole("radio", { name: "Ravi Fictional" })).toBeChecked();
  fireEvent.keyDown(document.body, { key: "Enter" });
  const amount = await screen.findByLabelText("Amount (₹)");
  fireEvent.keyDown(amount, { key: "Enter" });
  const confirm = await screen.findByRole("region", { name: "Confirm" });
  fireEvent.keyDown(within(confirm).getByRole("heading", { name: "Confirm" }), { key: "Enter" });
  const tpin = await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  expect(tpin).toHaveTextContent("Sending ₹1,000.00 to Ravi Fictional · Fictional Bank ••••7890");
  expect(tpin).toHaveTextContent("Collect from customer₹1,020.00");
  fireEvent.keyDown(tpin, { key: "Escape" });
  expect(tpin).toBeVisible();
  fireEvent.click(within(tpin).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(confirm).toBeVisible();
});

it(
  "uses N for a new transfer and pauses the same beneficiary after a pending result",
  { timeout: 15_000 },
  async () => {
    const api = bcApi({ state: "pending" });
    await open(api.handlers);
    await openSender();
    await runTransfer();
    const result = await screen.findByRole("dialog", { name: "Transfer pending" });
    expect(await within(result).findByText(/paused for 10 minutes/)).toBeVisible();
    fireEvent.keyDown(result, { key: "n" });
    await screen.findByLabelText("Customer mobile number");
    await openSender();
    await getFee();
    await waitFor(() => expect(button(/Review and confirm/)).toBeEnabled());
    fireEvent.click(button(/Review and confirm/));
    expect(screen.getByText(/paused for 10 minutes/)).toBeVisible();
    expect(screen.queryByRole("region", { name: "Confirm" })).toBeNull();
    expect(api.bodies).toHaveLength(1);
  },
);

it("matches recent transfers by sender, exact account and IFSC", async () => {
  const matching = {
    ...row(1, "success"),
    kind: "transfer",
    senderMobile: known,
    accountNumber: "1234567890",
    ifsc: "FICT0000001",
    mode: "imps",
  };
  await open([
    http.get(`${apiUrl}/portal/reports/v1/reports`, () =>
      HttpResponse.json({
        items: [matching, { ...matching, ...row(2, "pending"), accountNumber: "3214567890" }],
        nextCursor: null,
      }),
    ),
  ]);
  await openSender();
  await getFee("");
  const recent = await screen.findByRole("region", { name: "Recent to Ravi Fictional" });
  expect(within(recent).getAllByRole("listitem")).toHaveLength(1);
  expect(recent).toHaveTextContent("₹1,000.00");
  expect(recent).toHaveTextContent("IMPS");
  expect(recent).toHaveTextContent("Success");
});

it("shows all required field errors on empty Add beneficiary submit, focuses first field, and maps server fieldErrors", async () => {
  await open([
    http.post(`${apiUrl}/portal/dmt/v1/senders/beneficiaries`, () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          detail: "Check the form fields.",
          fieldErrors: { ifsc: "IFSC is inactive for DMT" },
        },
        { status: 422 },
      ),
    ),
  ]);
  const mobileInput = await screen.findByLabelText("Customer mobile number");
  fireEvent.click(button("Look up"));
  expect(await screen.findByText(/Enter a 10-digit mobile number/i)).toBeVisible();
  act(() => setLanguage("hi"));
  try {
    expect(
      screen.getByText("6, 7, 8 या 9 से शुरू होने वाला 10 अंकों का मोबाइल नंबर दर्ज करें।"),
    ).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
  expect(document.activeElement).toBe(mobileInput);

  await openSender();
  fireEvent.click(await screen.findByRole("button", { name: "Add beneficiary" }));
  const dialog = await screen.findByRole("dialog", { name: "Add beneficiary" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));
  expect(await within(dialog).findByText("Enter the beneficiary's name.")).toBeVisible();
  expect(within(dialog).getByText("Enter the 11-character IFSC.")).toBeVisible();
  expect(document.activeElement).toBe(within(dialog).getByLabelText("Beneficiary name"));

  fireEvent.change(within(dialog).getByLabelText("Beneficiary name"), {
    target: { value: "Ramesh" },
  });
  fireEvent.change(within(dialog).getByLabelText("Account number"), {
    target: { value: "1234567890" },
  });
  fireEvent.change(within(dialog).getByLabelText("Confirm account number"), {
    target: { value: "1234567890" },
  });
  fireEvent.change(within(dialog).getByLabelText("IFSC", { selector: "input[name=ifsc]" }), {
    target: { value: "FICT0000001" },
  });
  await within(dialog).findByText(/Fictional Bank/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Add" }));
  expect(await within(dialog).findByText("IFSC is inactive for DMT")).toBeVisible();
  expect(document.activeElement).toBe(
    within(dialog).getByLabelText("IFSC", { selector: "input[name=ifsc]" }),
  );
});

it("renders configured sender fields, validates all of them and maps registration field errors", async () => {
  const registrations: unknown[] = [];
  await open([
    http.get(`${apiUrl}/portal/dmt/v1/config`, () =>
      HttpResponse.json({
        splitEnabled: true,
        chunkAmount: 500_000,
        requiredSenderFields: ["address", "dateOfBirth", "pincode"],
      }),
    ),
    http.post(`${apiUrl}/portal/dmt/v1/senders`, async ({ request }) => {
      registrations.push(await request.clone().json());
      if (registrations.length === 1)
        return HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            fieldErrors: { pincode: "Enter the pincode for this address." },
          },
          { status: 422 },
        );
    }),
  ]);
  await lookup(unknown);
  fireEvent.click(await screen.findByRole("button", { name: "Register and send OTP" }));
  expect(await screen.findByText("Enter the customer's name.")).toBeVisible();
  expect(screen.getByText("Enter an address in English.")).toBeVisible();
  expect(screen.getByText("Enter a valid date of birth.")).toBeVisible();
  expect(screen.getByText("Enter a six-digit pincode.")).toBeVisible();
  expect(document.activeElement).toBe(field("Customer name"));
  expect(registrations).toEqual([]);
  fill("Customer name", "Nikhil Fictional");
  fill("Address", "14 Sample Road");
  fill("Date of birth", "1994-02-12");
  fill("Pincode", "110001");
  fireEvent.click(button("Register and send OTP"));
  expect(await screen.findByText("Enter the pincode for this address.")).toBeVisible();
  expect(document.activeElement).toBe(field("Pincode"));
  fill("Pincode", "110002");
  fireEvent.click(button("Register and send OTP"));
  expect(await screen.findByLabelText("Customer OTP")).toBeVisible();
  expect(registrations[1]).toEqual({
    mobile: unknown,
    name: "Nikhil Fictional",
    address: "14 Sample Road",
    dateOfBirth: "1994-02-12",
    pincode: "110002",
  });
});

it(
  "shows the split before one TPIN and checks pending chunks with separate receipts",
  { timeout: 15_000 },
  async () => {
    const keys: (string | null)[] = [];
    const chunkReads: string[] = [];
    await open([
      http.post(`${apiUrl}/portal/transactions/v1/transactions`, async ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key"));
        expect(await request.clone().json()).toMatchObject({ amount: 1_213_000, tpin: "135790" });
        if (keys.length === 1) return HttpResponse.error();
      }),
      http.get(`${apiUrl}/portal/dmt/v1/transfers/:clientRef/chunks/:chunkId`, ({ params }) => {
        chunkReads.push(String(params.chunkId));
      }),
    ]);
    const list = await openSender();
    fireEvent.click(await list.findByRole("button", { name: "Add beneficiary" }));
    fill("Beneficiary name", "Split Recipient");
    fill(/^Account number/, "123456789073");
    fill("Confirm account number", "123456789073");
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Choose a bank" }));
    fireEvent.click(await screen.findByRole("option", { name: "Fictional Bank" }));
    expect(field("IFSC")).toHaveValue("FICT");
    fill("IFSC", "FICT0000002");
    expect(await screen.findByText("Fictional Bank, Harbour branch")).toBeVisible();
    fireEvent.click(
      within(screen.getByRole("form", { name: "Add beneficiary" })).getByRole("button", {
        name: "Add",
      }),
    );
    fireEvent.click(await screen.findByRole("radio", { name: "Split Recipient" }));
    fireEvent.click(button("Next"));
    await screen.findByLabelText("Amount (₹)");
    fill("Amount (₹)", "12000");
    await waitFor(() => expect(button(/Review and confirm/)).toBeEnabled());
    fireEvent.click(button(/Review and confirm/));
    const confirm = await screen.findByRole("region", { name: "Confirm" });
    expect(confirm).toHaveTextContent("Transfer plan · 3 chunks");
    expect(confirm).toHaveTextContent("Chunk 1₹5,000.00 · Fee ₹50.00");
    expect(confirm).toHaveTextContent("Chunk 2₹5,000.00 · Fee ₹50.00");
    expect(confirm).toHaveTextContent("Chunk 3₹2,000.00 · Fee ₹30.00");
    expect(confirm).toHaveTextContent("Cash to collect₹12,130.00");
    expect(keys).toEqual([]);
    fireEvent.click(button("Continue to TPIN"));
    await enterTpin();
    fireEvent.click(await screen.findByRole("button", { name: "Retry transfer" }));
    const prompt = within(await screen.findByRole("dialog", { name: "Confirm with TPIN" }));
    expect(prompt.getByLabelText("TPIN", { exact: true })).toHaveValue("");
    await enterTpin();
    const result = await screen.findByRole("dialog", { name: "Transfer pending" });
    const chunks = within(result).getAllByRole("listitem");
    expect(chunks[0]).toHaveTextContent(/chunk 1.*success/i);
    expect(chunks[1]).toHaveTextContent(/chunk 2.*pending/i);
    expect(chunks[2]).toHaveTextContent(/chunk 3.*failed/i);
    fireEvent.click(within(chunks[1]!).getByRole("button", { name: "Check status" }));
    await waitFor(() => expect(chunkReads).toHaveLength(1));
    fireEvent.click(within(chunks[0]!).getByRole("button", { name: "View receipt" }));
    const receipt = await screen.findByRole("dialog", { name: "Payment receipt" });
    expect(receipt).toHaveTextContent("123456789073");
    expect(receipt).toHaveTextContent("₹5,000.00");
    fireEvent.click(within(receipt).getByRole("button", { name: "Close" }));
    const terminal = await screen.findByRole(
      "dialog",
      { name: "Transfer partially successful" },
      { timeout: 6500 },
    );
    expect(within(terminal).getAllByRole("button", { name: "View receipt" })).toHaveLength(2);
    expect(keys).toEqual([expect.stringMatching(/^[0-9a-f-]{36}$/), keys[0]]);
  },
);
