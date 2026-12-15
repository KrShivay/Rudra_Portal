import { fireEvent, screen, within } from "@testing-library/react";
import { Blob as NodeBlob } from "node:buffer";
import { http, HttpResponse } from "msw";
import { afterEach, expect, it, vi } from "vitest";
import { fieldWidth, ToastProvider } from "@rd/ui";
import { apiUrl, open } from "./harness";
import { Component as DashboardPage } from "../src/DashboardPage";
import { Component as DevicesPage } from "../src/DevicesPage";
import { Component as IibfPage } from "../src/IibfPage";
import { Component as DetailsPage } from "../src/ProfileDetailsPage";
import { Component as ProfilePage } from "../src/ProfilePage";
import { Component as ReportsPage } from "../src/ReportsPage";
import { Component as SecurityPage } from "../src/SecurityPage";
import { Component as StatementPage } from "../src/StatementPage";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("renders Profile with identity header, Active status, Edit details action, and full-width services panel", async () => {
  await open(ProfilePage, { url: "/profile", requireActive: true });
  expect(await screen.findByText("FA")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Fictional Agent", level: 2 })).toBeVisible();
  expect(screen.getByText("Agent 10000001")).toBeVisible();
  expect(screen.getAllByText("Active").length).toBeGreaterThanOrEqual(1);
  expect(screen.getByRole("link", { name: "Edit details" })).toHaveAttribute(
    "href",
    "/profile/details",
  );
  expect(screen.getByRole("heading", { name: "Enabled services" })).toBeVisible();
});

it("sizes PIN code field to fieldWidth.pinCode on My details", async () => {
  await open(DetailsPage, { url: "/profile/details", requireActive: true });
  const pinInput = await screen.findByLabelText(/PIN code/);
  const formControl = pinInput.closest(".MuiFormControl-root");
  expect(formControl).toHaveStyle({ maxWidth: `${fieldWidth.pinCode}px` });
});

it("renders Home with visible h1, full-name greeting, Actions header, and revealOptions tabs", async () => {
  await open(DashboardPage, {
    url: "/dashboard",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/v1/home`, () =>
        HttpResponse.json({
          tiles: [],
          banners: [],
          notices: [],
          recentTransactions: [
            {
              id: "tx-1",
              service: "recharge",
              amount: 19900,
              state: "success",
              createdAt: "2026-12-11T05:34:00.000Z",
            },
          ],
        }),
      ),
    ],
  });
  const heading = await screen.findByRole("heading", { name: "Home", level: 1 });
  expect(heading).toBeVisible();
  expect(await screen.findByText(/Fictional Agent/)).toBeVisible();
  const table = await screen.findByRole("table", { name: "Recent transactions" });
  expect(within(table).getByRole("columnheader", { name: "Actions" })).toBeVisible();
  expect(screen.queryByRole("tab", { name: /Failed recent/ })).toBeNull();
});

it("paginates 25 sign-in history rows and separates Log out everywhere in Security", async () => {
  const items = Array.from({ length: 25 }, (_, i) => ({
    id: `login-${i}`,
    at: "2026-12-11T05:34:00.000Z",
    device: `Browser ${i + 1}`,
    current: i === 0,
    ipMasked: "192.0.×.×",
    result: "success" as const,
  }));
  await open(SecurityPage, {
    url: "/profile/security",
    requireActive: true,
    handlers: [http.get(`${apiUrl}/v1/me/login-history`, () => HttpResponse.json({ items }))],
  });
  expect(await screen.findByText("Browser 1")).toBeVisible();
  expect(screen.queryByText("Browser 11")).toBeNull();
  const nav = screen.getByRole("navigation", { name: "Sign-in activity pagination" });
  expect(within(nav).getByText("1–10 of 25")).toBeVisible();
  fireEvent.click(within(nav).getByRole("button", { name: "Next page" }));
  expect(await screen.findByText("Browser 11")).toBeVisible();
  expect(within(nav).getByText("11–20 of 25")).toBeVisible();
});

it("uses PaginationBar and shortens long simulator tracking IDs on Devices", async () => {
  const longTracking = "SIM-2b729ab3-4c12-4e8a-9f01-1234567890ab";
  await open(
    () => (
      <ToastProvider>
        <DevicesPage />
      </ToastProvider>
    ),
    {
      url: "/devices",
      requireActive: true,
      handlers: [
        http.get(`${apiUrl}/v1/devices/catalogue`, () => HttpResponse.json({ items: [] })),
        http.get(`${apiUrl}/v1/devices/bookings`, () =>
          HttpResponse.json({
            items: [
              {
                id: "00000000-0000-4000-8000-0000000000b2",
                model: {
                  id: "rd-scan",
                  name: "RD Fingerprint Scanner",
                  kind: "rd",
                  price: 150_000,
                  deposit: 0,
                  subscription: null,
                  gst: 27_000,
                  total: 177_000,
                  available: true,
                },
                quantity: 1,
                total: 177_000,
                status: "dispatched",
                createdAt: "2026-11-21T09:00:00.000Z",
                courier: "Simulator Courier",
                trackingNumber: longTracking,
                dispatchedAt: "2026-11-21T09:05:00.000Z",
                deliveredAt: null,
                payment: { id: "p", state: "success", reason: null },
              },
            ],
            nextCursor: null,
          }),
        ),
      ],
    },
  );
  expect(await screen.findByText(/SIM-2b729ab3…/)).toBeVisible();
  expect(screen.queryByText(longTracking)).toBeNull();
  const nav = screen.getByRole("navigation", { name: "Device bookings pagination" });
  expect(within(nav).getByRole("button", { name: "Previous page" })).toBeDisabled();
  expect(within(nav).getByRole("button", { name: "Next page" })).toBeDisabled();
});

it("formats Statement header dates in IST and keeps IIBF dialog open on Escape", async () => {
  await open(StatementPage, { url: "/statement?from=2026-12-05&to=2026-12-11" });
  expect(await screen.findByText("5 Dec 2026 to 11 Dec 2026 (IST)")).toBeVisible();

  vi.stubGlobal("Blob", NodeBlob);
  Object.assign(URL, {
    createObjectURL: vi.fn(() => "blob:cert"),
    revokeObjectURL: vi.fn(),
  });
  await open(IibfPage, {
    url: "/profile/iibf",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/v1/me/profile/iibf`, () =>
        HttpResponse.json({ status: "approved", contentType: "image/png" }),
      ),
      http.get(
        `${apiUrl}/v1/me/profile/iibf/file`,
        () =>
          new HttpResponse(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
            headers: { "Content-Type": "image/png" },
          }),
      ),
    ],
  });
  fireEvent.click(await screen.findByRole("button", { name: "View certificate" }));
  const dialog = await screen.findByRole("dialog", { name: "IIBF certificate" });
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.getByRole("dialog", { name: "IIBF certificate" })).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
});

it("formats Reports filter summary dates in IST and clears custom-date errors as they become valid", async () => {
  await open(ReportsPage, {
    url: "/reports?period=custom&from=2026-12-05&to=2026-12-11",
    requireActive: true,
  });
  expect(await screen.findByText(/5 Dec 2026 to 11 Dec 2026/)).toBeVisible();
  const from = screen.getByLabelText("From date (IST)", { exact: false });
  const to = screen.getByLabelText("To date (IST)", { exact: false });
  fireEvent.change(from, { target: { value: "2026-12-12" } });
  fireEvent.blur(from);
  expect(await screen.findByText("The end date must be on or after the start date.")).toBeVisible();
  fireEvent.change(to, { target: { value: "2026-12-12" } });
  expect(screen.queryByText("The end date must be on or after the start date.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Apply dates" }));
  expect(await screen.findByText(/12 Dec 2026 \(created date, IST\)/)).toBeVisible();
});
