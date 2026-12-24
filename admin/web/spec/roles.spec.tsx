import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { App } from "../src/App";
import { createAdminStore } from "../src/store";

const origin = "https://admin.local";
const server = setupServer(
  http.get(origin + "/admin/i18n/v1/public/locales", () => HttpResponse.json([])),
  http.get(origin + "/admin/i18n/v1/public/packs/:locale", () =>
    HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

function renderApp(initialPath: string) {
  const store = createAdminStore(origin);
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialPath]}>
        <App adminApiUrl={origin} />
      </MemoryRouter>
    </Provider>,
  );
}

describe("WP14 Roles & Responsibilities + permission routing", () => {
  it("hides unpermitted nav/controls and redirects unpermitted routes to the first permitted route", async () => {
    server.use(
      http.get(origin + "/admin/auth/v1/me", () =>
        HttpResponse.json({
          id: "00000000-0000-0000-0000-000000000010",
          email: "viewer@backoffice.example",
          name: "SDK Viewer",
          role: "officer",
          permissions: [{ permission: "admin.sdk-config.read", scopes: null }],
          mustChange: false,
        }),
      ),
      http.get(origin + "/admin/sdk-config/v1/configs", () => HttpResponse.json({ configs: [] })),
    );

    renderApp("/users");

    // Redirected from unpermitted /users to first permitted /sdk-config
    expect(await screen.findByText(/SDK config/i)).toBeVisible();
    const nav = await screen.findByRole("navigation", { name: "Main navigation" });
    expect(within(nav).queryByRole("link", { name: "Users" })).toBeNull();
    expect(within(nav).queryByRole("link", { name: "Roles & Responsibilities" })).toBeNull();
    expect(within(nav).getByRole("link", { name: "SDK config" })).toBeVisible();
    // Edit/publish controls are hidden (not disabled) because user lacks admin.sdk-config.edit
    expect(screen.queryByRole("button", { name: /New draft/i })).toBeNull();
  });

  it("manages roles, responsibilities with scopes, confirm dialog keeping input on failure, employees, and who-can lookup", async () => {
    const createResp = vi.fn();
    let failOnce = true;

    server.use(
      http.get(origin + "/admin/auth/v1/me", () =>
        HttpResponse.json({
          id: "00000000-0000-0000-0000-000000000001",
          email: "admin@backoffice.example",
          name: "Admin User",
          role: "admin",
          permissions: [
            { permission: "admin.users.read", scopes: null },
            { permission: "admin.roles.manage", scopes: null },
            { permission: "admin.sdk-options.edit", scopes: null },
          ],
          mustChange: false,
        }),
      ),
      http.get(origin + "/admin/roles/v1/permissions", () =>
        HttpResponse.json({
          permissions: [
            {
              code: "admin.sdk-options.edit",
              portal: "admin",
              labelKey: "perm.admin.sdk-options.edit",
              label: "Edit SDK option lists",
              description: "Edit Field SDK dropdown option lists.",
              scopeType: "option_list",
            },
            {
              code: "admin.roles.manage",
              portal: "admin",
              labelKey: "perm.admin.roles.manage",
              label: "Manage roles and responsibilities",
              description: "Manage roles.",
              scopeType: null,
            },
          ],
        }),
      ),
      http.get(origin + "/admin/roles/v1/responsibilities", () =>
        HttpResponse.json({
          responsibilities: [
            {
              id: "10000000-0000-0000-0000-000000000001",
              name: "system:admin",
              description: "System admin",
              isSystem: true,
              status: "active",
              permissions: [{ permission: "admin.roles.manage", scopes: null }],
              createdAt: "2026-12-23T00:00:00.000Z",
              updatedAt: "2026-12-23T00:00:00.000Z",
            },
          ],
        }),
      ),
      http.get(origin + "/admin/roles/v1/roles", () =>
        HttpResponse.json({
          roles: [
            {
              id: "20000000-0000-0000-0000-000000000001",
              portal: "admin",
              name: "admin",
              description: "System Administrator",
              isSystem: true,
              status: "active",
              responsibilities: [
                {
                  id: "10000000-0000-0000-0000-000000000001",
                  name: "system:admin",
                  status: "active",
                },
              ],
              createdAt: "2026-12-23T00:00:00.000Z",
              updatedAt: "2026-12-23T00:00:00.000Z",
            },
          ],
        }),
      ),
      http.get(origin + "/admin/roles/v1/users", () =>
        HttpResponse.json({
          users: [
            {
              id: "00000000-0000-0000-0000-000000000001",
              email: "admin@backoffice.example",
              name: "Admin User",
              role: "admin",
              disabled: false,
              roles: [
                {
                  roleId: "20000000-0000-0000-0000-000000000001",
                  roleName: "admin",
                  portal: "admin",
                  status: "active",
                  grantedAt: "2026-12-23T00:00:00.000Z",
                },
              ],
            },
          ],
        }),
      ),
      http.get(origin + "/admin/roles/v1/roles/:id/employees", () =>
        HttpResponse.json({
          employees: [
            {
              userId: "00000000-0000-0000-0000-000000000001",
              email: "admin@backoffice.example",
              name: "Admin User",
              status: "active",
              grantedBy: null,
              grantedAt: "2026-12-23T00:00:00.000Z",
              revokedAt: null,
            },
          ],
        }),
      ),
      http.post(origin + "/admin/roles/v1/responsibilities", async ({ request }) => {
        const body = await request.json();
        createResp(body);
        if (failOnce) {
          failOnce = false;
          return HttpResponse.json(
            {
              type: "about:blank",
              title: "Unprocessable Content",
              status: 422,
              code: "VALIDATION_ERROR",
              detail: "Temporary validation failure",
              requestId: "req-1",
            },
            { status: 422 },
          );
        }
        return HttpResponse.json(
          {
            id: "10000000-0000-0000-0000-000000000002",
            ...(body as object),
            isSystem: false,
            status: "active",
            createdAt: "2026-12-23T00:00:00.000Z",
            updatedAt: "2026-12-23T00:00:00.000Z",
          },
          { status: 201 },
        );
      }),
      http.get(origin + "/admin/roles/v1/who-can", () =>
        HttpResponse.json({
          users: [
            {
              userId: "00000000-0000-0000-0000-000000000001",
              email: "admin@backoffice.example",
              name: "Admin User",
              grants: [
                {
                  roleId: "20000000-0000-0000-0000-000000000001",
                  roleName: "admin",
                  portal: "admin",
                  responsibilityName: "system:admin",
                  scopes: null,
                },
              ],
            },
          ],
        }),
      ),
    );

    renderApp("/roles");

    expect(await screen.findByTestId("admin-roles-page")).toBeVisible();
    expect(await screen.findByTestId("admin-role-row-admin")).toBeVisible();

    // View role-wise employees
    fireEvent.click(screen.getByTestId("admin-role-employees-admin"));
    expect(await screen.findByTestId("admin-role-employee-admin@backoffice.example")).toBeVisible();

    // Switch to Responsibilities tab and add one; verify confirm dialog keeps input on failure
    fireEvent.click(screen.getByTestId("admin-roles-tab-responsibilities"));
    fireEvent.click(await screen.findByTestId("admin-roles-add-responsibility"));

    const nameInput = within(screen.getByTestId("admin-roles-resp-name-input")).getByRole(
      "textbox",
    );
    fireEvent.change(nameInput, { target: { value: "Business type upkeep" } });

    const permCheckbox = within(
      screen.getByTestId("admin-roles-resp-perm-admin.sdk-options.edit"),
    ).getByRole("checkbox");
    fireEvent.click(permCheckbox);

    const scopeInput = within(
      screen.getByTestId("admin-roles-resp-scope-admin.sdk-options.edit"),
    ).getByRole("textbox");
    fireEvent.change(scopeInput, { target: { value: "business_type" } });

    fireEvent.click(screen.getByTestId("admin-roles-resp-save"));
    expect(await screen.findByTestId("admin-roles-confirm-dialog")).toBeVisible();
    fireEvent.click(screen.getByTestId("admin-roles-confirm-submit"));

    // First attempt fails -> error shown AND dialog input is preserved
    expect(await screen.findByTestId("admin-roles-dialog-error")).toBeVisible();
    await waitFor(() =>
      expect(
        within(screen.getByTestId("admin-roles-resp-name-input")).getByRole("textbox"),
      ).toHaveValue("Business type upkeep"),
    );

    // Retry save -> succeeds
    fireEvent.click(screen.getByTestId("admin-roles-resp-save"));
    fireEvent.click(await screen.findByTestId("admin-roles-confirm-submit"));
    await waitFor(() => expect(createResp).toHaveBeenCalledTimes(2));

    // Who can do X lookup
    fireEvent.click(screen.getByTestId("admin-roles-tab-who-can"));
    fireEvent.click(await screen.findByTestId("admin-roles-who-can-submit"));
    expect(
      await screen.findByTestId("admin-roles-who-can-user-admin@backoffice.example"),
    ).toBeVisible();
  });
});
