import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect } from "vitest";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { App } from "../src/App";
import { createAdminStore } from "../src/store";

const origin = "https://admin.local";
export const employeesUrl = origin + "/admin/employees/v1";
export const hierarchyUrl = origin + "/admin/hierarchy/v1";

export const allPermissions = [
  "admin.employees.read",
  "admin.employees.manage",
  "admin.hierarchy.read",
  "admin.hierarchy.manage",
  "admin.roles.manage",
];

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const level = (n: number, label: string, flags = { zone: false, state: false }) => ({
  id: uuid(100 + n),
  label,
  rank: n,
  requiresZone: flags.zone,
  requiresState: flags.state,
  status: "active",
  version: 1,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
});
export const levels = [
  level(1, "National Sales Head"),
  level(2, "Zonal Head", { zone: true, state: false }),
  level(3, "Executive", { zone: true, state: true }),
];
export const role = { id: uuid(200), name: "Sales staff", portal: "sales", status: "active" };

function employee(n: number, name: string, rank: number, managerId: number | null) {
  return {
    id: uuid(n),
    employeeCode: `E${n}`,
    fullName: name,
    mobile: "9876543210" as string | null,
    mobileMasked: "******3210",
    alternateMobile: null,
    email: `e${n}@example.com`,
    levelId: levels[rank - 1]!.id,
    levelLabel: levels[rank - 1]!.label,
    levelRank: rank,
    roleId: role.id,
    managerId: managerId === null ? null : uuid(managerId),
    zone: rank === 1 ? null : "North",
    state: rank === 3 ? "Delhi" : null,
    dateOfJoining: "2026-01-05",
    workAddress: "1 Main Road",
    workCity: "Delhi",
    workPincode: "110001",
    district: null,
    territory: null,
    status: "active",
    lastWorkingDate: null,
    deactivationReason: null,
    lastSignInAt: null,
    generation: 1,
    version: 4,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}
export type Person = ReturnType<typeof employee>;
export const people = () => [
  employee(1, "Asha Top", 1, null),
  employee(2, "Bala Zonal", 2, 1),
  employee(3, "Chand Field", 3, 2),
  employee(4, "Dev Zonal", 2, 1),
];

export type Write = { method: string; path: string; body: Record<string, unknown> };

/** Reads shared by both screens. Writes are added by each test. */
export function handlers(all: () => Person[]) {
  const byId = (id: unknown) => all().find((item) => item.id === id)!;
  const node = (item: Person) => ({
    ...item,
    directReportCount: all().filter((other) => other.managerId === item.id).length,
    totalSubtreeCount: all().filter((other) => {
      let next = other.managerId;
      while (next && next !== item.id) next = byId(next).managerId;
      return next === item.id;
    }).length,
  });
  return [
    http.get(origin + "/admin/i18n/v1/public/locales", () => HttpResponse.json([])),
    http.get(origin + "/admin/i18n/v1/public/packs/:locale", () =>
      HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
    ),
    http.get(origin + "/admin/users/v1", () => HttpResponse.json([])),
    http.get(origin + "/admin/roles/v1/roles", () => HttpResponse.json({ roles: [role] })),
    http.get(hierarchyUrl + "/levels", () => HttpResponse.json({ items: levels })),
    http.get(hierarchyUrl + "/tree", ({ request }) => {
      const parent = new URL(request.url).searchParams.get("parentId");
      return HttpResponse.json({
        items: all()
          .filter((item) => item.managerId === parent && item.status === "active")
          .map(node),
      });
    }),
    http.get(hierarchyUrl + "/path/:id", ({ params }) => {
      const items = [byId(params.id)];
      while (items[0]!.managerId) items.unshift(byId(items[0]!.managerId));
      return HttpResponse.json({ items });
    }),
    http.get(employeesUrl, ({ request }) => {
      const search = (new URL(request.url).searchParams.get("search") ?? "").toLowerCase();
      return HttpResponse.json({
        items: all().filter((item) =>
          `${item.employeeCode} ${item.fullName}`.toLowerCase().includes(search),
        ),
        nextCursor: null,
      });
    }),
    http.get(employeesUrl + "/:id", ({ params }) => HttpResponse.json(byId(params.id))),
    http.get(employeesUrl + "/:id/history", () =>
      HttpResponse.json({ items: [], nextCursor: null }),
    ),
  ];
}

export async function writeOf(request: Request): Promise<Write> {
  return {
    method: request.method,
    path: new URL(request.url).pathname,
    body: (await request.json()) as Record<string, unknown>,
  };
}

export function open(path: string, permissions: readonly string[] = allPermissions) {
  return {
    me: http.get(origin + "/admin/auth/v1/me", () =>
      HttpResponse.json({
        id: uuid(999),
        email: "staff@backoffice.example",
        name: "Fictional Staff",
        role: "officer",
        permissions: permissions.map((permission) => ({ permission, scopes: null })),
        mustChange: false,
      }),
    ),
    render: () =>
      render(
        <Provider store={createAdminStore(origin)}>
          <MemoryRouter initialEntries={[path]}>
            <App adminApiUrl={origin} />
          </MemoryRouter>
        </Provider>,
      ),
  };
}

export const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
export const click = (testId: string) => fireEvent.click(screen.getByTestId(testId));
export const gone = (testId: string) =>
  waitFor(() => expect(screen.queryByTestId(testId)).toBeNull());

export async function pick(testId: string, term: string, name: string) {
  const input = screen.getByTestId(testId);
  fireEvent.focus(input);
  fireEvent.mouseDown(input);
  fireEvent.change(input, { target: { value: term } });
  fireEvent.click(await screen.findByRole("option", { name: new RegExp(name) }, { timeout: 3000 }));
}

export async function choose(testId: string, option: string) {
  fireEvent.mouseDown(screen.getByTestId(testId));
  fireEvent.click(await screen.findByTestId(option));
}
