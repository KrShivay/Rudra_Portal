import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { reportApiError } from "@rd/api-client";
import type { RemoteRoutes } from "../src/index";
import { renderStandalone, StandaloneApp } from "../src/standalone";

const config = {
  apiUrl: "https://api.example.test",
  remotes: {},
  flags: { mockApi: false },
};

const server = setupServer(
  http.get("http://localhost/config.json", () => HttpResponse.json(config)),
  http.get(
    "https://api.example.test/portal/auth/v1/me",
    () => new HttpResponse(null, { status: 401 }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const fetcher: typeof fetch = (input, init) =>
  fetch(new URL(String(input), "http://localhost"), init);

const testRoutes: RemoteRoutes = {
  routes: [
    {
      path: "/demo",
      lazy: async () => ({
        Component: () => <h1>Demo standalone route</h1>,
      }),
    },
  ],
  services: [{ code: "demo", name: "Demo", path: "/demo", icon: "qr" }],
};

it("renders the standalone route at / and shows Ref and retry text on non-inline API errors", async () => {
  render(
    <StandaloneApp routes={testRoutes} label="demo" fetcher={fetcher} initialEntries={["/"]} />,
  );

  expect(await screen.findByRole("heading", { name: "Demo standalone route" })).toBeVisible();

  await act(async () => {
    reportApiError({
      status: 422,
      data: { code: "OTP_INVALID", detail: "The OTP is invalid." },
    });
  });
  expect(screen.queryByText(/The OTP is invalid\./)).toBeNull();

  act(() => {
    reportApiError(
      {
        status: 502,
        data: { detail: "Bad gateway" },
      },
      { endpointName: "createCreditRequest" },
    );
  });
  expect(screen.queryByText(/Bad gateway/)).toBeNull();

  act(() => {
    reportApiError({
      status: 429,
      data: { detail: "Too many requests." },
      headers: { retryAfter: "15", requestId: "req-99" },
    });
  });
  const dialog = await screen.findByRole("alertdialog", { name: "Request failed" });
  expect(within(dialog).getByText("Too many requests.")).toBeVisible();
  expect(within(dialog).getByText("Try again in 15 s")).toBeVisible();
  expect(within(dialog).getByText("Ref req-99")).toBeVisible();
  expect(dialog).not.toHaveTextContent(/Agent code|Mobile/);
});

it("maps FETCH_ERROR to plain copy in the global error dialog", async () => {
  render(
    <StandaloneApp routes={testRoutes} label="demo" fetcher={fetcher} initialEntries={["/"]} />,
  );

  expect(await screen.findByRole("heading", { name: "Demo standalone route" })).toBeVisible();

  act(() => {
    reportApiError({
      status: "FETCH_ERROR",
      error: "TypeError: Failed to fetch",
    });
  });
  expect(
    (await screen.findAllByText("Can't reach the server. Check your connection and try again."))[0],
  ).toBeVisible();
});

it("suppresses API error dialogs when apiErrorToasts is false and supports renderStandalone", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  try {
    renderStandalone(
      {
        routes: testRoutes,
        label: "credit",
        apiErrorToasts: false,
        fetcher,
        initialEntries: ["/demo"],
      },
      container,
    );

    expect(await screen.findByRole("heading", { name: "Demo standalone route" })).toBeVisible();

    act(() => {
      reportApiError({
        status: 500,
        data: { detail: "Server failed." },
        headers: { requestId: "req-100" },
      });
    });
    expect(screen.queryByText(/Server failed\./)).toBeNull();
  } finally {
    container.remove();
  }
});

it("shows a single dialog and keeps the most recent waiting error and its original time", async () => {
  render(
    <StandaloneApp routes={testRoutes} label="demo" fetcher={fetcher} initialEntries={["/"]} />,
  );
  await screen.findByRole("heading", { name: "Demo standalone route" });

  const clock = vi.spyOn(Date, "now");
  try {
    clock.mockReturnValue(Date.UTC(2026, 11, 4, 7, 1, 5));
    act(() => {
      reportApiError({ status: 500, data: { detail: "First failure." } });
      reportApiError({ status: 500, data: { detail: "Second failure." } });
      reportApiError({ status: 500, data: { detail: "Third failure.", requestId: "third" } });
    });
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription("First failure.");
    clock.mockReturnValue(Date.UTC(2026, 11, 4, 7, 23, 10));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getAllByRole("alertdialog")).toHaveLength(1);
    const next = screen.getByRole("alertdialog");
    expect(next).toHaveAccessibleDescription("Third failure.");
    expect(within(next).getByText("Ref third")).toBeVisible();
    fireEvent.click(within(next).getByRole("button", { name: "Show details" }));
    expect(within(next).getByText("04 Dec 2026, 12:31:05 IST")).toBeVisible();
    expect(within(next).getByRole("button", { name: "Close" })).toHaveFocus();
    fireEvent.keyDown(next, { key: "Escape" });
    expect(screen.getByRole("alertdialog")).toBeVisible();
    fireEvent.click(within(next).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  } finally {
    clock.mockRestore();
  }
});
