import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  allPermissions,
  click,
  employeesUrl,
  gone,
  handlers,
  hierarchyUrl,
  levels,
  open,
  people,
  pick,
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

function start(permissions = allPermissions, ...extra: Parameters<typeof server.use>) {
  const page = open("/hierarchy", permissions);
  server.use(...extra, page.me, ...handlers(() => staff));
  page.render();
}

const node = (n: number) => screen.findByTestId(`admin-tree-node-${uuid(n)}`);
const expand = async (n: number) =>
  fireEvent.click(await screen.findByTestId(`admin-tree-toggle-${uuid(n)}`));

function moves(writes: Write[], loop = false) {
  return http.post(employeesUrl + "/:id/move", async ({ request }) => {
    writes.push(await writeOf(request));
    return loop && writes.length === 1
      ? HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            invalidFields: ["managerId"],
            fieldErrors: { managerId: "FIELD_HIERARCHY_LOOP" },
          },
          { status: 422 },
        )
      : HttpResponse.json(staff[2]);
  });
}

async function confirmMove(writes: Write[], managerId: string, count = 1) {
  await screen.findByTestId("admin-employee-move-current");
  type("admin-employee-move-reason", "Team change");
  click("admin-employee-move-dialog-submit");
  await waitFor(() => expect(writes).toHaveLength(count));
  expect(writes.at(-1)!.body).toEqual({ managerId, expectedVersion: 4, reason: "Team change" });
}

it("loads the tree step by step and moves by drag and drop", async () => {
  const writes: Write[] = [];
  start(allPermissions, moves(writes));
  expect(await node(1)).toHaveTextContent("Direct: 2 · Total: 3");
  expect(screen.queryByTestId(`admin-tree-node-${uuid(2)}`)).toBeNull();
  await expand(1);
  await node(2);
  await expand(2);
  const moved = await node(3);
  const data = { setData: () => undefined };
  fireEvent.dragStart(moved, { dataTransfer: data });
  fireEvent.drop(await node(4), { dataTransfer: data });
  expect(await screen.findByTestId("admin-employee-move-manager")).toHaveValue("E4 · Dev Zonal");
  await confirmMove(writes, uuid(4));
  await gone("admin-employee-move-dialog");
  expect(writes[0]!.path).toBe(`/admin/employees/v1/${uuid(3)}/move`);
});

it("moves by keyboard controls and shows a loop error in the dialog", async () => {
  const writes: Write[] = [];
  start(allPermissions, moves(writes, true));
  await expand(1);
  fireEvent.click(await screen.findByTestId(`admin-tree-pick-${uuid(2)}`));
  expect(screen.getByTestId("admin-tree-picked")).toHaveTextContent("Bala Zonal picked up");
  fireEvent.keyDown(screen.getByTestId("admin-organisation"), { key: "Escape" });
  expect(screen.queryByTestId(`admin-tree-drop-${uuid(4)}`)).toBeNull();
  click(`admin-tree-pick-${uuid(2)}`);
  expect(screen.getByTestId(`admin-tree-drop-${uuid(4)}`)).toHaveAccessibleName(
    "Move Bala Zonal under Dev Zonal",
  );
  click(`admin-tree-drop-${uuid(4)}`);
  await confirmMove(writes, uuid(4));
  expect(await screen.findByTestId("admin-employee-move-manager-error")).toHaveTextContent(
    "make a loop",
  );
  expect(screen.getByTestId("admin-employee-move-reason")).toHaveValue("Team change");
  click("admin-employee-move-dialog-cancel");

  click(`admin-tree-move-${uuid(2)}`);
  await screen.findByTestId("admin-employee-move-current");
  await pick("admin-employee-move-manager", "Dev", "Dev Zonal");
  await confirmMove(writes, uuid(4), 2);
  await gone("admin-employee-move-dialog");
});

it("shows the path of a searched employee and adds and removes tail mappings", async () => {
  const writes: Write[] = [];
  let mapped = false;
  const mapping = {
    id: uuid(60),
    viewerEmployeeId: uuid(3),
    targetEmployeeId: uuid(4),
    status: "active",
    reason: "Cover",
    createdAt: "2026-12-02T00:00:00.000Z",
    removedAt: null,
    peerCode: "E4",
    peerName: "Dev Zonal",
    peerMobileMasked: "******3210",
    peerStatus: "active",
  };
  start(
    allPermissions,
    http.get(hierarchyUrl + "/tail-mappings/:id", () =>
      HttpResponse.json({ asViewer: mapped ? [mapping] : [], asTarget: [] }),
    ),
    http.post(hierarchyUrl + "/tail-mappings", async ({ request }) => {
      writes.push(await writeOf(request));
      mapped = true;
      return HttpResponse.json(mapping, { status: 201 });
    }),
    http.post(hierarchyUrl + "/tail-mappings/:id/remove", async ({ request }) => {
      writes.push(await writeOf(request));
      mapped = false;
      return HttpResponse.json(mapping);
    }),
  );
  await node(1);
  await pick("admin-tree-search", "Chand", "Chand Field");
  const path = await screen.findByTestId("admin-tree-path");
  expect(path).toHaveTextContent("Asha Top");
  expect(path).toHaveTextContent("Bala Zonal");
  // The tree opens down to the person who was searched for.
  await node(3);

  fireEvent.click(await screen.findByTestId("admin-tail-add"));
  await pick("admin-tail-other", "Dev", "Dev Zonal");
  type("admin-tail-reason", "Cover");
  click("admin-tail-dialog-submit");
  await gone("admin-tail-dialog");
  expect(writes[0]!.body).toEqual({
    viewerEmployeeId: uuid(3),
    targetEmployeeId: uuid(4),
    reason: "Cover",
  });
  const viewer = await screen.findByTestId("admin-tail-viewer");
  fireEvent.click(await within(viewer).findByTestId(`admin-tail-remove-${uuid(60)}`));
  type("admin-tail-remove-reason", "Cover ended");
  click("admin-tail-remove-dialog-submit");
  await gone("admin-tail-remove-dialog");
  expect(writes[1]).toMatchObject({
    path: `/admin/hierarchy/v1/tail-mappings/${uuid(60)}/remove`,
    body: { reason: "Cover ended" },
  });
  await gone(`admin-tail-row-${uuid(60)}`);
});

it("saves a new level order in one request and names the employees when refused", async () => {
  const writes: Write[] = [];
  start(
    allPermissions,
    http.post(hierarchyUrl + "/levels/reorder", async ({ request }) => {
      writes.push(await writeOf(request));
      return HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          detail: "Cannot reorder levels: 1 active employee(s) affected: E3",
          invalidFields: ["items"],
          fieldErrors: { items: "FIELD_LEVEL_EMPLOYEES_INVALID" },
        },
        { status: 422 },
      );
    }),
  );
  await screen.findByTestId(`admin-level-row-${levels[0]!.id}`);
  expect(screen.queryByTestId("admin-level-order-save")).toBeNull();
  click(`admin-level-up-${levels[2]!.id}`);
  // Drag the top level to the end.
  const data = { setData: () => undefined };
  fireEvent.dragStart(screen.getByTestId(`admin-level-row-${levels[0]!.id}`), {
    dataTransfer: data,
  });
  fireEvent.drop(screen.getByTestId(`admin-level-row-${levels[1]!.id}`), { dataTransfer: data });
  click("admin-level-order-save");
  type("admin-level-order-reason", "New structure");
  click("admin-level-order-dialog-submit");
  expect(await screen.findByTestId("admin-level-order-dialog-detail")).toHaveTextContent(
    "affected: E3",
  );
  expect(writes).toHaveLength(1);
  expect(writes[0]!.body).toEqual({
    items: [levels[2]!, levels[1]!, levels[0]!].map((item) => ({
      id: item.id,
      expectedVersion: 1,
    })),
    reason: "New structure",
  });
});

it("adds, edits and retires levels", async () => {
  const writes: Write[] = [];
  const record = async ({ request }: { request: Request }) => {
    writes.push(await writeOf(request));
    return request.url.endsWith("/retire")
      ? HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            detail:
              "Cannot retire level while active employees use it: 1 active employee(s) affected: E3",
            invalidFields: ["id"],
            fieldErrors: { id: "FIELD_LEVEL_IN_USE" },
          },
          { status: 422 },
        )
      : HttpResponse.json(levels[1]);
  };
  start(
    allPermissions,
    http.post(hierarchyUrl + "/levels", record),
    http.patch(hierarchyUrl + "/levels/:id", record),
    http.post(hierarchyUrl + "/levels/:id/retire", record),
  );
  fireEvent.click(await screen.findByTestId("admin-level-add"));
  type("admin-level-label", "State Head");
  click("admin-level-requiresState");
  type("admin-level-reason", "New level");
  click("admin-level-dialog-submit");
  await gone("admin-level-dialog");
  expect(writes[0]!.body).toEqual({
    label: "State Head",
    requiresZone: true,
    requiresState: true,
    reason: "New level",
  });
  click(`admin-level-edit-${levels[1]!.id}`);
  type("admin-level-label", "Region Head");
  type("admin-level-reason", "Renamed");
  click("admin-level-dialog-submit");
  await gone("admin-level-dialog");
  expect(writes[1]!.body).toEqual({
    label: "Region Head",
    expectedVersion: 1,
    reason: "Renamed",
  });
  expect(screen.queryByTestId(`admin-level-retire-${levels[0]!.id}`)).toBeNull();
  click(`admin-level-retire-${levels[2]!.id}`);
  type("admin-level-retire-reason", "Not used");
  click("admin-level-retire-dialog-submit");
  expect(await screen.findByTestId("admin-level-retire-dialog-detail")).toHaveTextContent(
    "affected: E3",
  );
});

it("shows no write actions to a read-only user", async () => {
  start(
    ["admin.hierarchy.read", "admin.employees.read"],
    http.get(hierarchyUrl + "/tail-mappings/:id", () =>
      HttpResponse.json({ asViewer: [], asTarget: [] }),
    ),
  );
  fireEvent.click(await screen.findByTestId(`admin-tree-choose-${uuid(1)}`));
  await screen.findByTestId("admin-tail-viewer");
  await screen.findByTestId(`admin-level-row-${levels[0]!.id}`);
  expect((await node(1)).getAttribute("draggable")).toBe("false");
  for (const id of [
    "admin-level-add",
    `admin-level-edit-${levels[1]!.id}`,
    `admin-level-up-${levels[1]!.id}`,
    `admin-tree-move-${uuid(1)}`,
    `admin-tree-pick-${uuid(1)}`,
    "admin-tail-add",
  ])
    expect(screen.queryByTestId(id)).toBeNull();
});
