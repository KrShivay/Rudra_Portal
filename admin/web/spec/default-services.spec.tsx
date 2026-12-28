import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { App } from "../src/App";
import { createAdminStore } from "../src/store";

const origin = "https://admin.local";
const path = origin + "/admin/settings/v1/default-services";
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

function open(permissions: string[]) {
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
      <MemoryRouter initialEntries={["/settings/default-services"]}>
        <App adminApiUrl={origin} />
      </MemoryRouter>
    </Provider>,
  );
}

const editor = ["admin.default-services.read", "admin.default-services.edit"];
const box = (type: string, code: string) =>
  within(screen.getByTestId(`admin-default-services-${type}-${code}`)).getByRole("checkbox");

function serve() {
  const stored: Record<string, string[]> = {
    agent: ["bbps", "recharge"],
    distributor: ["network"],
  };
  const load = vi.fn();
  const save = vi.fn();
  server.use(
    http.get(path, () => {
      load();
      return HttpResponse.json(stored);
    }),
    http.put(path + "/:agentType", async ({ params, request }) => {
      const agentType = String(params.agentType);
      const { services } = (await request.json()) as { services: string[] };
      save(agentType, services);
      stored[agentType] = services;
      return HttpResponse.json({ agentType, services });
    }),
  );
  return { load, save };
}

it("loads each agent type and saves only the edited one", async () => {
  const { load, save } = serve();
  open(editor);
  await screen.findByTestId("admin-default-services-agent-form");
  expect(box("agent", "bbps")).toBeChecked();
  expect(box("agent", "network")).not.toBeChecked();
  expect(box("distributor", "network")).toBeChecked();
  expect(screen.getByTestId("admin-default-services-hint")).toHaveTextContent(
    "only agents approved later",
  );

  fireEvent.click(box("agent", "network"));
  fireEvent.click(screen.getByTestId("admin-default-services-agent-save"));
  expect(await screen.findByTestId("admin-default-services-agent-saved")).toBeVisible();
  expect(save).toHaveBeenCalledExactlyOnceWith("agent", ["recharge", "bbps", "network"]);
  expect(load).toHaveBeenCalledTimes(2);

  fireEvent.click(box("distributor", "cms"));
  fireEvent.click(screen.getByTestId("admin-default-services-distributor-save"));
  expect(await screen.findByTestId("admin-default-services-distributor-saved")).toBeVisible();
  expect(save).toHaveBeenLastCalledWith("distributor", ["cms", "network"]);
});

it("asks for confirmation before saving an empty list", async () => {
  const { save } = serve();
  open(editor);
  await screen.findByTestId("admin-default-services-distributor-form");
  fireEvent.click(box("distributor", "network"));
  fireEvent.click(screen.getByTestId("admin-default-services-distributor-save"));
  fireEvent.click(await screen.findByTestId("admin-default-services-distributor-confirm-cancel"));
  await waitFor(() =>
    expect(screen.queryByTestId("admin-default-services-distributor-confirm")).toBeNull(),
  );
  expect(save).not.toHaveBeenCalled();

  fireEvent.click(screen.getByTestId("admin-default-services-distributor-save"));
  fireEvent.click(await screen.findByTestId("admin-default-services-distributor-confirm-submit"));
  expect(await screen.findByTestId("admin-default-services-distributor-saved")).toBeVisible();
  expect(save).toHaveBeenCalledExactlyOnceWith("distributor", []);
});

it("is read only without the edit permission", async () => {
  serve();
  open(["admin.default-services.read"]);
  await screen.findByTestId("admin-default-services-agent-form");
  expect(screen.getByTestId("admin-default-services-read-only")).toBeVisible();
  expect(box("agent", "bbps")).toBeDisabled();
  expect(screen.queryByTestId("admin-default-services-agent-save")).toBeNull();
});

it("is hidden without the read permission", async () => {
  open(["admin.users.read", "admin.default-services.edit"]);
  await screen.findByRole("navigation", { name: "Main navigation" });
  expect(screen.queryByTestId("admin-default-services")).toBeNull();
  expect(screen.queryByRole("link", { name: "Default services" })).toBeNull();
});

it("shows a load error and a rejected save", async () => {
  serve();
  let fail = true;
  server.use(
    http.get(path, () =>
      fail
        ? HttpResponse.json({ code: "INTERNAL" }, { status: 500 })
        : HttpResponse.json({ agent: ["bbps"], distributor: [] }),
    ),
    http.put(path + "/:agentType", () =>
      HttpResponse.json({ code: "VALIDATION_ERROR" }, { status: 422 }),
    ),
  );
  open(editor);
  const retry = await screen.findByTestId("admin-default-services-load-error-retry");
  fail = false;
  // The API failure also opens the shared outcome dialog, which hides the page behind it.
  fireEvent.click(retry);
  await screen.findByTestId("admin-default-services-agent-form");
  fireEvent.click(screen.getByTestId("admin-default-services-agent-save"));
  expect(await screen.findByTestId("admin-default-services-agent-save-error")).toHaveTextContent(
    "Check the form",
  );
  expect(screen.queryByTestId("admin-default-services-agent-saved")).toBeNull();
});
