import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { App } from "../src/App";
import { readBranchCsv } from "../src/branch-csv";
import type {
  GetV1CreditRequestsByIdApiResponse,
  GetV1CreditAccountsApiResponse,
  GetV1MeApiResponse,
  GetV1UsersApiResponse,
} from "../src/api/generated-api";
import { createAdminStore } from "../src/store";

const origin = "https://admin-api.v2.localhost:8443";
const me = (role: GetV1MeApiResponse["role"], mustChange = false) => ({
  id: "e40a32d5-84cb-43eb-9fb0-851c68801818",
  email: `${role}@backoffice.example`,
  name: "Fictional Staff",
  role,
  mustChange,
});
const agent = {
  id: "58b0f132-2a16-4d1f-9a4c-cd8007cd2623",
  name: "Fictional Agent",
  status: "approved",
  mobile: "9999000003",
  createdAt: "2026-11-18T00:00:00.000Z",
  password: { locked: false, lockedUntil: null, mustChange: false, temporaryExpiresAt: null },
  pin: { set: true, locked: true },
  tpin: { set: false, locked: false, changedAt: null },
  moneyBlockedUntil: null,
  proofs: { pan: true, dob: false },
  entitlements: ["wallet"],
};
const problem = (status: number, code: string, headers?: HeadersInit) =>
  HttpResponse.json({ code }, { status, headers });
const server = setupServer(
  http.get(origin + "/v1/me", () => problem(401, "UNAUTHENTICATED")),
  http.get(origin + "/v1/users", () => HttpResponse.json([])),
  http.get(origin + "/v1/banners", () => HttpResponse.json([])),
  http.get(origin + "/v1/agents/:id", () => HttpResponse.json(agent)),
);
beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function open(path = "/") {
  const store = createAdminStore(origin);
  render(
    <Provider store={store}>
      <MemoryRouter
        initialEntries={[path]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <App adminApiUrl={origin} />
      </MemoryRouter>
    </Provider>,
  );
  return store;
}
const button = (name: string) => screen.getByRole("button", { name });
const fill = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(new RegExp(`^${name}(?:\\s*\\*)?$`)), {
    target: { value },
  });

const bankAccount: GetV1CreditAccountsApiResponse["items"][number] = {
  id: "e40a32d5-84cb-43eb-9fb0-851c68801819",
  bankName: "Fictional Bank",
  accountLast4: "0042",
  ifsc: "FICT0000042",
  accountRef: "fictional_bank",
  active: true,
  modes: ["cash"],
  depositDetails: null,
  cashBranches: [],
};

it("pages through bank accounts and starts a new list when searching by IFSC", async () => {
  const accounts = Array.from({ length: 21 }, (_, index) => ({
    ...bankAccount,
    id: `${bankAccount.id.slice(0, -2)}${String(index).padStart(2, "0")}`,
    bankName: `Fictional Bank ${String(index + 1).padStart(2, "0")}`,
    ifsc: `FICT000${4000 + index}`,
  }));
  const list = vi.fn();
  server.use(
    http.get(origin + "/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(origin + "/v1/credit/accounts", ({ request }) => {
      const params = new URL(request.url).searchParams;
      list(Object.fromEntries(params));
      const search = params.get("search");
      const start = params.has("cursor") ? 20 : 0;
      const matches = search
        ? accounts.filter((account) => account.ifsc.toLowerCase() === search)
        : accounts;
      return HttpResponse.json({
        items: matches.slice(start, start + 20),
        nextCursor: matches.length > start + 20 ? "second-page" : null,
      });
    }),
  );
  open("/credit/accounts");
  expect(await screen.findByRole("rowheader", { name: /Fictional Bank 20/ })).toBeVisible();
  expect(screen.queryByRole("rowheader", { name: /Fictional Bank 21/ })).not.toBeInTheDocument();
  expect(button("Previous")).toBeDisabled();
  fireEvent.click(button("Next"));
  expect(await screen.findByRole("rowheader", { name: /Fictional Bank 21/ })).toBeVisible();
  expect(list).toHaveBeenLastCalledWith({ pageSize: "20", cursor: "second-page" });
  expect(button("Next")).toBeDisabled();
  fireEvent.click(button("Previous"));
  expect(await screen.findByRole("rowheader", { name: /Fictional Bank 20/ })).toBeVisible();
  fireEvent.click(button("Next"));
  expect(await screen.findByRole("rowheader", { name: /Fictional Bank 21/ })).toBeVisible();

  fill("Bank name, IFSC, reference or last four digits", " fict0004020 ");
  fireEvent.click(button("Search"));
  await waitFor(() =>
    expect(list).toHaveBeenLastCalledWith({ pageSize: "20", search: "fict0004020" }),
  );
  expect(await screen.findByRole("rowheader", { name: /Fictional Bank 21/ })).toBeVisible();
  expect(button("Previous")).toBeDisabled();
  expect(button("Next")).toBeDisabled();
});

it("edits deposit instructions and imports a branch CSV with a quoted address", async () => {
  const account = bankAccount;
  const settings = {
    accountNumber: "100000000042",
    accountHolder: "Fictional Wallet Services",
    accountBranch: "Main branch",
    acceptsCheque: true,
    challanTemplate: "pnb",
    instructions: "Keep the deposit receipt.",
  };
  const branches = [
    {
      name: "Central",
      city: "Pune",
      state: "Maharashtra",
      address: "10 Test Road, North",
      pinCode: "411001",
    },
  ];
  const file = Object.assign(new File([], "branches.csv"), {
    text: async () =>
      '\uFEFFname,city,state,address,pinCode\r\nCentral,Pune,Maharashtra,"10 Test Road, North",411001\r\n',
  });
  const save = vi.fn();
  let saved = false;
  server.use(
    http.get(origin + "/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(origin + "/v1/credit/accounts", () =>
      HttpResponse.json({
        items: [saved ? { ...account, depositDetails: settings, cashBranches: branches } : account],
        nextCursor: null,
      }),
    ),
    http.patch(origin + `/v1/credit/accounts/${account.id}`, async ({ request }) => {
      const body = await request.json();
      save(body);
      saved = true;
      return HttpResponse.json({ ...account, ...(body as object) });
    }),
  );
  open("/credit/accounts");
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  fill("Company account number", "100000000043");
  fill("Account holder", settings.accountHolder);
  fill("Account branch", settings.accountBranch);
  fireEvent.click(button("Save"));
  expect(await screen.findByText(/matching company account number/)).toBeVisible();
  expect(save).not.toHaveBeenCalled();
  fill("Company account number", settings.accountNumber);
  fireEvent.click(screen.getByRole("checkbox", { name: "Accepts cheque deposits" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Cash challan template" }), {
    target: { value: "pnb" },
  });
  fill("Additional deposit instructions", settings.instructions);
  fireEvent.change(screen.getByLabelText("Cash branches CSV"), { target: { files: [file] } });
  fireEvent.click(button("Save"));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      bankName: account.bankName,
      modes: ["cash"],
      depositDetails: settings,
      cashBranches: branches,
    }),
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await waitFor(() => expect(button("Edit")).toBeEnabled());
  fireEvent.click(button("Edit"));
  expect(screen.getByLabelText("Company account number")).toHaveValue(settings.accountNumber);
  expect(screen.getByRole("checkbox", { name: "Remove all 1 saved cash branches" })).toBeEnabled();
});

it("rejects malformed branch CSV without returning a partial list", async () => {
  const file = Object.assign(new File([], "invalid.csv"), {
    text: async () => 'name,city,state,address,pinCode\nCentral,Pune,Maharashtra,"unclosed,411001',
  });
  await expect(readBranchCsv(file)).rejects.toThrow("CSV quoting on row 2");
});

it("signs in with credentials and forces a password change before showing the workspace", async () => {
  const password = "Fictional password 123";
  server.use(
    http.post(origin + "/v1/login", async ({ request }) => {
      expect(request.credentials).toBe("include");
      expect(request.headers.get("X-Requested-With")).toBe("admin");
      expect(await request.json()).toEqual({ email: "admin@backoffice.example", password });
      return HttpResponse.json(me("admin", true));
    }),
    http.post(origin + "/v1/password/change", async ({ request }) => {
      const body = (await request.json()) as { newPassword: string };
      if (body.newPassword === "distributor2026!")
        return HttpResponse.json({ code: "WEAK_PASSWORD" }, { status: 422 });
      expect(body).toEqual({
        currentPassword: password,
        newPassword: "Monsoon-Lantern-82-Ridge",
      });
      return HttpResponse.json(me("admin"));
    }),
  );
  open("/users");
  await screen.findByRole("heading", { name: "Sign in" });
  for (const [label, autocomplete] of [
    ["Email", "off"],
    ["Password", "new-password"],
  ]) {
    const input = screen.getByLabelText(new RegExp(`^${label}`));
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("autocomplete", autocomplete);
    expect(input.closest("form")).toHaveAttribute("autocomplete", "off");
    expect(input).toBeEnabled();
    expect(input).not.toHaveAttribute("readonly");
    expect(input).not.toHaveAttribute("aria-readonly");
  }
  fill("Email", "admin@backoffice.example");
  fill("Password", password);
  fireEvent.click(button("Sign in"));
  await screen.findByRole("heading", { name: "Change password" });
  for (const label of ["Current password", "New password"]) {
    const input = screen.getByLabelText(new RegExp(`^${label}`));
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("autocomplete", "new-password");
  }
  expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
  fill("Current password", password);
  fill("New password", "distributor2026!");
  fireEvent.click(button("Change password"));
  await waitFor(() =>
    expect(screen.getByLabelText(/^New password/)).toHaveAccessibleDescription(
      /choose a less predictable password/i,
    ),
  );
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  fill("New password", "Monsoon-Lantern-82-Ridge");
  fireEvent.click(button("Change password"));
  expect(await screen.findByRole("heading", { name: "Users" })).toBeVisible();
});

const roleCases = [
  ["admin", [], ["Bank accounts", "Downloads", "Users"], []],
  [
    "manager",
    ["Credit requests", "Agents", "Complaints", "IIBF certificates"],
    ["Banners", "Notices", "Service incidents", "Downloads"],
    [
      "KYC record",
      "Reset PIN",
      "Reset TPIN",
      "Reset password",
      "Clear money cooldown",
      "Edit proofs",
      "Edit entitlements",
      "Activate",
    ],
  ],
  [
    "officer",
    ["Credit requests", "Agents", "Complaints", "IIBF certificates"],
    [],
    ["KYC record", "Edit proofs"],
  ],
  [
    "support",
    ["Credit requests", "Agents", "Complaints"],
    ["Service incidents"],
    ["Reset PIN", "Reset TPIN", "Reset password", "Clear money cooldown"],
  ],
] as const;
it.each(roleCases)(
  "shows only the %s navigation and permitted agent actions",
  async (role, links, configuration, actions) => {
    server.use(http.get(origin + "/v1/me", () => HttpResponse.json(me(role))));
    open(`/agents/${agent.id}`);
    const nav = await screen.findByRole("navigation", { name: "Main navigation" });
    expect(
      within(nav)
        .queryAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(links);
    const configButton = within(nav).queryByRole("button", { name: "Configuration" });
    if (configButton) {
      expect(configButton).toHaveAttribute("aria-expanded", "false");
      configButton.focus();
      fireEvent.click(configButton);
      const dropdown = await screen.findByRole("dialog", { name: "Configuration" });
      expect(
        within(dropdown)
          .getAllByRole("link")
          .map((link) => link.textContent),
      ).toEqual(configuration);
      fireEvent.keyDown(dropdown, { key: "Escape" });
      await waitFor(() => expect(dropdown).not.toBeInTheDocument());
      expect(configButton).toHaveFocus();
    } else {
      expect(configuration).toHaveLength(0);
    }
    if (role === "admin") {
      expect(screen.getByRole("heading", { name: "Page not found" })).toBeVisible();
    } else {
      await screen.findByRole("heading", { name: agent.name });
      const main = within(screen.getByRole("main"));
      const copyId = main.getByRole("button", { name: "Copy Agent ID" });
      const visible = main.getAllByRole("button").filter((button) => button !== copyId);
      expect(visible.map((element) => element.textContent)).toEqual(actions);
      if (role === "manager") {
        fireEvent.click(button("Edit entitlements"));
        expect(screen.getByLabelText("Entitlements")).toHaveValue(agent.entitlements.join("\n"));
      }
    }
  },
);

it("shows the temporary password once and drops it when the dialog closes", async () => {
  const temporaryPassword = "Temporary!Fictional123";
  const user = {
    ...me("support", true),
    id: agent.id,
    disabledAt: null,
    temporaryExpiresAt: "2020-01-01T00:00:00.000Z",
  };
  const self = { ...me("admin"), disabledAt: null, temporaryExpiresAt: null };
  let users: GetV1UsersApiResponse = [self];
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", Object.create(navigator, { clipboard: { value: { writeText } } }));
  try {
    server.use(
      http.get(origin + "/v1/me", () => HttpResponse.json(me("admin"))),
      http.get(origin + "/v1/users", () => HttpResponse.json(users)),
      http.post(origin + "/v1/users", () => {
        users = [self, user];
        return HttpResponse.json({ user, temporaryPassword }, { status: 201 });
      }),
    );
    const store = open("/users");
    await screen.findByText(self.email);
    fireEvent.click(
      within(screen.getByRole("row", { name: /Fictional Staff/ })).getByRole("button", {
        name: "Edit",
      }),
    );
    const ownDialog = screen.getByRole("dialog");
    const name = within(ownDialog).getByLabelText(/^Name/);
    expect(name).toHaveValue(self.name);
    expect(name).toBeRequired();
    expect(name).toHaveAttribute("autocomplete", "off");
    expect(within(ownDialog).queryByLabelText("Role")).toBeNull();
    expect(
      within(screen.getByRole("row", { name: /Fictional Staff/, hidden: true })).queryByRole(
        "button",
        {
          name: "Disable",
          hidden: true,
        },
      ),
    ).toBeNull();
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(button("Create user"));
    for (const label of [/^Email/, /^Name/]) {
      expect(screen.getByLabelText(label)).toHaveValue("");
    }
    fill("Email", user.email);
    fill("Name", user.name);
    fireEvent.click(button("Save"));
    const dialog = await screen.findByRole("dialog", { name: "Temporary password" });
    expect(within(dialog).getByText(temporaryPassword)).toBeVisible();
    fireEvent.click(button("Copy password"));
    await screen.findByText("Password copied.");
    expect(writeText).toHaveBeenCalledWith(temporaryPassword);
    expect(JSON.stringify(store.getState())).not.toContain(temporaryPassword);
    fireEvent.click(button("Close"));
    await waitFor(() => expect(screen.queryByText(temporaryPassword)).toBeNull());
    expect(await screen.findByText("Expired")).toBeVisible();
    expect(screen.getByText(new Date(user.temporaryExpiresAt).toLocaleString())).toHaveAttribute(
      "dateTime",
      user.temporaryExpiresAt,
    );
    fireEvent.click(button("Create user"));
    expect(within(screen.getByRole("dialog")).queryByText(temporaryPassword)).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("searches by mobile and opens the agent's factor and proof detail", async () => {
  const temporaryExpiresAt = "2020-01-01T00:00:00.000Z";
  server.use(
    http.get(origin + "/v1/agents/:id", () =>
      HttpResponse.json({
        ...agent,
        password: { ...agent.password, mustChange: true, temporaryExpiresAt },
      }),
    ),
    http.get(origin + "/v1/me", () => HttpResponse.json(me("support"))),
    http.get(origin + "/v1/agents", ({ request }) => {
      expect(new URL(request.url).searchParams.get("mobile")).toBe(agent.mobile);
      return HttpResponse.json([
        { id: agent.id, name: agent.name, status: agent.status, mobileMasked: "******0003" },
      ]);
    }),
  );
  open("/agents");
  await screen.findByRole("heading", { name: "Agents" });
  fill("Mobile number", agent.mobile);
  fireEvent.click(button("Search"));
  expect(await screen.findByText("******0003")).toBeVisible();
  expect(screen.getByLabelText(/^Mobile number/)).toHaveValue(agent.mobile);
  expect(screen.getByLabelText(/^Mobile number/)).toHaveAttribute("autocomplete", "off");
  fireEvent.click(screen.getByRole("link", { name: agent.name }));
  await screen.findByRole("heading", { name: agent.name });
  expect(screen.getByText(agent.mobile)).toBeVisible();
  expect(screen.getByText("PIN locked").nextElementSibling).toHaveTextContent("Yes");
  expect(screen.getByText("Temporary password expiry").nextElementSibling).toHaveTextContent(
    "Expired",
  );
  expect(screen.getByText(new Date(temporaryExpiresAt).toLocaleString())).toHaveAttribute(
    "dateTime",
    temporaryExpiresAt,
  );
  expect(screen.getByText("Date of birth present").nextElementSibling).toHaveTextContent("No");
  expect(screen.getByText("wallet")).toBeVisible();
});

it("validates banner fields locally and displays server validation on the affected field", async () => {
  const create = vi.fn(() =>
    HttpResponse.json({ code: "VALIDATION_ERROR", invalidFields: ["endsAt"] }, { status: 422 }),
  );
  server.use(
    http.get(origin + "/v1/me", () => HttpResponse.json(me("manager"))),
    http.post(origin + "/v1/banners", create),
  );
  open("/banners");
  fireEvent.click(await screen.findByRole("button", { name: "Create banner" }));
  for (const label of ["Title", "Body", "Starts at", "Ends at", "Link route", "Sort order"]) {
    const input = screen.getByLabelText(new RegExp(`^${label}`), { selector: "input, textarea" });
    expect(input).toHaveValue(label === "Sort order" ? null : "");
    expect(input).toHaveAttribute("autocomplete", "off");
  }
  fill("Link route", "https://outside.example");
  fireEvent.click(button("Save"));
  expect(await screen.findByText("Enter a title of up to 80 characters.")).toBeVisible();
  expect(screen.getByLabelText("Link route")).toHaveAttribute("aria-invalid", "true");
  expect(create).not.toHaveBeenCalled();
  fill("Title", "Planned maintenance");
  fill("Body", "Fictional notice body");
  expect(screen.getByRole("heading", { name: "Planned maintenance" })).toBeVisible();
  expect(screen.getByText("Fictional notice body", { selector: "p" })).toBeVisible();
  fill("Link route", "/dashboard");
  expect(screen.getByText("Read more")).toBeVisible();
  fill("Starts at", "2026-01-01T00:00");
  fill("Sort order", "0");
  fireEvent.click(button("Save"));
  expect(await screen.findByText("End time must be after start time.")).toBeVisible();
  expect(screen.getByLabelText("Ends at")).toHaveAttribute("aria-invalid", "true");
  expect(create).toHaveBeenCalledTimes(1);
});

it("returns to sign in when a protected call returns 401", async () => {
  server.use(
    http.get(origin + "/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(origin + "/v1/users", () => problem(401, "UNAUTHENTICATED")),
  );
  open("/users");
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(screen.queryByRole("navigation")).toBeNull();
});

it("shows a plain-English login error with Retry-After", async () => {
  server.use(
    http.post(origin + "/v1/login", () => problem(429, "RATE_LIMITED", { "Retry-After": "24" })),
  );
  open("/login");
  await screen.findByRole("heading", { name: "Sign in" });
  fill("Email", "admin@backoffice.example");
  fill("Password", "Fictional password");
  fireEvent.click(button("Sign in"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Try again in 24 seconds.");
});

it("lists service incidents, sets a service down with a message, and clears it to operational", async () => {
  const putIncident = vi.fn(() =>
    HttpResponse.json({
      serviceCode: "recharge",
      status: "down",
      message: "Operator maintenance",
      startsAt: "2026-11-25T09:00:00.000Z",
      endsAt: null,
      updatedBy: "00000000-0000-4000-8000-000000000001",
      updatedAt: "2026-11-25T09:00:00.000Z",
    }),
  );
  const deleteIncident = vi.fn(() => new HttpResponse(null, { status: 204 }));
  server.use(
    http.get(origin + "/v1/me", () => HttpResponse.json(me("support"))),
    http.get(origin + "/v1/incidents", () =>
      HttpResponse.json([
        { serviceCode: "recharge", titleKey: "services.recharge", incident: null },
        {
          serviceCode: "bbps",
          titleKey: "services.bbps",
          incident: {
            status: "down",
            message: "Biller timeout",
            startsAt: "2026-11-25T08:00:00.000Z",
            endsAt: null,
            updatedBy: "00000000-0000-4000-8000-000000000001",
            updatedAt: "2026-11-25T08:00:00.000Z",
          },
        },
      ]),
    ),
    http.put(origin + "/v1/incidents/recharge", putIncident),
    http.delete(origin + "/v1/incidents/bbps", deleteIncident),
  );

  open("/incidents");
  expect(await screen.findByText("Recharge")).toBeVisible();
  expect(screen.getByText("Biller timeout")).toBeVisible();

  const editButtons = screen.getAllByRole("button", { name: "Edit" });
  fireEvent.click(editButtons[0]!);
  expect(await screen.findByRole("dialog")).toBeVisible();

  fireEvent.mouseDown(screen.getByLabelText("Status"));
  fireEvent.click(screen.getByRole("option", { name: "Down" }));
  fill("Message", "Operator maintenance");
  fireEvent.click(button("Save"));

  await waitFor(() => expect(putIncident).toHaveBeenCalledTimes(1));
  expect(putIncident.mock.calls[0]).toBeDefined();

  const updatedEditButtons = await screen.findAllByRole("button", { name: "Edit" });
  fireEvent.click(updatedEditButtons[1]!);
  expect(await screen.findByRole("dialog")).toBeVisible();

  fireEvent.mouseDown(screen.getByLabelText("Status"));
  fireEvent.click(screen.getByRole("option", { name: "Operational" }));
  fireEvent.click(button("Save"));

  expect(await screen.findByText("Mark service operational?")).toBeVisible();
  fireEvent.click(button("Confirm"));

  await waitFor(() => expect(deleteIncident).toHaveBeenCalledTimes(1));
});

const credit: GetV1CreditRequestsByIdApiResponse = {
  id: "eaadd247-ea7c-47bd-b677-1dcddabe1e2d",
  account: {
    bankName: "Fictional Bank",
    accountLast4: "0001",
    id: "c4a34088-2513-41ea-928b-0f5df4ab8a15",
  },
  agent: { id: agent.id, name: agent.name, mobileMasked: "******0003" },
  amount: 125000,
  branch: null,
  createdAt: "2026-11-18T00:00:00.000Z",
  decidedAt: null,
  decidedBy: null,
  decisionStatus: "none",
  depositDate: "2026-11-18",
  hasSlip: false,
  mode: "neft",
  reason: null,
  remarks: "Fictional deposit",
  slipContentType: null,
  state: "pending",
  updatedAt: "2026-11-18T00:00:00.000Z",
  utr: "FICTION123456",
};
const creditListUrl = origin + "/v1/credit/requests";
const creditUrl = creditListUrl + "/" + credit.id;

it.each([
  ["pending", null, "queued", "Pending", null, "Queued"],
  ["success", null, "applied", "Approved", null, "Applied"],
  ["failed", "CANCELLED", "applied", "Cancelled by agent", null, "—"],
  ["failed", "UTR_NOT_FOUND", "applied", "Rejected", "UTR not found", "Applied"],
  ["failed", "AMOUNT_MISMATCH", "applied", "Rejected", "Amount mismatch", "Applied"],
  ["failed", "DUPLICATE_UTR", "applied", "Rejected", "Duplicate reference", "Applied"],
  ["failed", "OTHER_FAILURE", "conflict", "Failed", "OTHER_FAILURE", "Conflict"],
] as const)(
  "shows %s with reason %s and decision status %s in the list and detail",
  async (state, code, decisionStatus, stateLabel, reasonLabel, decisionLabel) => {
    const item = { ...credit, state, reason: code ? { code } : null, decisionStatus };
    server.use(
      http.get(origin + "/v1/me", () => HttpResponse.json(me("manager"))),
      http.get(creditListUrl, () => HttpResponse.json({ items: [item], nextCursor: null })),
      http.get(creditUrl, () => HttpResponse.json(item)),
    );

    open("/credit/requests");
    const request = await screen.findByRole("row", { name: /Fictional Agent/ });
    const cells = within(request).getAllByRole("cell");
    expect(cells.at(-2)).toHaveTextContent(stateLabel);
    if (reasonLabel) expect(cells.at(-2)).toHaveTextContent(reasonLabel);
    expect(cells.at(-1)).toHaveTextContent(new RegExp(`^${decisionLabel}$`));

    fireEvent.click(within(request).getByRole("button", { name: item.agent.name }));
    const detail = within(await screen.findByRole("region", { name: "Credit request details" }));
    expect(await detail.findByText(stateLabel)).toBeVisible();
    if (reasonLabel) expect(detail.getByText(reasonLabel)).toBeVisible();
    expect(detail.getByText(decisionLabel)).toBeVisible();
  },
);

async function openCredit(role: GetV1MeApiResponse["role"], getDetail = () => credit) {
  server.use(
    http.get(origin + "/v1/me", () => HttpResponse.json(me(role))),
    http.get(creditListUrl, () => HttpResponse.json({ items: [credit], nextCursor: null })),
    http.get(creditUrl, () => HttpResponse.json(getDetail())),
  );
  open("/credit/requests");
  fireEvent.click(await screen.findByRole("button", { name: credit.agent.name }));
  const detail = await screen.findByRole("region", { name: "Credit request details" });
  await within(detail).findByText(credit.utr!);
  return detail;
}

it("posts the slip grant in JSON and draws the attachment on the preview canvas", async () => {
  const grant = "a".repeat(43);
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:slip"), revokeObjectURL: vi.fn() }),
  );
  const drawImage = vi.fn();
  const image = { width: 1, height: 1, close: vi.fn() };
  const bitmap = vi.fn().mockResolvedValue(image);
  vi.stubGlobal("createImageBitmap", bitmap);
  const context = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage,
  } as unknown as CanvasRenderingContext2D);
  try {
    server.use(
      http.post(creditUrl + "/slip-url", () =>
        HttpResponse.json({ grant, expiresAt: new Date(Date.now() + 300_000).toISOString() }),
      ),
      http.post(origin + "/v1/credit/slips/view", async ({ request }) => {
        expect(request.url).toBe(origin + "/v1/credit/slips/view");
        expect(request.credentials).toBe("include");
        expect(request.headers.get("X-Requested-With")).toBe("admin");
        expect(await request.json()).toEqual({ grant });
        return new HttpResponse(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
          headers: {
            "Content-Type": "image/png",
            "Content-Disposition": 'attachment; filename="slip.png"',
          },
        });
      }),
    );
    const detail = within(
      await openCredit("support", () => ({
        ...credit,
        hasSlip: true,
        slipContentType: "image/png",
      })),
    );
    fireEvent.click(detail.getByRole("button", { name: "View deposit slip" }));
    const canvas = await detail.findByRole("img", { name: "Deposit slip" });
    expect(canvas).toBeVisible();
    expect(canvas).toHaveAttribute("width", "1");
    expect(canvas).toHaveAttribute("height", "1");
    expect(bitmap).toHaveBeenCalledWith(expect.objectContaining({ type: "image/png" }));
    expect(drawImage).toHaveBeenCalledWith(image, 0, 0);
    expect(image.close).toHaveBeenCalledOnce();
    fireEvent.click(detail.getByRole("button", { name: "Open Deposit slip in viewer" }));
    expect(await screen.findByRole("dialog", { name: "Deposit slip" })).toBeVisible();
  } finally {
    context.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("views and downloads a PDF slip using one fetch", async () => {
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:slip"), revokeObjectURL: vi.fn() }),
  );
  const fetches = vi.fn();
  server.use(
    http.post(creditUrl + "/slip-url", () =>
      HttpResponse.json({
        grant: "a".repeat(43),
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      }),
    ),
    http.post(origin + "/v1/credit/slips/view", () => {
      fetches();
      return new HttpResponse("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } });
    }),
  );
  const detail = within(
    await openCredit("support", () => ({
      ...credit,
      hasSlip: true,
      slipContentType: "application/pdf",
    })),
  );
  fireEvent.click(detail.getByRole("button", { name: "View deposit slip" }));
  const download = await detail.findByRole("link", { name: "Download PDF" });
  expect(download).toHaveAttribute("href", "blob:slip");
  fireEvent.click(detail.getByRole("button", { name: "View deposit slip" }));
  expect(
    within(await screen.findByRole("dialog", { name: "Deposit slip" })).getByTitle("Deposit slip"),
  ).toBeVisible();
  expect(fetches).toHaveBeenCalledOnce();
});

it.each(["officer", "support"] as const)(
  "lets %s view credit requests without decision actions",
  async (role) => {
    const detail = await openCredit(role);
    expect(within(detail).getByText("Fictional Agent · ******0003")).toBeVisible();
    expect(within(detail).queryByRole("button", { name: "Approve" })).toBeNull();
    expect(within(detail).queryByRole("button", { name: "Reject" })).toBeNull();
  },
);

it("keeps credit requests out of the admin workspace", async () => {
  server.use(http.get(origin + "/v1/me", () => HttpResponse.json(me("admin"))));
  open("/credit/requests");
  expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
  fireEvent.click(button("Configuration"));
  const dropdown = await screen.findByRole("dialog", { name: "Configuration" });
  expect(within(dropdown).getByRole("link", { name: "Bank accounts" })).toBeVisible();
  expect(within(dropdown).queryByRole("link", { name: "Credit requests" })).toBeNull();
});

it("shows the agent, amount and UTR before approving, then polls for the outcome", async () => {
  const posted = vi.fn();
  let current = credit;
  server.use(
    http.post(creditUrl + "/decision", async ({ request }) => {
      posted(await request.json());
      const queued = { ...credit, decidedBy: "Fictional Staff", decisionStatus: "queued" };
      current = {
        ...credit,
        decidedBy: "Fictional Staff",
        decisionStatus: "applied",
        state: "success",
      };
      return HttpResponse.json(queued);
    }),
  );
  const detail = await openCredit("manager", () => current);
  fireEvent.click(within(detail).getByRole("button", { name: "Approve" }));
  const dialog = await screen.findByRole("dialog", {
    name: "Credit ₹1,250.00 to Fictional Agent?",
  });
  expect(within(dialog).getByText("UTR", { exact: true })).toBeVisible();
  expect(within(dialog).getByRole("definition")).toHaveTextContent(credit.utr!);
  expect(posted).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Approve" }));
  await within(detail).findByText("Queued");
  await within(detail).findByText("Applied", undefined, { timeout: 4_000 });
  expect(within(detail).getByText("Approved")).toBeVisible();
  expect(posted).toHaveBeenCalledExactlyOnceWith({ decision: "approve" });
});

it("requires a rejection reason before sending the decision", async () => {
  const posted = vi.fn();
  server.use(
    http.post(creditUrl + "/decision", async ({ request }) => {
      posted(await request.json());
      return HttpResponse.json({ ...credit, decisionStatus: "queued" });
    }),
  );
  const detail = await openCredit("manager");
  fireEvent.click(within(detail).getByRole("button", { name: "Reject" }));
  const dialog = await screen.findByRole("dialog", { name: "Reject credit request" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Reject" }));
  expect(await within(dialog).findByText("Choose a reason for rejection.")).toBeVisible();
  expect(posted).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByRole("combobox"), {
    target: { value: "AMOUNT_MISMATCH" },
  });
  fireEvent.change(within(dialog).getByLabelText("Note (optional)"), {
    target: { value: "Check amount" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Reject" }));
  await waitFor(() =>
    expect(posted).toHaveBeenCalledExactlyOnceWith({
      decision: "reject",
      reasonCode: "AMOUNT_MISMATCH",
      note: "Check amount",
    }),
  );
  await within(detail).findByText("Queued");
});

it("finds an agent by mobile from the command search", async () => {
  server.use(
    http.get(origin + "/v1/me", () => HttpResponse.json(me("support"))),
    http.get(creditListUrl, () => HttpResponse.json({ items: [], nextCursor: null })),
    http.get(origin + "/v1/agents", ({ request }) => {
      expect(new URL(request.url).searchParams.get("mobile")).toBe(agent.mobile);
      return HttpResponse.json([
        { id: agent.id, name: agent.name, status: agent.status, mobileMasked: "******0003" },
      ]);
    }),
  );
  open("/credit/requests");
  await screen.findByRole("heading", { name: "Credit requests" });
  fireEvent.keyDown(window, { key: "k", metaKey: true });
  const palette = within(await screen.findByRole("dialog", { name: "Search commands" }));
  expect(palette.queryByText("Staff users")).toBeNull();
  fireEvent.click(palette.getByText("Find agent by mobile"));
  const lookup = await screen.findByRole("dialog", { name: "Find agent by mobile" });
  fireEvent.change(within(lookup).getByLabelText(/^Mobile number/), {
    target: { value: agent.mobile },
  });
  fireEvent.click(within(lookup).getByRole("button", { name: "Search" }));
  expect(await screen.findByText("******0003")).toBeVisible();
});

it("opens navigation in a drawer on narrow screens", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
  }));
  try {
    server.use(
      http.get(origin + "/v1/me", () => HttpResponse.json(me("manager"))),
      http.get(creditListUrl, () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    open("/credit/requests");
    await screen.findByRole("heading", { name: "Credit requests" });
    expect(screen.queryByRole("navigation", { name: "Main navigation" })).toBeNull();
    fireEvent.click(button("Open navigation"));
    const nav = await screen.findByRole("navigation", { name: "Main navigation" });
    expect(within(nav).getByRole("link", { name: "Agents" })).toBeVisible();
    expect(within(nav).getByRole("link", { name: "Banners" })).toBeVisible();
    expect(within(nav).queryByRole("link", { name: "Bank accounts" })).toBeNull();
    const currentPage = within(nav).getByRole("link", { name: "Credit requests" });
    expect(currentPage).toHaveAttribute("aria-current", "page");
    fireEvent.click(currentPage);
    await waitFor(() => expect(nav).not.toBeInTheDocument());
  } finally {
    vi.unstubAllGlobals();
  }
});

it("replies to a complaint and moves it to resolved", async () => {
  const ticket = {
    id: "0c2b6f2e-1d0e-4f6a-9a58-0f0a1d7b2c11",
    agent: { id: agent.id, name: agent.name, mobileMasked: "******0003" },
    subject: "Settlement delayed",
    status: "open",
    hasReply: false,
    createdAt: "2026-11-20T05:00:00.000Z",
  };
  let body: unknown;
  server.use(
    http.get(origin + "/v1/me", () => HttpResponse.json(me("support"))),
    http.get(origin + "/v1/support/tickets", () =>
      HttpResponse.json({ items: [ticket], hasMore: false }),
    ),
    http.get(origin + "/v1/support/tickets/:id", () =>
      HttpResponse.json({
        ...ticket,
        description: "Money is missing",
        reply: null,
        repliedAt: null,
      }),
    ),
    http.post(origin + "/v1/support/tickets/:id/status", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({
        ...ticket,
        status: "resolved",
        description: "Money is missing",
        reply: "Fixed",
        repliedAt: "2026-11-21T05:00:00.000Z",
      });
    }),
  );
  open("/support");
  fireEvent.click(await screen.findByRole("button", { name: "Open complaint Settlement delayed" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Complaint" }));
  expect(await dialog.findByText("Money is missing")).toBeVisible();
  fireEvent.change(dialog.getByLabelText("Move to"), { target: { value: "resolved" } });
  fireEvent.change(dialog.getByLabelText("Reply to agent"), { target: { value: "Fixed" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(body).toEqual({ status: "resolved", reply: "Fixed" }));
});

it.each([true, false])(
  "requires a reason before rejecting an IIBF certificate (valid PDF: %s)",
  async (valid) => {
    vi.stubGlobal("Blob", NodeBlob);
    const agentId = agent.id;
    const summary = {
      agent: { id: agentId, name: agent.name, mobileMasked: "******0003" },
      status: "pending_review",
      contentType: "application/pdf",
      size: 14,
      uploadedAt: "2026-11-20T05:00:00.000Z",
      reviewReason: null,
      reviewedAt: null,
    };
    let body: unknown;
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: vi.fn(() => "blob:cert"), revokeObjectURL: vi.fn() }),
    );
    server.use(
      http.get(origin + "/v1/me", () => HttpResponse.json(me("officer"))),
      http.get(origin + "/v1/iibf/certificates", () =>
        HttpResponse.json({ items: [summary], hasMore: false }),
      ),
      http.get(origin + "/v1/iibf/certificates/:agentId", () =>
        HttpResponse.json({
          ...summary,
          data: btoa(valid ? "%PDF-1.4" : "<html>Incorrect file</html>"),
        }),
      ),
      http.post(origin + "/v1/iibf/certificates/:agentId/decision", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...summary, status: "rejected", reviewReason: "Blurred" });
      }),
    );
    open("/iibf");
    fireEvent.click(
      await screen.findByRole("button", { name: `Open certificate for ${agent.name}` }),
    );
    const dialog = within(await screen.findByRole("dialog", { name: "IIBF certificate" }));
    expect(await dialog.findByRole("link", { name: "Download" })).toHaveAttribute(
      "href",
      "blob:cert",
    );
    if (valid) {
      const viewer = dialog.getByTitle("IIBF certificate file");
      expect(viewer).toHaveAttribute("src", "blob:cert#toolbar=0&navpanes=0&scrollbar=0&view=FitH");
      expect(viewer).not.toHaveAttribute("sandbox");
      fireEvent.click(dialog.getByRole("button", { name: "Open full view" }));
      const full = within(await screen.findByRole("dialog", { name: "IIBF certificate file" }));
      expect(full.getByTitle("IIBF certificate file")).toBeVisible();
      fireEvent.click(full.getByRole("button", { name: "Close" }));
      await dialog.findByRole("button", { name: "Reject" });
    } else {
      expect(dialog.queryByTitle("IIBF certificate file")).toBeNull();
      expect(dialog.getByText("This certificate cannot be previewed.")).toBeVisible();
    }
    fireEvent.click(dialog.getByRole("button", { name: "Reject" }));
    expect(await dialog.findByText(/Enter a reason/)).toBeVisible();
    expect(body).toBeUndefined();
    fireEvent.change(dialog.getByLabelText("Rejection reason"), { target: { value: "Blurred" } });
    fireEvent.click(dialog.getByRole("button", { name: "Reject" }));
    let confirmation = within(await screen.findByRole("dialog", { name: "Confirm IIBF decision" }));
    expect(confirmation.getByText(`Agent: ${agent.name} (******0003)`)).toBeVisible();
    expect(confirmation.getByText("Outcome: Reject")).toBeVisible();
    expect(confirmation.getByText("Reason: Blurred")).toBeVisible();
    expect(body).toBeUndefined();
    fireEvent.click(confirmation.getByRole("button", { name: "Cancel" }));
    expect(dialog.getByLabelText("Rejection reason")).toHaveValue("Blurred");
    fireEvent.click(dialog.getByRole("button", { name: "Reject" }));
    confirmation = within(await screen.findByRole("dialog", { name: "Confirm IIBF decision" }));
    fireEvent.click(confirmation.getByRole("button", { name: "Confirm decision" }));
    await waitFor(() => expect(body).toEqual({ decision: "reject", reason: "Blurred" }));
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:cert"));
  },
);

it("opens an IIBF image in the full viewer", async () => {
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:cert"), revokeObjectURL: vi.fn() }),
  );
  const summary = {
    agent: { id: agent.id, name: agent.name, mobileMasked: "******0003" },
    status: "pending_review",
    contentType: "image/png",
    size: 4,
    uploadedAt: "2026-11-20T05:00:00.000Z",
    reviewReason: null,
    reviewedAt: null,
  };
  server.use(
    http.get(origin + "/v1/me", () => HttpResponse.json(me("officer"))),
    http.get(origin + "/v1/iibf/certificates", () =>
      HttpResponse.json({ items: [summary], hasMore: false }),
    ),
    http.get(origin + "/v1/iibf/certificates/:agentId", () =>
      HttpResponse.json({ ...summary, data: btoa("test") }),
    ),
  );
  open("/iibf");
  fireEvent.click(
    await screen.findByRole("button", { name: `Open certificate for ${agent.name}` }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Open IIBF certificate file in viewer" }),
  );
  expect(
    within(await screen.findByRole("dialog", { name: "IIBF certificate file" })).getByRole("img"),
  ).toBeVisible();
});

it("shows the KYC record on demand with dynamic sections and documents", async () => {
  vi.stubGlobal("Blob", NodeBlob);
  const documentId = "dabcdef0123456789abcdef0";
  const pdf = "%PDF-1.4\n%%EOF\n";
  const createObjectURL = vi.fn(() => "blob:kyc");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
  let kycReads = 0;
  let fileReads = 0;
  server.use(
    http.get(origin + "/v1/me", () => HttpResponse.json(me("officer"))),
    http.get(origin + "/v1/agents/:id/kyc", () => {
      kycReads += 1;
      return HttpResponse.json({
        captured: [
          {
            key: "brand_new",
            title: "A new Core section",
            fields: [{ key: "n", label: "Aadhaar number", value: "XXXXXXXX0124", masked: true }],
          },
        ],
        documents: [
          {
            documentId,
            type: "shop_photo_night",
            label: "Shop photo (night)",
            contentType: "application/pdf",
            sizeBytes: pdf.length,
            uploadedAt: "2026-11-21T09:00:00.000Z",
            status: "pending",
            reason: null,
          },
        ],
      });
    }),
    http.get(origin + "/v1/agents/:id/kyc/documents/:documentId", () => {
      fileReads += 1;
      return HttpResponse.json({
        documentId,
        contentType: "application/pdf",
        filename: "x.pdf",
        sizeBytes: pdf.length,
        contentBase64: btoa(pdf),
      });
    }),
  );
  open(`/agents/${agent.id}`);
  await screen.findByRole("heading", { name: agent.name });
  expect(kycReads).toBe(0);
  fireEvent.click(button("KYC record"));
  expect(await screen.findByText("A new Core section")).toBeVisible();
  expect(screen.getByText("XXXXXXXX0124")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Shop photo (night)" })).toBeVisible();
  for (let i = 0; i < 2; i += 1) {
    fireEvent.click(button("View Shop photo (night)"));
    const viewer = within(await screen.findByRole("dialog", { name: "Shop photo (night)" }));
    await viewer.findByTitle("Shop photo (night)");
    fireEvent.click(viewer.getByRole("button", { name: "Close" }));
    await screen.findByRole("button", { name: "View Shop photo (night)" });
  }
  expect(fileReads).toBe(1); // reopening reuses the loaded file
  expect(createObjectURL).toHaveBeenCalled();
});

it("sends X-Request-ID, X-Requested-With, and X-Client headers", async () => {
  let seen: Headers | undefined;
  server.use(
    http.get(origin + "/v1/me", ({ request }) => {
      seen = request.headers;
      return HttpResponse.json(me("admin"));
    }),
  );
  open("/");
  await waitFor(() => expect(seen).toBeDefined());
  expect(seen?.get("X-Request-ID")).toMatch(/^[a-f0-9-]{36}$/);
  expect(seen?.get("X-Requested-With")).toBe("admin");
  expect(seen?.get("X-Client")).toBe("admin-web@0.0.0");
});
