import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { App } from "../src/App";
import { createAdminStore } from "../src/store";

const origin = "https://admin.local";
const path = origin + "/admin/support/v1/requests/:requestId";
const server = setupServer(
  http.get(origin + "/admin/i18n/v1/public/locales", () => HttpResponse.json([])),
  http.get(origin + "/admin/i18n/v1/public/packs/:locale", () =>
    HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
  ),
  http.get(origin + "/admin/users/v1", () => HttpResponse.json([])),
);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

function open(permissions = ["support.tickets.read"]) {
  server.use(
    http.get(origin + "/admin/auth/v1/me", () =>
      HttpResponse.json({
        id: "00000000-0000-0000-0000-000000000001",
        email: "staff@backoffice.example",
        name: "Fictional Staff",
        role: "support",
        permissions: permissions.map((permission) => ({ permission, scopes: null })),
        mustChange: false,
      }),
    ),
  );
  render(
    <Provider store={createAdminStore(origin)}>
      <MemoryRouter initialEntries={["/request-lookup"]}>
        <App adminApiUrl={origin} />
      </MemoryRouter>
    </Provider>,
  );
}

async function search(value: string) {
  fireEvent.change(await screen.findByTestId("admin-request-lookup-id"), { target: { value } });
  fireEvent.click(screen.getByTestId("admin-request-lookup-submit"));
}

const event = (id: string, extra: object = {}) => ({
  id,
  actorId: null,
  action: "auth.login",
  target: null,
  requestId: "req-1",
  meta: {},
  at: "2026-11-18T00:00:00.000Z",
  ...extra,
});
const located = "11111111-1111-4111-8111-111111111111";
const unlocated = "22222222-2222-4222-8222-222222222222";

it("shows the audit events with and without a saved location", async () => {
  server.use(
    http.get(path, ({ params }) =>
      HttpResponse.json({
        requestId: params.requestId,
        auditEvents: [
          event(located, {
            meta: { reason: "fictional" },
            geo: {
              latitude: 12.9716,
              longitude: 77.5946,
              accuracyM: 12,
              fixAt: "2026-11-18T00:00:00.000Z",
              precision: "precise",
              mock: false,
            },
          }),
          event(unlocated, { geo: null }),
        ],
        recentDeviceRevocations: [],
      }),
    ),
  );
  open();
  await search(" req-1 ");
  const first = within(await screen.findByTestId(`admin-request-lookup-event-${located}`));
  expect(first.getByText("12.971600, 77.594600 (±12 m)")).toBeVisible();
  expect(first.getByText("Precise")).toBeVisible();
  expect(first.getByText('{"reason":"fictional"}')).toBeVisible();
  const second = within(screen.getByTestId(`admin-request-lookup-event-${unlocated}`));
  expect(second.getByText("Not recorded")).toBeVisible();
  expect(second.queryByText("Mock location")).toBeNull();
});

it("says when nothing is recorded", async () => {
  server.use(
    http.get(path, () =>
      HttpResponse.json({ requestId: "none", auditEvents: [], recentDeviceRevocations: [] }),
    ),
  );
  open();
  await search("none");
  expect(await screen.findByTestId("admin-request-lookup-empty")).toBeVisible();
});

it("validates the request ID before calling the API", async () => {
  const load = vi.fn();
  server.use(http.get(path, load));
  open();
  await search("   ");
  expect(await screen.findByText("Enter a request ID.")).toBeVisible();
  await search("bad/id");
  expect(await screen.findByText("Use up to 64 letters, digits or hyphens.")).toBeVisible();
  expect(load).not.toHaveBeenCalled();
});

it("shows an API error", async () => {
  server.use(http.get(path, () => HttpResponse.json({ code: "INTERNAL" }, { status: 500 })));
  open();
  await search("req-1");
  expect(await screen.findByTestId("admin-request-lookup-error")).toBeInTheDocument();
  expect(screen.queryByTestId("admin-request-lookup-result")).toBeNull();
});

it("is hidden without the support permission", async () => {
  open(["admin.users.read"]);
  await screen.findByRole("navigation", { name: "Main navigation" });
  expect(screen.queryByTestId("admin-request-lookup")).toBeNull();
  expect(screen.queryByRole("link", { name: "Request lookup" })).toBeNull();
});
