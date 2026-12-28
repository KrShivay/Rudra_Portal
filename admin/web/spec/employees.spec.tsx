import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  allPermissions,
  choose,
  click,
  employeesUrl,
  gone,
  handlers,
  levels,
  open,
  people,
  pick,
  role,
  type,
  uuid,
  writeOf,
  type Person,
  type Write,
} from "./sales-fixture";

let staff: Person[] = people();
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  staff = people();
});
afterAll(() => server.close());

function start(
  path: string,
  permissions = allPermissions,
  ...extra: Parameters<typeof server.use>
) {
  const page = open(path, permissions);
  server.use(...extra, page.me, ...handlers(() => staff));
  page.render();
}

it("filters on the server and pages with the cursor", async () => {
  const seen: URLSearchParams[] = [];
  start(
    "/employees",
    allPermissions,
    http.get(employeesUrl, ({ request }) => {
      const query = new URL(request.url).searchParams;
      seen.push(query);
      return HttpResponse.json({
        items: [staff[query.get("cursor") ? 1 : 0]],
        nextCursor: query.get("cursor") ? null : "next-1",
      });
    }),
  );
  expect(await screen.findByTestId(`admin-employee-row-${uuid(1)}`)).toHaveTextContent(
    "******3210",
  );
  expect(screen.getByText(/mobile number matches only when all of it/)).toBeInTheDocument();
  click("admin-employees-pagination-next");
  await screen.findByTestId(`admin-employee-row-${uuid(2)}`);
  expect(seen.at(-1)!.get("cursor")).toBe("next-1");

  await choose("admin-employees-status", "admin-employees-status-option-inactive");
  await waitFor(() => expect(seen.at(-1)!.get("status")).toBe("inactive"));
  expect(seen.at(-1)!.has("cursor")).toBe(false);
  await choose("admin-employees-level", `admin-employees-level-option-${levels[1]!.id}`);
  await choose("admin-employees-zone", "admin-employees-zone-option-West");
  type("admin-employees-search", "Asha");
  await waitFor(() => expect(seen.at(-1)!.get("search")).toBe("Asha"));
  expect(Object.fromEntries(seen.at(-1)!)).toEqual({
    search: "Asha",
    status: "inactive",
    levelId: levels[1]!.id,
    zone: "West",
    limit: "25",
  });
});

async function fillNew() {
  fireEvent.click(await screen.findByTestId("admin-employee-add"));
  type("admin-employee-employeeCode", "E9");
  type("admin-employee-fullName", "Esha New");
  type("admin-employee-mobile", "9000000009");
  type("admin-employee-email", "esha@example.com");
  await choose("admin-employee-levelId", `admin-employee-levelId-option-${levels[2]!.id}`);
  await choose("admin-employee-roleId", `admin-employee-roleId-option-${role.id}`);
  await pick("admin-employee-manager", "Dev", "Dev Zonal");
  type("admin-employee-dateOfJoining", "2026-12-20");
  type("admin-employee-workAddress", "2 Side Road");
  type("admin-employee-workCity", "Delhi");
  type("admin-employee-workPincode", "110002");
  type("admin-employee-reason", "New joiner");
}

it("marks every missing field at once, then shows each server field error", async () => {
  const writes: Write[] = [];
  start(
    "/employees",
    allPermissions,
    http.post(employeesUrl, async ({ request }) => {
      writes.push(await writeOf(request));
      return writes.length === 1
        ? HttpResponse.json(
            {
              code: "VALIDATION_ERROR",
              invalidFields: ["mobile", "managerId"],
              fieldErrors: {
                mobile: "FIELD_MOBILE_EXISTS",
                managerId: "FIELD_MANAGER_LEVEL_INVALID",
              },
            },
            { status: 422 },
          )
        : HttpResponse.json(staff[0], { status: 201 });
    }),
  );
  fireEvent.click(await screen.findByTestId("admin-employee-add"));
  click("admin-employee-dialog-submit");
  for (const name of ["employeeCode", "fullName", "mobile", "levelId", "workPincode", "reason"])
    expect(await screen.findByTestId(`admin-employee-dialog-${name}-error`)).toBeInTheDocument();
  expect(writes).toHaveLength(0);
  await waitFor(() => expect(screen.getByTestId("admin-employee-employeeCode")).toHaveFocus());
  click("admin-employee-dialog-cancel");

  await fillNew();
  expect(screen.getByTestId("admin-employee-state")).toBeRequired();
  click("admin-employee-dialog-submit");
  // Zone and state are required at this level.
  expect(await screen.findByTestId("admin-employee-dialog-zone-error")).toBeInTheDocument();
  expect(screen.getByTestId("admin-employee-dialog-state-error")).toBeInTheDocument();
  await choose("admin-employee-zone", "admin-employee-zone-option-North");
  type("admin-employee-state", "Delhi");
  click("admin-employee-dialog-submit");
  expect(await screen.findByTestId("admin-employee-dialog-mobile-error")).toHaveTextContent(
    "Another active employee uses this mobile number.",
  );
  expect(screen.getByTestId("admin-employee-manager-error")).toHaveTextContent("higher level");
  expect(screen.getByTestId("admin-employee-fullName")).toHaveValue("Esha New");
  type("admin-employee-mobile", "9000000010");
  click("admin-employee-dialog-submit");
  await gone("admin-employee-dialog");
  expect(writes[1]!.body).toMatchObject({
    employeeCode: "E9",
    mobile: "9000000010",
    managerId: uuid(4),
    levelId: levels[2]!.id,
    roleId: role.id,
    alternateMobile: null,
    reason: "New joiner",
  });
});

it("keeps what was typed after a conflict and sends only the changed fields", async () => {
  const writes: Write[] = [];
  start(
    `/employees/${uuid(3)}`,
    allPermissions,
    http.patch(employeesUrl + "/:id", async ({ request }) => {
      writes.push(await writeOf(request));
      if (writes.length > 1) return HttpResponse.json(staff[2]);
      staff[2] = { ...staff[2]!, version: 5, workCity: "Noida" };
      return HttpResponse.json({ code: "VERSION_CONFLICT" }, { status: 409 });
    }),
  );
  fireEvent.click(await screen.findByTestId("admin-employee-edit"));
  expect(screen.getByTestId("admin-employee-employeeCode")).toHaveAttribute("readonly");
  await waitFor(() =>
    expect(screen.getByTestId("admin-employee-manager")).toHaveValue("E2 · Bala Zonal"),
  );
  type("admin-employee-fullName", "Chand Kumar");
  type("admin-employee-reason", "Name corrected");
  click("admin-employee-dialog-submit");
  expect(await screen.findByTestId("admin-employee-dialog-error")).toHaveTextContent(
    "Someone else changed this record",
  );
  expect(screen.queryByTestId("admin-outcome-dialog")).toBeNull();
  click("admin-employee-dialog-reload");
  await screen.findByTestId("admin-employee-dialog-reloaded");
  expect(screen.getByTestId("admin-employee-fullName")).toHaveValue("Chand Kumar");
  expect(screen.getByTestId("admin-employee-workCity")).toHaveValue("Noida");
  click("admin-employee-dialog-submit");
  await gone("admin-employee-dialog");
  expect(writes[1]!.body).toEqual({
    fullName: "Chand Kumar",
    expectedVersion: 5,
    reason: "Name corrected",
  });
});

it("warns before the top person is deactivated and sends the new owner", async () => {
  const writes: Write[] = [];
  start(
    `/employees/${uuid(1)}`,
    allPermissions,
    http.post(employeesUrl + "/:id/deactivate", async ({ request }) => {
      writes.push(await writeOf(request));
      return HttpResponse.json(staff[0]);
    }),
  );
  fireEvent.click(await screen.findByTestId("admin-employee-deactivate"));
  expect(await screen.findByTestId("admin-employee-deactivate-top")).toHaveTextContent(
    "new owner will take over the top position",
  );
  click("admin-employee-deactivate-dialog-submit");
  expect(await screen.findByTestId("admin-employee-deactivate-owner-error")).toBeInTheDocument();
  expect(writes).toHaveLength(0);
  type("admin-employee-deactivate-date", "2026-12-31");
  await pick("admin-employee-deactivate-owner", "Bala", "Bala Zonal");
  type("admin-employee-deactivate-reason", "Resigned");
  click("admin-employee-deactivate-dialog-submit");
  await gone("admin-employee-deactivate-dialog");
  expect(writes[0]!.body).toEqual({
    lastWorkingDate: "2026-12-31",
    newOwnerId: uuid(2),
    expectedVersion: 4,
    reason: "Resigned",
  });
});

it("shows readable history and reactivates an inactive employee", async () => {
  const writes: Write[] = [];
  staff[2] = { ...staff[2]!, status: "inactive" };
  start(
    `/employees/${uuid(3)}`,
    allPermissions,
    http.get(employeesUrl + "/:id/history", () =>
      HttpResponse.json({
        items: [
          {
            id: uuid(50),
            employeeId: uuid(3),
            kind: "move",
            changes: {
              managerId: { old: uuid(4), new: uuid(2) },
              levelId: { old: levels[1]!.id, new: levels[2]!.id },
              roleId: { old: null, new: role.id },
            },
            actorId: null,
            reason: "Team change",
            requestId: null,
            createdAt: "2026-12-02T00:00:00.000Z",
          },
        ],
        nextCursor: null,
      }),
    ),
    http.post(employeesUrl + "/:id/reactivate", async ({ request }) => {
      writes.push(await writeOf(request));
      return HttpResponse.json(staff[2]);
    }),
  );
  const row = await screen.findByTestId(`admin-employee-history-row-${uuid(50)}`);
  await waitFor(() => expect(row).toHaveTextContent("E4 · Dev Zonal → E2 · Bala Zonal"));
  expect(row).toHaveTextContent("Zonal Head → Executive");
  expect(row).toHaveTextContent("Sales staff");
  expect(screen.queryByTestId("admin-employee-move")).toBeNull();
  click("admin-employee-reactivate");
  await screen.findByText(/can work and sign in again/);
  type("admin-employee-reactivate-reason", "Came back");
  click("admin-employee-reactivate-dialog-submit");
  await gone("admin-employee-reactivate-dialog");
  expect(writes[0]!.body).toEqual({ expectedVersion: 4, reason: "Came back" });
});

it("shows no write actions to a read-only user", async () => {
  staff[2] = { ...staff[2]!, mobile: null };
  start(`/employees/${uuid(3)}`, ["admin.employees.read"]);
  expect(await screen.findByTestId("admin-employee-fields")).toHaveTextContent("******3210");
  for (const id of ["edit", "move", "deactivate", "reactivate"])
    expect(screen.queryByTestId(`admin-employee-${id}`)).toBeNull();
  click("admin-employee-back");
  await screen.findByTestId(`admin-employee-row-${uuid(3)}`);
  expect(screen.queryByTestId("admin-employee-add")).toBeNull();
});
