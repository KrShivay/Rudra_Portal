import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { click, gone, open, type, uuid, writeOf, type Write } from "./sales-fixture";

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());
const outcome = "overdueCallOutcomeData";
const reason = "nonPaymentReasonData";
const tick = "sales-lead-options-next-date";
const prefix = "admin-lead-options-";
function start() {
  const view = open("/settings/lead-options", ["admin.sdk-options.edit"]);
  const base = "https://admin.local/admin/lead-options/v1/";
  const writes: Write[] = [];
  const item = {
    id: uuid(1),
    value: "later",
    labelEn: "Later",
    labelHi: "",
    sort: 1,
    status: "active",
    requiresNextDate: true,
  };
  server.use(
    view.me,
    http.get("https://admin.local/admin/i18n/v1/public/locales", () => HttpResponse.json([])),
    http.get("https://admin.local/admin/i18n/v1/public/packs/:locale", () =>
      HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
    ),
    http.get(base, () =>
      HttpResponse.json({
        lists: [
          {
            key: outcome,
            labelEn: "Overdue call & visit outcome",
            labelHi: "बकाया कॉल और विज़िट परिणाम",
            items: [item],
          },
          {
            key: reason,
            labelEn: "Non-payment reason",
            labelHi: "भुगतान न करने का कारण",
            items: [{ ...item, id: uuid(2), requiresNextDate: false }],
          },
        ],
      }),
    ),
    http.post(base + ":list/items", async ({ request }) => {
      writes.push(await writeOf(request));
      return HttpResponse.json(item);
    }),
    http.patch(base + ":list/items/:id", async ({ request }) => {
      writes.push(await writeOf(request));
      return HttpResponse.json(item);
    }),
  );
  view.render();
  return writes;
}

it("shows API titles and the saved setting and sends a checked outcome on add", async () => {
  const writes = start();
  expect((await screen.findByTestId(prefix + "list-" + outcome)).textContent).toContain(
    "Overdue call & visit outcome",
  );
  expect(screen.getByTestId(prefix + "list-" + reason).textContent).toContain("Non-payment reason");
  expect(screen.getByTestId(tick + "-" + uuid(1)).textContent).toBe("Needs a next date");
  click(prefix + "add-" + outcome);
  expect((await screen.findByTestId<HTMLInputElement>(tick)).checked).toBe(false);
  click(tick);
  type(prefix + "value-input", "retry");
  type(prefix + "label-en-input", "Retry");
  type(prefix + "add-reason", "Add outcome");
  click(prefix + "add-dialog-submit");
  await gone(prefix + "add-dialog");
  expect(writes[0]?.body.requiresNextDate).toBe(true);
});

it("initializes edit from the item and sends false when cleared", async () => {
  const writes = start();
  await screen.findByTestId(prefix + "list-" + outcome);
  click(prefix + "edit-" + outcome + "-later");
  expect((await screen.findByTestId<HTMLInputElement>(tick)).checked).toBe(true);
  click(tick);
  type(prefix + "edit-reason", "No date needed");
  click(prefix + "edit-dialog-submit");
  await gone(prefix + "edit-dialog");
  expect(writes[0]?.body.requiresNextDate).toBe(false);
});

it.each(["add", "edit"])("omits the tick for other lists on %s", async (kind) => {
  const writes = start();
  await screen.findByTestId(prefix + "list-" + reason);
  click(prefix + kind + "-" + reason + (kind === "edit" ? "-later" : ""));
  await screen.findByTestId(prefix + kind + "-dialog");
  expect(screen.queryByTestId(tick)).toBeNull();
  if (kind === "add") {
    type(prefix + "value-input", "closed");
    type(prefix + "label-en-input", "Closed");
  } else type(prefix + "edit-label-en", "Changed");
  type(prefix + kind + "-reason", "Update reason");
  click(prefix + kind + "-dialog-submit");
  await gone(prefix + kind + "-dialog");
  expect(writes).toHaveLength(1);
  expect(writes[0]?.body).not.toHaveProperty("requiresNextDate");
});
