import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { fieldMessage } from "../src/sales/messages";
import {
  allPermissions,
  click,
  employeesUrl,
  handlers,
  open,
  people,
  type,
  uuid,
} from "./sales-fixture";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const path = "/employees/import";
const url = employeesUrl + "/import";
const prefix = "admin-employee-import";
const csv = "employee_id,full_name\nE1,Private Name";
const digest = "a".repeat(64);
const preview = {
  totalRows: 1,
  validRows: 1,
  errorRows: 0,
  tailMappingCount: 0,
  digest,
  valid: true,
  totalErrors: 0,
  errorsTruncated: false,
  errors: [],
};

function start(
  extra: Parameters<typeof server.use> = [],
  route = path,
  permissions = allPermissions,
) {
  const page = open(route, permissions);
  server.use(...extra, page.me, ...handlers(people));
  page.render();
}

async function chooseFile(content = csv, size?: number) {
  const input = await screen.findByTestId(prefix + "-file");
  const file = new File([content], "employees.csv", { type: "text/csv" });
  Object.defineProperty(file, "text", { value: async () => content });
  if (size !== undefined) Object.defineProperty(file, "size", { value: size });
  fireEvent.change(input, { target: { files: [file] } });
}

async function checkFile() {
  click(prefix + "-preview");
  await screen.findByTestId(prefix + "-preview-result");
}

it("downloads the template, previews, checks the reason and commits the same CSV once", async () => {
  const writes: unknown[] = [];
  const download = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => undefined);
  const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:template");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  start(
    [
      http.get(url + "/template", () =>
        HttpResponse.text("employee_id,full_name\n", { headers: { "Content-Type": "text/csv" } }),
      ),
      http.post(url + "/preview", async ({ request }) => {
        writes.push(await request.json());
        return HttpResponse.json(preview);
      }),
      http.post(url + "/commit", async ({ request }) => {
        writes.push(await request.json());
        return HttpResponse.json({ createdCount: 1, digest, tailMappingCount: 0 });
      }),
    ],
    "/employees",
  );
  fireEvent.click(await screen.findByTestId(prefix + "-link"));
  fireEvent.click(await screen.findByTestId(prefix + "-template"));
  await waitFor(() => expect(download).toHaveBeenCalledOnce());
  expect(create).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.getByTestId(prefix + "-file")).toBeEnabled());
  await chooseFile();
  await checkFile();
  expect(screen.getByTestId(prefix + "-counts")).toHaveTextContent("Rows: 1");
  click(prefix + "-commit");
  expect(screen.getByTestId(prefix + "-reason")).toHaveFocus();
  expect(writes).toEqual([{ csv }]);
  type(prefix + "-reason", "New team");
  click(prefix + "-commit");
  click(prefix + "-commit");
  expect(await screen.findByTestId(prefix + "-success")).toHaveTextContent("1 employees imported");
  expect(writes).toEqual([{ csv }, { csv, digest, reason: "New team" }]);
  click(prefix + "-success-link");
  await screen.findByTestId(`admin-employee-row-${uuid(1)}`);
});

it.each([false, true])("shows safe row errors and blocks commit (capped=%s)", async (capped) => {
  start([
    http.post(url + "/preview", () =>
      HttpResponse.json({
        ...preview,
        valid: false,
        validRows: 0,
        errorRows: 1,
        totalErrors: capped ? 501 : 1,
        errorsTruncated: capped,
        errors: [{ row: 2, column: "full_name", code: "FIELD_TOO_LONG", value: "Private Name" }],
      }),
    ),
  ]);
  await chooseFile();
  await checkFile();
  expect(screen.getByTestId(prefix + "-error-row-0")).toHaveTextContent(
    "2full_nameThis value is too long.",
  );
  expect(screen.getByTestId(prefix + "-error-count")).toHaveTextContent(
    capped ? "Showing 1 of 501 errors" : "1 errors",
  );
  expect(screen.queryByText("Private Name")).toBeNull();
  expect(screen.getByTestId(prefix + "-commit")).toBeDisabled();
});

it("clears the preview when the file changes", async () => {
  start([http.post(url + "/preview", () => HttpResponse.json(preview))]);
  await chooseFile();
  await checkFile();
  expect(screen.getByTestId(prefix + "-commit")).toBeEnabled();
  await chooseFile(csv + " updated");
  expect(screen.queryByTestId(prefix + "-preview-result")).toBeNull();
  expect(screen.getByTestId(prefix + "-commit")).toBeDisabled();
});

it.each([
  ["lost reply", () => HttpResponse.error(), /result is unknown/],
  [
    "wrong digest",
    () =>
      HttpResponse.json(
        { code: "VALIDATION_ERROR", fieldErrors: { digest: "FIELD_DIGEST_MISMATCH" } },
        { status: 422 },
      ),
    /Preview the file again/,
  ],
  [
    "conflict",
    () => HttpResponse.json({ code: "VERSION_CONFLICT" }, { status: 409 }),
    /Preview the file again/,
  ],
] as const)("requires another preview after %s", async (_label, response, message) => {
  start([
    http.post(url + "/preview", () => HttpResponse.json(preview)),
    http.post(url + "/commit", response),
  ]);
  await chooseFile();
  await checkFile();
  type(prefix + "-reason", "New team");
  click(prefix + "-commit");
  expect(await screen.findByTestId(prefix + "-error")).toHaveTextContent(message);
  expect(screen.queryByTestId("admin-outcome-dialog")).toBeNull();
  expect(screen.getByTestId(prefix + "-commit")).toBeDisabled();
  expect(screen.getByTestId(prefix + "-preview")).toBeEnabled();
});

it("rejects files beyond browser limits and handles API file errors", async () => {
  let requests = 0;
  start([
    http.post(url + "/preview", () => {
      requests++;
      return HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          fieldErrors: { csv: "FIELD_INVALID_CSV_HEADERS" },
          detail: "Private Name",
        },
        { status: 422 },
      );
    }),
  ]);
  await chooseFile(csv, 4 * 1024 * 1024 + 1);
  click(prefix + "-preview");
  expect(await screen.findByTestId(prefix + "-error")).toHaveTextContent("4 MiB");
  await chooseFile("header\n" + "row\n".repeat(5001));
  click(prefix + "-preview");
  await waitFor(() => expect(screen.getByTestId(prefix + "-error")).toHaveTextContent("5,000"));
  await chooseFile("header\n\n");
  click(prefix + "-preview");
  await waitFor(() =>
    expect(screen.getByTestId(prefix + "-error")).toHaveTextContent("at least one"),
  );
  // JSON escapes can make a file smaller than 4 MiB exceed the request body limit.
  await chooseFile("header\n" + "\\".repeat(2 * 1024 * 1024));
  click(prefix + "-preview");
  await waitFor(() => expect(screen.getByTestId(prefix + "-error")).toHaveTextContent("4 MiB"));
  expect(requests).toBe(0);
  await chooseFile();
  click(prefix + "-preview");
  await waitFor(() =>
    expect(screen.getByTestId(prefix + "-error")).toHaveTextContent("column names"),
  );
  expect(requests).toBe(1);
  expect(screen.queryByText("Private Name")).toBeNull();
});

it("hides the link and refuses the direct URL for read-only staff", async () => {
  start([], path, ["admin.employees.read"]);
  await screen.findByTestId(`admin-employee-row-${uuid(1)}`);
  expect(screen.queryByTestId(prefix)).toBeNull();
  expect(screen.queryByTestId(prefix + "-link")).toBeNull();
});

it("has an explicit message for every employee and hierarchy field code", () => {
  const files = [
    "employees/routes.ts",
    "employees/import.ts",
    "employees/validation.ts",
    "employees/repository.ts",
    "hierarchy/routes.ts",
    "hierarchy/repository.ts",
  ];
  const source = files
    .map((file) => readFileSync(new URL("../../api/src/modules/" + file, import.meta.url), "utf8"))
    .join("\n");
  const codes = new Set(
    [...source.matchAll(/"((?:FIELD_|EMPLOYEES_IMPORT_)[A-Z_]+)"/g)].map((match) => match[1]!),
  );
  expect(codes).toContain("FIELD_TOO_LONG");
  // Schema validation also returns these codes for malformed request bodies and parameters.
  for (const code of [
    "FIELD_TOO_SHORT",
    "FIELD_LENGTH",
    "FIELD_PATTERN",
    "FIELD_FORMAT",
    "FIELD_EMAIL_FORMAT",
    "FIELD_DATE_FORMAT",
    "FIELD_OPTION",
    "FIELD_WRONG_TYPE",
    "FIELD_TEXT",
    "FIELD_NUMBER",
    "FIELD_WHOLE_NUMBER",
    "FIELD_OUT_OF_RANGE",
  ])
    codes.add(code);
  expect(fieldMessage("FIELD_INVALID")).toBe("Check this field.");
  for (const code of codes) {
    expect(fieldMessage(code), code).not.toBe(fieldMessage("UNKNOWN_CODE"));
  }
});

it("labels the source of imported employee history", async () => {
  start(
    [
      http.get(employeesUrl + "/:id/history", () =>
        HttpResponse.json({
          items: [
            {
              id: uuid(50),
              employeeId: uuid(1),
              kind: "create",
              changes: { source: "import" },
              actorId: null,
              reason: "Initial team",
              requestId: null,
              createdAt: "2026-12-02T00:00:00.000Z",
            },
          ],
          nextCursor: null,
        }),
      ),
    ],
    `/employees/${uuid(1)}`,
  );
  expect(await screen.findByTestId(`admin-employee-history-row-${uuid(50)}`)).toHaveTextContent(
    "Source: CSV import",
  );
});

it("handles an API payload limit even when the browser accepts the file", async () => {
  start([
    http.post(url + "/preview", () =>
      HttpResponse.json({ code: "PAYLOAD_TOO_LARGE" }, { status: 413 }),
    ),
  ]);
  await chooseFile();
  click(prefix + "-preview");
  expect(await screen.findByTestId(prefix + "-error")).toHaveTextContent("4 MiB");
  expect(screen.getByTestId(prefix + "-commit")).toBeDisabled();
});
