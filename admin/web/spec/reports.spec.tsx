import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import { setLanguage } from "@rd/ui";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  click,
  gone,
  handlers,
  open,
  people,
  pick,
  type,
  uuid,
  writeOf,
  type Write,
} from "./sales-fixture";
import { parseValue, reorder, type Version, type Detail } from "../src/sales/reports/model";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  setLanguage("en");
  vi.restoreAllMocks();
});
afterAll(() => server.close());
const base = "https://admin.local/admin/report-config/v1";
const reports = base + "/reports";
const url = "/reports/" + uuid(4);
const read = "admin.report-config.read";
const manage = "admin.report-config.manage";
const label = (en: string) => ({ en, hi: "हिंदी " + en });
const column = (key: string, type = "text", filter: string | null = null) => ({
  key,
  type,
  label: label(key),
  plain: true,
  aggregates: ["count"],
  filter,
});
const options = {
  datasets: [
    {
      key: "sample",
      label: label("Sample"),
      columns: [
        column("title", "text", "text"),
        column("cost", "money", "number"),
        column("state", "text", "select"),
        column("owner", "text", "lookup"),
        column("day", "date"),
      ],
    },
    { key: "other", label: label("Other"), columns: [column("other")] },
  ],
  roles: [
    { id: uuid(1), name: "Allowed", datasets: ["sample"] },
    { id: uuid(2), name: "Denied", datasets: [] },
  ],
};
const createdAt = "2026-12-29T10:00:00Z";
function version(n: number): Version {
  return {
    id: uuid(10 + n),
    versionNo: n,
    nameEn: "Example " + n,
    nameHi: "उदाहरण " + n,
    groupEn: "Group",
    groupHi: "समूह",
    sort: 0,
    createdAt,
    roleIds: [uuid(1)],
    config: {
      dataset: "sample",
      levels: [
        { columns: [{ column: "title" }, { column: "cost", aggregate: "count" }], sort: [] },
        { columns: [{ column: "title" }], sort: [] },
      ],
      filters: [],
      fixedFilters: [],
      date: null,
      output: { table: true, download: false, background: false },
    },
  };
}
const detail = (): Detail => ({
  id: uuid(4),
  status: "active",
  version: 7,
  createdAt,
  updatedAt: createdAt,
  latest: version(2),
  versions: [version(2), version(1)].map((v) => ({ ...v, createdByName: "Author" })),
  publishedVersionId: version(1).id,
});
const find = (name: string) => screen.findByTestId("report-" + name, {}, { timeout: 5000 });
const press = (name: string) => click("report-" + name);
const fill = (name: string, value: string) => type("report-" + name, value);
const value = (name: string) => screen.getByTestId<HTMLInputElement>("report-" + name).value;
const first = "config-levels-0-columns-0-column";
const fixed = "config-fixed-filters-0";
const employee = () => pick("report-employee", "Ash", "Asha");
function start(path = url, permissions = [read, manage], old = version(1)) {
  const view = open(path, permissions);
  let data = detail();
  const writes: Write[] = [];
  server.use(
    view.me,
    ...handlers(people),
    http.get(base + "/options", () => HttpResponse.json(options)),
    http.get(reports, () =>
      HttpResponse.json({
        items: [
          { ...data, publishedVersionNo: 1 },
          { ...data, id: uuid(8), status: "archived" },
        ],
      }),
    ),
    http.get(reports + "/:id", () => HttpResponse.json(data)),
    http.get(reports + "/:id/versions/:vid", () => HttpResponse.json(old)),
    http.post(reports, async ({ request }) => {
      writes.push(await writeOf(request));
      return HttpResponse.json(data, { status: 201 });
    }),
    http.post(reports + "/:id/:action", async ({ request, params }) => {
      const write = await writeOf(request);
      writes.push(write);
      data = { ...data, version: data.version + 1 };
      if (params.action === "publish") data.publishedVersionId = String(write.body.versionId);
      if (params.action === "status") {
        data.status = write.body.status as Detail["status"];
        data.publishedVersionId = null;
      }
      return HttpResponse.json(data);
    }),
  );
  view.render();
  return writes;
}

it("creates a draft once with an exact amount and the chosen outputs, then opens the saved report", async () => {
  const writes = start("/reports/new");
  await find("name-en");
  fill("name-en", "Report");
  fill("name-hi", "रिपोर्ट");
  fill("group-en", "Team");
  fill("group-hi", "टीम");
  fill("config-dataset", "sample");
  expect(screen.getByTestId<HTMLInputElement>("report-role-1").disabled).toBe(true);
  expect(screen.getByText(/Denied/).textContent).toContain("Cannot read");
  press("role-0");
  press("config-levels-0-add-column");
  fill(first, "title");
  press("config-fixed-filters-add");
  fill(fixed + "-column", "cost");
  fill(fixed + "-value-min", "1.15");
  fill("reason", "New setup");
  press("config-output-table");
  press("save");
  expect((await find("config-output-error")).textContent).toContain("Select an output");
  press("config-output-download");
  press("config-output-background");
  press("save");
  press("save");
  await find("versions");
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toMatchObject({
    nameEn: "Report",
    reason: "New setup",
    roleIds: [uuid(1)],
    config: {
      dataset: "sample",
      levels: [{ columns: [{ column: "title" }] }],
      fixedFilters: [{ column: "cost", value: { min: 115 } }],
      output: { table: false, download: true, background: true },
    },
  });
});

it("marks the exact column and role group, then preserves typing on a stale save", async () => {
  start();
  const path = reports + "/:id/versions";
  const error = "config-levels-0-columns-1-column";
  server.use(
    http.post(path, () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          fieldErrors: {
            "config.levels[0].columns[1].column": "FIELD_REPORT_UNKNOWN_COLUMN",
            roleIds: "FIELD_REPORT_UNKNOWN_ROLE",
          },
        },
        { status: 422 },
      ),
    ),
  );
  await find("save");
  fill("name-en", "Keep me");
  fill("reason", "Change title");
  press("save");
  expect((await find(error + "-error")).textContent).toContain("Choose a column");
  expect((await find("role-ids-error")).textContent).toContain("active Sales role");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("report-" + error)));
  server.use(
    http.post(path, () => HttpResponse.json({ code: "VERSION_CONFLICT" }, { status: 409 })),
  );
  press("save");
  await find("conflict");
  expect(value("name-en")).toBe("Keep me");
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  press("back");
  expect(confirm).toHaveBeenCalled();
  expect(value("reason")).toBe("Change title");
  confirm.mockReturnValue(true);
  server.use(
    http.get(
      reports + "/:id",
      () => HttpResponse.json({ code: "VALIDATION_ERROR" }, { status: 422 }),
      { once: true },
    ),
  );
  press("reload");
  await find("request-error");
  expect(value("name-en")).toBe("Keep me");
  press("reload");
  await gone("report-conflict");
  await waitFor(() => expect(value("name-en")).toBe("Example 2"));
});

it("asks before clearing columns, filters, dates and inaccessible roles", async () => {
  start();
  await find(first);
  press("config-filters-add");
  fill("config-filters-0-column", "state");
  fill("config-date-column", "day");
  fill("config-dataset", "other");
  press("change-cancel");
  expect(value(first)).toBe("title");
  fill("config-dataset", "other");
  press("change-submit");
  await gone("report-change");
  expect(value("config-dataset")).toBe("other");
  for (const name of [first, "config-filters-0-column", "config-date-mode"])
    expect(screen.queryByTestId("report-" + name)).toBeNull();
  expect(screen.getByTestId<HTMLInputElement>("report-role-0").checked).toBe(false);
});

it("gets fixed choices and scoped lookup values with a preview employee", async () => {
  const writes = start();
  const requests: Write[] = [];
  server.use(
    http.post(base + "/preview/definition", async ({ request }) => {
      requests.push(await writeOf(request));
      return HttpResponse.json({
        filters: [{ key: "state", options: [{ label: "Active", value: "yes" }] }],
      });
    }),
    http.post(base + "/preview/lookup", async ({ request }) => {
      requests.push(await writeOf(request));
      return HttpResponse.json({ items: [{ label: "Sample owner", value: "own" }] });
    }),
  );
  await find("save");
  press("config-fixed-filters-add");
  fill(fixed + "-column", "state");
  await find(fixed + "-value-hint");
  await employee();
  press(fixed + "-value-choices");
  await find(fixed + "-value-option-0");
  press(fixed + "-value-option-0");
  press("config-fixed-filters-add");
  fill("config-fixed-filters-1-column", "owner");
  await pick("report-config-fixed-filters-1-value-lookup", "Sam", "Sample owner");
  fill("reason", "Set defaults");
  press("save");
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(requests[0].body).toMatchObject({
    employeeId: uuid(1),
    config: { filters: [{ column: "state" }] },
  });
  expect(requests[1].body).toMatchObject({ employeeId: uuid(1), filter: "owner", search: "Sam" });
  expect(writes[0].body).toMatchObject({
    expectedVersion: 7,
    config: {
      fixedFilters: [
        { column: "state", value: { values: ["yes"] } },
        { column: "owner", value: { values: ["own"] } },
      ],
    },
  });
});

it("previews edited filters with date errors, pages, sends opaque keys and clears results on employee or setup change", async () => {
  start();
  const runs: Write[] = [];
  const opaque = "opaque /? +";
  server.use(
    http.post(base + "/preview/definition", () =>
      HttpResponse.json({
        levels: [
          { columns: [{ label: "Name", type: "text" }] },
          { columns: [{ label: "Cost", type: "money" }] },
        ],
        filters: [{ key: "title", kind: "text", label: "Title", required: true, options: [] }],
        date: {
          mode: "range",
          required: true,
          label: "Day",
          start: { from: "2026-12-01", to: "2026-12-02" },
        },
      }),
    ),
    http.post(base + "/preview/run", async ({ request }) => {
      const write = await writeOf(request);
      runs.push(write);
      if (runs.length === 1)
        return HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            fieldErrors: {
              "filters.title": "FIELD_REPORT_REQUIRED",
              date: "FIELD_REPORT_TOO_LONG",
            },
          },
          { status: 422 },
        );
      const deep = (write.body.path as string[]).length;
      return HttpResponse.json({
        items: [{ key: deep ? null : opaque, cells: [deep ? "115" : "Example row"] }],
        nextCursor: deep || write.body.cursor ? null : 20,
        capped: false,
      });
    }),
  );
  await find("save");
  await employee();
  fill("language", "hi");
  press("config-filters-add");
  fill("config-filters-0-column", "title");
  fill("config-date-column", "day");
  press("preview-open");
  await find("preview-run");
  press("preview-run");
  await find("filters-title-error");
  await find("date-error");
  fill("filters-title-text", "Example");
  fill("date-to", "2026-12-01");
  press("preview-run");
  await find("preview-more");
  press("preview-more");
  await find("preview-row-1");
  press("preview-drill-0");
  await screen.findByText("₹1.15");
  expect(runs[2].body.cursor).toBe(20);
  expect(runs[3].body).toMatchObject({
    employeeId: uuid(1),
    language: "hi",
    path: [opaque],
    filters: [{ key: "title", value: { text: "Example" } }],
    date: { to: "2026-12-01" },
    config: { filters: [{ column: "title" }] },
  });
  await pick("report-employee", "Bal", "Bala");
  expect(screen.queryByTestId("report-preview-table")).toBeNull();
  press("preview-open");
  await find("preview-run");
  press("preview-run");
  await find("preview-table");
  fill("name-en", "Updated");
  expect(screen.queryByTestId("report-preview-table")).toBeNull();
});

async function confirm(name: string) {
  press(name);
  await find("confirm");
  const text = screen.getByTestId("report-confirm").textContent;
  fill("confirm-reason", "Approved change");
  press("confirm-submit");
  await gone("report-confirm");
  return text;
}

it("publishes a saved version, rolls back, archives and restores unpublished", async () => {
  const writes = start();
  await find("publish");
  expect(await confirm("publish")).toMatch(/v2.*Allowed/);
  expect((await find("version-info-2")).textContent).toContain("Published");
  press("version-1");
  await find("rollback");
  expect(value("name-en")).toBe("Example 1");
  expect(await confirm("rollback")).toMatch(/v1.*Allowed/);
  expect((await find("version-info-1")).textContent).toContain("Published");
  expect(await confirm("archive")).toContain("unpublished");
  expect(await confirm("restore")).toContain("unpublished");
  expect((await find("version-info-1")).textContent).not.toContain("Published");
  expect(writes.map((w) => w.body)).toEqual(
    [
      { versionId: uuid(12) },
      { versionId: uuid(11) },
      { status: "archived" },
      { status: "active" },
    ].map((body, i) => ({ ...body, expectedVersion: i + 7, reason: "Approved change" })),
  );
});

it("copies a previous read-only version into the unsaved editor", async () => {
  start();
  await find("version-1");
  press("version-1");
  await find("copy");
  press("copy");
  await find("dirty");
  expect(value("name-en")).toBe("Example 1");
  await find("save");
});
it("blocks copying and publishing an invalid old version", async () => {
  start(url, [read, manage], { ...version(1), config: null });
  await find("version-1");
  press("version-1");
  await find("invalid");
  for (const name of ["copy", "publish", "rollback", "save"])
    expect(screen.queryByTestId("report-" + name)).toBeNull();
});
it("shows Hindi list states and a read-only editor for readers", async () => {
  setLanguage("hi");
  start("/reports", [read]);
  expect((await find("list")).textContent).toContain("प्रकाशित v1 · नया मसौदा v2");
  expect(screen.queryByTestId("report-new")).toBeNull();
  expect(screen.queryByTestId("report-row-" + uuid(8))).toBeNull();
  press("include-archived");
  await find("row-" + uuid(8));
  press("open-" + uuid(4));
  await find("read-only");
  expect(screen.getByTestId("report-form").hasAttribute("disabled")).toBe(true);
  for (const name of ["save", "archive", "employee", "publish", "preview"])
    expect(screen.queryByTestId("report-" + name)).toBeNull();
});
it("uses integer paise and keeps sorts attached to the moved column", () => {
  const errors = {};
  expect(parseValue({ min: "0.29", max: "90071992547409.91" }, true, "amount", errors)).toEqual({
    min: 29,
    max: Number.MAX_SAFE_INTEGER,
  });
  parseValue({ min: "1.005", max: "90071992547409.92" }, true, "amount", errors);
  expect(Object.keys(errors)).toEqual(["amount.min", "amount.max"]);
  const moved = reorder(
    { columns: [{ column: "a" }, { column: "b" }], sort: [{ index: 0, direction: "asc" }] },
    0,
    1,
  );
  expect(moved.sort[0].index).toBe(1);
  expect(reorder(moved, 1, 0).sort).toEqual([]);
});
