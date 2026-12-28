import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { setLanguage, type PackFetcher } from "@rd/ui";
import { App } from "../src/App";
import { ADMIN_MESSAGES_HI } from "../../../bff/scripts/admin-kyc-hi";
import { createAdminStore } from "../src/store";

const origin = "https://admin.local";
const agentId = "00000000-0000-4000-8000-0000000000a1";
const hindiPack: PackFetcher = {
  async locales() {
    return [{ tag: "hi", nativeName: "हिन्दी", direction: "ltr", fallbackChain: [] }];
  },
  async pack() {
    return Object.fromEntries(
      Object.entries(ADMIN_MESSAGES_HI).flatMap(([key, value]) =>
        typeof value === "string" ? [[`admin.messages.${key}`, value]] : [],
      ),
    );
  },
};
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

function open(permissions: string[], path = "/settings/services", packFetcher?: PackFetcher) {
  server.use(
    http.get(origin + "/admin/auth/v1/me", () =>
      HttpResponse.json({
        id: "00000000-0000-0000-0000-000000000001",
        email: "staff@backoffice.example",
        name: "Fictional Staff",
        role: "officer",
        permissions: permissions.map((permission) => ({ permission, scopes: null })),
        mustChange: false,
      }),
    ),
  );
  render(
    <Provider store={createAdminStore(origin)}>
      <MemoryRouter initialEntries={[path]}>
        <App adminApiUrl={origin} packFetcher={packFetcher} />
      </MemoryRouter>
    </Provider>,
  );
}

const manager = ["admin.services.read", "admin.services.manage", "admin.agents.read"];

function serve() {
  let enabled = true;
  const all = vi.fn();
  const selected = vi.fn();
  const item = () => ({
    code: "recharge",
    titleKey: "services.recharge",
    enabled,
    sortOrder: 10,
    updatedAt: "2026-12-28T00:00:00.000Z",
  });
  server.use(
    http.get(origin + "/admin/services/v1", () => HttpResponse.json([item()])),
    http.put(origin + "/admin/services/v1/:code", async ({ request }) => {
      const body = (await request.json()) as { enabled: boolean; reason: string };
      all(body);
      enabled = body.enabled;
      return HttpResponse.json(item());
    }),
    http.get(origin + "/admin/agents/v1", () =>
      HttpResponse.json([
        { id: agentId, name: "Fictional Agent", mobileMasked: "••••••0001", status: "active" },
      ]),
    ),
    http.post(origin + "/admin/services/v1/:code/agents", async ({ request }) => {
      selected(await request.json());
      return HttpResponse.json({ ok: true, count: 1 });
    }),
  );
  return { all, selected };
}

const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });

async function chooseAgent() {
  fireEvent.mouseDown(await screen.findByTestId("admin-services-selected-code-input"));
  fireEvent.click(screen.getByTestId("admin-services-selected-option-recharge"));
  type("admin-services-search-input", "9000000001");
  fireEvent.click(screen.getByTestId("admin-services-search-submit"));
  fireEvent.click(await screen.findByTestId(`admin-services-add-${agentId}`));
}

it("switches a service for every agent only after a reason", async () => {
  const { all } = serve();
  open(manager);
  fireEvent.click(await screen.findByTestId("admin-service-toggle-recharge"));
  expect(screen.getByTestId("admin-service-all-explain")).toHaveTextContent("every agent");
  fireEvent.click(screen.getByTestId("admin-service-all-dialog-submit"));
  expect(await screen.findByTestId("reason-error")).toBeVisible();
  expect(all).not.toHaveBeenCalled();
  type("admin-service-all-reason", "Partner outage");
  fireEvent.click(screen.getByTestId("admin-service-all-dialog-submit"));
  await waitFor(() =>
    expect(screen.getByTestId("admin-service-row-recharge")).toHaveTextContent("Off for everyone"),
  );
  expect(all).toHaveBeenCalledExactlyOnceWith({ enabled: false, reason: "Partner outage" });
});

it("switches a service for the chosen agents", async () => {
  const { selected } = serve();
  open(manager);
  await chooseAgent();
  fireEvent.click(screen.getByTestId("admin-services-selected-off"));
  type("admin-services-selected-reason", "Risk review");
  fireEvent.click(screen.getByTestId("admin-services-selected-dialog-submit"));
  expect(await screen.findByTestId("admin-services-selected-saved")).toBeVisible();
  expect(selected).toHaveBeenCalledExactlyOnceWith({
    agentIds: [agentId],
    enabled: false,
    reason: "Risk review",
  });
});

it("shows the unknown agent IDs returned by the server", async () => {
  serve();
  server.use(
    http.post(origin + "/admin/services/v1/:code/agents", () =>
      HttpResponse.json({ code: "NOT_FOUND", unknownIds: [agentId] }, { status: 404 }),
    ),
  );
  open(manager);
  await chooseAgent();
  fireEvent.click(screen.getByTestId("admin-services-selected-on"));
  type("admin-services-selected-reason", "Re-enable");
  fireEvent.click(screen.getByTestId("admin-services-selected-dialog-submit"));
  expect(await screen.findByTestId("admin-services-unknown")).toHaveTextContent(agentId);
});

it("is read only without the manage permission", async () => {
  serve();
  open(["admin.services.read"]);
  await screen.findByTestId("admin-service-row-recharge");
  expect(screen.getByTestId("admin-services-read-only")).toBeVisible();
  expect(screen.queryByTestId("admin-service-toggle-recharge")).toBeNull();
  expect(screen.queryByTestId("admin-services-selected")).toBeNull();
});

it("is hidden without the read permission", async () => {
  open(["admin.users.read", "admin.services.manage"]);
  const nav = await screen.findByRole("navigation", { name: "Main navigation" });
  expect(screen.queryByTestId("admin-services")).toBeNull();
  expect(within(nav).queryByRole("link", { name: "Service switches" })).toBeNull();
});

const profile = (status: string) => ({
  id: agentId,
  agentCode: "10000001",
  mobile: "9000000001",
  name: "Fictional Agent",
  status,
  entitlements: ["recharge"],
  password: { locked: false, lockedUntil: null, mustChange: false, temporaryExpiresAt: null },
  pin: { set: true, locked: false },
  tpin: { set: true, locked: false, changedAt: null },
  moneyBlockedUntil: null,
  proofs: { pan: true, dob: true },
  integrityExemption: null,
});

function serveAgent(initial: string) {
  let status = initial;
  const calls = vi.fn();
  server.use(
    http.get(origin + "/admin/agents/v1/:id", () => HttpResponse.json(profile(status))),
    http.get(origin + "/admin/agents/v1/:id/app-device", () => HttpResponse.json(null)),
    http.get(origin + "/admin/agents/v1/:id/money-submissions", () => HttpResponse.json([])),
    http.post(origin + "/admin/agents/v1/:id/:action", async ({ params, request }) => {
      calls(params.action, await request.json());
      status = params.action === "suspend" ? "suspended" : "active";
      return HttpResponse.json({ ok: true });
    }),
  );
  return calls;
}

const statusManager = ["admin.agents.read", "admin.agents.status.manage"];

it.each([
  ["active", "block", "suspend", "signed out of web and app at once"],
  ["suspended", "restore", "restore", "must sign in again"],
])("offers only the right action to a %s agent", async (status, action, endpoint, text) => {
  const calls = serveAgent(status);
  open(statusManager, `/agents/${agentId}`);
  fireEvent.click(await screen.findByTestId(`admin-agent-action-${action}`));
  expect(
    screen.queryByTestId(`admin-agent-action-${action === "block" ? "restore" : "block"}`),
  ).toBeNull();
  expect(screen.getByTestId(`admin-agent-${action}-explain`)).toHaveTextContent(text);
  fireEvent.click(screen.getByTestId(`admin-agent-dialog-${action}-submit`));
  expect(calls).not.toHaveBeenCalled();
  type(`admin-agent-${action}-reason`, "Reported by support");
  fireEvent.click(screen.getByTestId(`admin-agent-dialog-${action}-submit`));
  await waitFor(() =>
    expect(calls).toHaveBeenCalledExactlyOnceWith(endpoint, { reason: "Reported by support" }),
  );
  await waitFor(() =>
    expect(Boolean(screen.queryByTestId("admin-agent-blocked"))).toBe(action === "block"),
  );
});

it("shows a blocked agent without actions to staff lacking the permission", async () => {
  serveAgent("suspended");
  open(["admin.agents.read"], `/agents/${agentId}`);
  expect(await screen.findByTestId("admin-agent-blocked")).toBeVisible();
  expect(screen.queryByTestId("admin-agent-action-restore")).toBeNull();
  expect(screen.queryByTestId("admin-agent-action-block")).toBeNull();
});

it("shows the switches in Hindi", async () => {
  serve();
  try {
    act(() => setLanguage("hi"));
    open(manager, "/settings/services", hindiPack);
    expect(await screen.findByRole("heading", { name: "सेवा चालू/बंद" })).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
});
