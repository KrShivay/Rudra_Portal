import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { setLanguage } from "@rd/ui";
import { click, handlers, open, people, type, uuid } from "./sales-fixture";
import { fieldMessage, overdueErrors, salesErrorsHindi } from "../src/sales/messages";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  setLanguage("en");
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const url = "https://admin.local/admin/overdue/v1";
const prefix = "admin-overdue-import-";
const csv = "loan_id,customer_name\r\nL1,Private Name\r\n";
const digest = "b".repeat(64);
const reason = "Daily list";
const counts = {
  asOfDate: "2026-12-20",
  isCorrection: true,
  totalRows: 3,
  addedCount: 1,
  updatedCount: 2,
  unchangedCount: 0,
  removedCount: 4,
  digest,
};
const preview = {
  ...counts,
  requiresConfirm: false,
  valid: true,
  validRows: 3,
  errorRows: 0,
  totalErrors: 0,
  errorsTruncated: false,
  errors: [],
  totalWarnings: 1,
  warningsTruncated: false,
  warnings: [{ row: 2, column: "agent_code", code: "WARNING_UNKNOWN_AGENT_CODE" }],
};
const batch = {
  ...counts,
  id: uuid(1),
  reason,
  uploadedBy: null,
  warningCount: 1,
  createdAt: "2026-12-20T20:00:00Z",
};

function start(extra: Parameters<typeof server.use> = [], manage = true, path = "/overdue") {
  const page = open(
    path,
    manage ? ["admin.overdue.read", "admin.overdue.manage"] : ["admin.overdue.read"],
  );
  server.use(
    ...extra,
    page.me,
    ...handlers(people),
    http.get(url + "/batches", () => HttpResponse.json({ items: [], nextCursor: null })),
    http.post(url + "/import/preview", () => HttpResponse.json(preview)),
  );
  page.render();
}
async function choose(content = csv) {
  const input = await screen.findByTestId(prefix + "file");
  const file = new File([content], "loans.csv", { type: "text/csv" });
  const read = vi.fn(async () => content);
  Object.defineProperty(file, "text", { value: read });
  fireEvent.change(input, { target: { files: [file] } });
  return read;
}
async function inspect() {
  click(prefix + "preview");
  await screen.findByTestId(prefix + "preview-result");
}
async function submit() {
  await choose();
  await inspect();
  type(prefix + "reason", reason);
  click(prefix + "commit");
}

it("downloads a template, previews without exposing values, focuses the reason and commits once after confirmation", async () => {
  const writes: unknown[] = [];
  const download = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => undefined);
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:template");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  start([
    http.get(url + "/import/template", () =>
      HttpResponse.text("loan_id,customer_name\n", { headers: { "Content-Type": "text/csv" } }),
    ),
    http.post(url + "/import/preview", async ({ request }) => {
      writes.push(await request.json());
      return HttpResponse.json({ ...preview, requiresConfirm: true });
    }),
    http.post(url + "/import/commit", async ({ request }) => {
      writes.push(await request.json());
      return HttpResponse.json(batch);
    }),
    http.get(url + "/batches", () =>
      HttpResponse.json({ items: writes.length === 2 ? [batch] : [], nextCursor: null }),
    ),
  ]);
  fireEvent.click(await screen.findByTestId(prefix + "template"));
  await waitFor(() => expect(download).toHaveBeenCalledOnce());
  await waitFor(() => expect(screen.getByTestId(prefix + "file")).toBeEnabled());
  const read = await choose();
  await inspect();
  expect(screen.getByTestId(prefix + "counts")).toHaveTextContent(
    "2026-12-20 · Correction · Added: 1 · Updated: 2 · Unchanged: 0 · Removed: 4",
  );
  expect(screen.getByTestId(prefix + "warning-row-0")).toHaveTextContent("Agent code");
  expect(screen.queryByText(/Private Name/)).toBeNull();
  expect(screen.getByTestId(prefix + "commit")).toBeDisabled();
  expect(screen.getByLabelText(/4 loans/)).not.toBeChecked();
  click(prefix + "confirm");
  click(prefix + "commit");
  expect(screen.getByTestId(prefix + "reason")).toHaveFocus();
  type(prefix + "reason", " " + reason + " ");
  click(prefix + "commit");
  click(prefix + "commit");
  await screen.findByTestId(prefix + "success");
  await screen.findByTestId("admin-overdue-row-0");
  expect(read).toHaveBeenCalledOnce();
  expect(writes).toEqual([{ csv }, { csv, reason, digest, confirm: true }]);
});

it("shows separate capped errors and warnings in Hindi", async () => {
  setLanguage("hi");
  start([
    http.post(url + "/import/preview", () =>
      HttpResponse.json({
        ...preview,
        valid: false,
        errorRows: 1,
        totalErrors: 501,
        errorsTruncated: true,
        errors: [{ row: 3, column: "loan_id", code: "FIELD_OVERDUE_DUPLICATE_LOAN_ID" }],
        warningsTruncated: true,
        totalWarnings: 502,
      }),
    ),
  ]);
  await choose();
  await inspect();
  expect(screen.getByTestId(prefix + "error-row-0")).toHaveTextContent("3loan_idइस फ़ाइल");
  expect(screen.getByTestId(prefix + "warning-row-0")).toHaveTextContent("2agent_codeएजेंट कोड");
  expect(screen.getByTestId(prefix + "error-count")).toHaveTextContent("501");
  expect(screen.getByTestId(prefix + "warning-count")).toHaveTextContent("502");
  expect(screen.queryByTestId(prefix + "commit")).toBeNull();
});

it("keeps the exact request after a lost answer", async () => {
  const writes: unknown[] = [];
  start([
    http.post(url + "/import/commit", async ({ request }) => {
      writes.push(await request.json());
      return writes.length === 1 ? HttpResponse.error() : HttpResponse.json(batch);
    }),
  ]);
  await submit();
  await screen.findByTestId(prefix + "unknown");
  expect(screen.getByTestId(prefix + "reason")).toHaveValue(reason);
  expect(screen.queryByTestId("admin-outcome-dialog")).toBeNull();
  click(prefix + "commit");
  await screen.findByTestId(prefix + "success");
  expect(writes).toEqual([
    { csv, digest, reason },
    { csv, digest, reason },
  ]);
});

it.each([
  ["CONFLICT", /Another upload/],
  ["FIELD_DIGEST_MISMATCH", /does not match/],
  ["FIELD_OVERDUE_OLDER_AS_OF_DATE", /last committed/],
  ["FIELD_OVERDUE_CONFIRM_REQUIRED", /list changed/],
  ["FIELD_IMPORT_VALIDATION_FAILED", /no longer passes/],
] as const)("requires a fresh preview for %s", async (code, message) => {
  start([
    http.post(url + "/import/commit", () =>
      HttpResponse.json(
        { fieldErrors: { csv: code } },
        { status: code === "CONFLICT" ? 409 : 422 },
      ),
    ),
  ]);
  await submit();
  expect(await screen.findByTestId(prefix + "error")).toHaveTextContent(message);
  expect(screen.queryByTestId(prefix + "commit")).toBeNull();
  await inspect();
  expect(screen.getByTestId(prefix + "commit")).toBeEnabled();
});

it("clears the preview and reason on replacement and blocks older dates", async () => {
  start();
  await choose();
  await inspect();
  type(prefix + "reason", reason);
  await choose(csv + "x");
  expect(screen.queryByTestId(prefix + "preview-result")).toBeNull();
  expect(screen.queryByTestId(prefix + "commit")).toBeNull();
  server.use(
    http.post(url + "/import/preview", () =>
      HttpResponse.json({ ...preview, olderAsOfDate: true, valid: false }),
    ),
  );
  await inspect();
  expect(screen.getByTestId(prefix + "preview-status")).toHaveTextContent("last committed");
  expect(screen.queryByTestId(prefix + "commit")).toBeNull();
});

it("opens the permitted page read-only, retries, pages by cursor and loads details in IST", async () => {
  let attempts = 0;
  let details = 0;
  start(
    [
      http.get(url + "/batches", ({ request }) => {
        if (++attempts === 1) return HttpResponse.error();
        const next = new URL(request.url).searchParams.get("cursor") === "second";
        return HttpResponse.json({
          items: [next ? { ...batch, id: uuid(2), asOfDate: "2026-12-19" } : batch],
          nextCursor: next ? null : "second",
        });
      }),
      http.get(url + "/batches/" + uuid(2), () =>
        ++details === 1
          ? HttpResponse.error()
          : HttpResponse.json({ ...batch, id: uuid(2), reason: "Second upload" }),
      ),
    ],
    false,
    "/",
  );
  fireEvent.click(await screen.findByTestId("admin-overdue-batches-retry"));
  await screen.findByTestId("admin-overdue-row-0");
  expect(screen.queryByTestId("admin-overdue-import")).toBeNull();
  click("admin-overdue-pagination-next");
  expect(await screen.findByTestId("admin-overdue-row-0")).toHaveTextContent("2026-12-19");
  click("admin-overdue-details-0");
  fireEvent.click(await screen.findByTestId("admin-overdue-detail-retry"));
  await waitFor(() =>
    expect(screen.getByTestId("admin-overdue-detail")).toHaveTextContent("Second upload"),
  );
  expect(screen.getByTestId("admin-overdue-detail")).toHaveTextContent("IST");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  click("admin-overdue-pagination-previous");
  await waitFor(() =>
    expect(screen.getByTestId("admin-overdue-row-0")).toHaveTextContent("2026-12-20"),
  );
});

it("translates every overdue field and warning code in both languages", () => {
  const source = ["import", "repository"]
    .map((file) =>
      readFileSync(
        new URL("../../api/src/modules/overdue/" + file + ".ts", import.meta.url),
        "utf8",
      ),
    )
    .join("\n");
  const codes = new Set(
    [...source.matchAll(/"((?:FIELD_|WARNING_)[A-Z_]+)"/g)].map((match) => match[1]!),
  );
  expect(codes).toContain("WARNING_UNKNOWN_AGENT_CODE");
  for (const code of codes) {
    expect(overdueErrors[code]?.en ?? fieldMessage(code), code).not.toBe(fieldMessage("UNKNOWN"));
    expect(overdueErrors[code]?.hi ?? fieldMessage(code, salesErrorsHindi), code).not.toBe(
      fieldMessage("UNKNOWN", salesErrorsHindi),
    );
  }
});

it("keeps the upload out of reach without read permission", async () => {
  const page = open("/overdue", ["admin.employees.read", "admin.overdue.manage"]);
  server.use(page.me, ...handlers(people));
  page.render();
  await screen.findByTestId("admin-employee-row-" + uuid(1));
  expect(screen.queryByTestId("admin-overdue")).toBeNull();
  expect(screen.queryByRole("link", { name: "Loan overdue" })).toBeNull();
});

it("states both limits and rejects too many rows before preview", async () => {
  start();
  await screen.findByTestId("admin-overdue-batches-empty");
  expect(screen.getByTestId("admin-overdue-import")).toHaveTextContent("5,000 rows and 4 MB");
  await choose("loan_id\n" + "row\n".repeat(5001));
  click(prefix + "preview");
  expect(await screen.findByTestId(prefix + "error")).toHaveTextContent("5,000 loans");
  expect(screen.queryByTestId(prefix + "commit")).toBeNull();
});
