import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it } from "vitest";
import { ToastProvider } from "@rd/ui";
import { apiUrl, open } from "./harness";
import { Component as SubagentDetail } from "../src/SubagentDetail";
import { Component as SubagentsPage } from "../src/SubagentsPage";

const Screen = () => (
  <ToastProvider>
    <Routes>
      <Route path="/subagents" element={<SubagentsPage />} />
      <Route path="/subagents/:id" element={<SubagentDetail />} />
    </Routes>
  </ToastProvider>
);
const ashaId = "30000000-0000-4000-8000-000000000001";
const pendingId = "30000000-0000-4000-8000-000000000004";
const tpin = "135790";

beforeEach(() => window.history.replaceState({}, "", "/?agentRoleMock=distributor"));
afterEach(() => window.history.replaceState({}, "", "/"));

const fill = (scope: ReturnType<typeof within>, label: string, value: string) =>
  fireEvent.change(scope.getByLabelText(label), { target: { value } });
async function enterTpin(value = tpin) {
  const dialog = within(await screen.findByRole("dialog", { name: "Confirm with TPIN" }));
  fireEvent.change(dialog.getByLabelText("TPIN", { exact: true }), { target: { value } });
  fireEvent.click(dialog.getByRole("button", { name: "Confirm" }));
}
async function fillCreate(mobile = "9811100077") {
  fireEvent.click(await screen.findByRole("button", { name: "Add sub-agent" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Add sub-agent" }));
  fill(dialog, "First name", "Meera");
  fill(dialog, "Last name", "Sample");
  fill(dialog, "Mobile number", mobile);
  fill(dialog, "Address", "12 Sample Street, Pune");
  fireEvent.mouseDown(dialog.getByLabelText("State"));
  fireEvent.click(await screen.findByRole("option", { name: "Maharashtra" }));
  fill(dialog, "PIN code", "411001");
  return dialog;
}

it("lists sub-agents with masked mobiles, statuses and services", async () => {
  await open(Screen, { url: "/subagents", requireActive: true });
  const list = await screen.findByRole("list", { name: "Sub-agents" });
  const rows = within(list).getAllByRole("listitem");
  expect(rows).toHaveLength(4);
  expect(within(rows[0]!).getByText("Asha Fictional")).toBeVisible();
  expect(within(rows[0]!).getByText(/XXXXXX0001/)).toBeVisible();
  expect(within(rows[0]!).getByText("Active")).toBeVisible();
  expect(within(rows[0]!).getByText("Recharge")).toBeVisible();
  expect(within(rows[0]!).getByText("Bill payments")).toBeVisible();
  expect(within(rows[2]!).getByText("Inactive")).toBeVisible();
  expect(within(rows[3]!).getByText("Pending")).toBeVisible();
  expect(within(rows[3]!).getByText("No services enabled")).toBeVisible();
});

it("searches by name and filters by status", async () => {
  await open(Screen, { url: "/subagents", requireActive: true });
  await screen.findByRole("list", { name: "Sub-agents" });
  fireEvent.change(screen.getByLabelText("Search by name or mobile"), {
    target: { value: "chitra" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() =>
    expect(
      within(screen.getByRole("list", { name: "Sub-agents" })).getAllByRole("listitem"),
    ).toHaveLength(1),
  );
  fireEvent.change(screen.getByLabelText("Search by name or mobile"), { target: { value: "zzz" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  expect(await screen.findByText("No sub-agents match")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Search by name or mobile"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  fireEvent.mouseDown(screen.getByLabelText("Status"));
  fireEvent.click(await screen.findByRole("option", { name: "Pending" }));
  await waitFor(() =>
    expect(
      within(screen.getByRole("list", { name: "Sub-agents" })).getAllByRole("listitem"),
    ).toHaveLength(1),
  );
  expect(screen.getByText("Dev Pending")).toBeVisible();
});

it("pages with next and previous using the cursor", async () => {
  const cursors: Array<string | null> = [];
  const item = (name: string, id: string) => ({
    id,
    name,
    mobileMasked: "XXXXXX0001",
    status: "active",
    createdAt: "2026-11-20T06:30:00.000Z",
    enabledServices: [],
  });
  await open(Screen, {
    url: "/subagents",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/subagents/v1`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get("cursor");
        cursors.push(cursor);
        return cursor
          ? HttpResponse.json({ items: [item("Second Page", ashaId)], nextCursor: null })
          : HttpResponse.json({ items: [item("First Page", pendingId)], nextCursor: "c2" });
      }),
    ],
  });
  expect(await screen.findByText("First Page")).toBeVisible();
  expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  expect(await screen.findByText("Second Page")).toBeVisible();
  expect(cursors).toEqual([null, "c2"]);
  expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
  expect(await screen.findByText("First Page")).toBeVisible();
});

it("says sub-agents are unavailable for other roles, and retries after an error", async () => {
  window.history.replaceState({}, "", "/");
  await open(Screen, { url: "/subagents", requireActive: true });
  expect(await screen.findByText("Sub-agents are not available")).toBeVisible();
  expect(screen.queryByRole("list", { name: "Sub-agents" })).toBeNull();
});

it("retries after a list error", async () => {
  let calls = 0;
  await open(Screen, {
    url: "/subagents",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/subagents/v1`, () =>
        calls++ === 0
          ? HttpResponse.json({}, { status: 500 })
          : HttpResponse.json({ items: [], nextCursor: null }),
      ),
    ],
  });
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No sub-agents yet")).toBeVisible();
});

it("validates the form, then creates with the TPIN and opens the new sub-agent", async () => {
  const bodies: Array<Record<string, unknown>> = [];
  const keys: Array<string | null> = [];
  await open(Screen, {
    url: "/subagents",
    requireActive: true,
    handlers: [
      http.post(`${apiUrl}/portal/subagents/v1`, async ({ request }) => {
        keys.push(request.headers.get("idempotency-key"));
        bodies.push((await request.clone().json()) as Record<string, unknown>);
        return undefined;
      }),
    ],
  });
  const dialog = await fillCreate("12345");
  fireEvent.click(dialog.getByRole("button", { name: "Continue to TPIN" }));
  expect(dialog.getByText("Enter a 10-digit mobile number")).toBeVisible();
  fill(dialog, "Mobile number", "9811100077");
  fill(dialog, "PIN code", "41");
  fireEvent.click(dialog.getByRole("button", { name: "Continue to TPIN" }));
  expect(dialog.getByText("Enter a 6 digit PIN code.")).toBeVisible();
  fill(dialog, "PIN code", "411001");
  fireEvent.click(dialog.getByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();
  // The detail page can re-render while it loads under parallel load; wait for the settled view.
  await waitFor(() => {
    expect(screen.getByRole("heading", { name: "Meera Sample" })).toBeVisible();
    expect(screen.getByText("Pending")).toBeVisible();
  });
  expect(bodies).toEqual([
    {
      firstName: "Meera",
      lastName: "Sample",
      mobile: "9811100077",
      address: "12 Sample Street, Pune",
      state: "MH",
      pinCode: "411001",
      tpin,
    },
  ]);
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
});

it("reuses the key after a wrong TPIN and shows a Core rule next to the form", async () => {
  const keys: Array<string | null> = [];
  const answers = [
    HttpResponse.json(
      { code: "TPIN_INVALID", status: 422, title: "Invalid", attemptsLeft: 2 },
      { status: 422 },
    ),
    HttpResponse.json(
      {
        code: "SUBAGENT_MOBILE_REGISTERED",
        status: 409,
        title: "Conflict",
        detail: "This mobile number is already registered.",
      },
      { status: 409 },
    ),
  ];
  await open(Screen, {
    url: "/subagents",
    requireActive: true,
    handlers: [
      http.post(`${apiUrl}/portal/subagents/v1`, ({ request }) => {
        keys.push(request.headers.get("idempotency-key"));
        return answers.shift()!;
      }),
    ],
  });
  const dialog = await fillCreate();
  fireEvent.click(dialog.getByRole("button", { name: "Continue to TPIN" }));
  await enterTpin("000000");
  expect(await screen.findByText(/Incorrect TPIN/)).toBeVisible();
  await enterTpin();
  expect(await screen.findByText("This mobile number is already registered.")).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
  expect(await screen.findByRole("dialog", { name: "Add sub-agent" })).toBeVisible();
});

it("shows the sub-agent with its status, details and services", async () => {
  await open(Screen, { url: `/subagents/${ashaId}`, requireActive: true });
  expect(await screen.findByRole("heading", { name: "Asha Fictional" })).toBeVisible();
  expect(screen.getByText("XXXXXX0001")).toBeVisible();
  expect(screen.getByText("Maharashtra")).toBeVisible();
  expect(screen.getByRole("checkbox", { name: "Recharge" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Money transfer" })).not.toBeChecked();
  expect(screen.getByLabelText("Limit (₹)")).toHaveValue("25000");
});

it("deactivates after a confirmation and the TPIN, then activates again", async () => {
  await open(Screen, { url: `/subagents/${ashaId}`, requireActive: true });
  fireEvent.click(await screen.findByRole("button", { name: "Deactivate sub-agent" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Deactivate Asha Fictional?" }));
  fill(dialog, "Reason (optional)", "Left the team");
  fireEvent.click(dialog.getByRole("button", { name: "Continue to TPIN" }));
  await enterTpin();
  expect(await screen.findByRole("button", { name: "Activate sub-agent" })).toBeVisible();
  expect(screen.getAllByText("Inactive").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Activate sub-agent" }));
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "Activate Asha Fictional?" })).getByRole(
      "button",
      {
        name: "Continue to TPIN",
      },
    ),
  );
  await enterTpin();
  expect(await screen.findByRole("button", { name: "Deactivate sub-agent" })).toBeVisible();
});

it("explains that a pending sub-agent cannot be changed", async () => {
  await open(Screen, { url: `/subagents/${pendingId}`, requireActive: true });
  expect(await screen.findByText(/This sub-agent is pending/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Activate sub-agent" })).toBeNull();
});

it("updates services and limit with the TPIN, and blocks a limit above the manager's", async () => {
  const bodies: Array<Record<string, unknown>> = [];
  await open(Screen, {
    url: `/subagents/${ashaId}`,
    requireActive: true,
    handlers: [
      http.put(`${apiUrl}/portal/subagents/v1/${ashaId}/services`, async ({ request }) => {
        bodies.push((await request.clone().json()) as Record<string, unknown>);
        return undefined;
      }),
    ],
  });
  const save = await screen.findByRole("button", { name: "Save changes" });
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: "Money transfer" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Bill payments" }));
  fireEvent.change(screen.getByLabelText("Limit (₹)"), { target: { value: "100001" } });
  expect(screen.getByText(/Cannot be more than your own limit/)).toBeVisible();
  fireEvent.click(save);
  expect(screen.getByLabelText("Limit (₹)")).toHaveFocus();
  fireEvent.change(screen.getByLabelText("Limit (₹)"), { target: { value: "40000" } });
  expect(save).toBeEnabled();
  fireEvent.click(save);
  await enterTpin();
  expect((await screen.findAllByText("Services and limit updated")).length).toBeGreaterThan(0);
  expect(bodies).toEqual([
    {
      services: [
        { code: "recharge", enabled: true },
        { code: "bbps", enabled: false },
        { code: "bc", enabled: true },
        { code: "aeps", enabled: false },
      ],
      limit: 4_000_000,
      tpin,
    },
  ]);
  await waitFor(() => expect(screen.getByLabelText("Limit (₹)")).toHaveValue("40000"));
  expect(screen.getByRole("checkbox", { name: "Money transfer" })).toBeChecked();
});

it("shows a Core rejection of the services update and keeps the edits", async () => {
  await open(Screen, {
    url: `/subagents/${ashaId}`,
    requireActive: true,
    handlers: [
      http.put(`${apiUrl}/portal/subagents/v1/${ashaId}/services`, () =>
        HttpResponse.json(
          {
            code: "SUBAGENT_SERVICE_NOT_ALLOWED",
            status: 422,
            title: "x",
            detail: "You can only enable services you have yourself.",
          },
          { status: 422 },
        ),
      ),
    ],
  });
  fireEvent.click(await screen.findByRole("checkbox", { name: "AePS" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await enterTpin();
  expect(await screen.findByText("You can only enable services you have yourself.")).toBeVisible();
  expect(await screen.findByRole("checkbox", { name: "AePS" })).toBeChecked();
});

it("says when the sub-agent is not found", async () => {
  await open(Screen, {
    url: "/subagents/30000000-0000-4000-8000-0000000000ff",
    requireActive: true,
  });
  expect(await screen.findByText("Sub-agent not found")).toBeVisible();
  expect(screen.getByRole("link", { name: "Back to sub-agents" })).toHaveAttribute(
    "href",
    "/subagents",
  );
});
