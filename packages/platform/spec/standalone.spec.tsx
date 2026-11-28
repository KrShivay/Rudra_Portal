import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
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
  http.get("https://api.example.test/v1/me", () => new HttpResponse(null, { status: 401 })),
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

  act(() => {
    reportApiError({
      status: 422,
      data: { code: "OTP_INVALID", detail: "The OTP is invalid." },
    });
  });
  expect(screen.queryByText(/The OTP is invalid\./)).toBeNull();

  act(() => {
    reportApiError({
      status: 429,
      data: { detail: "Too many requests." },
      headers: { retryAfter: "15", requestId: "req-99" },
    });
  });
  const closeButton = await screen.findByRole("button", { name: "Close" });
  expect(closeButton.closest(".MuiAlert-root")).toHaveTextContent(
    "Too many requests. Try again in 15 s",
  );
  expect(screen.getByText("Ref: req-99")).toBeVisible();
});

it("suppresses API error toasts when apiErrorToasts is false and supports renderStandalone", async () => {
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
