import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { formatDateTime } from "@rd/ui";
import { App } from "../src/App";
import { readBranchCsv } from "../src/branch-csv";
import type {
  GetAdminCreditV1RequestsByIdApiResponse,
  GetAdminCreditV1AccountsApiResponse,
  GetAdminAuthV1MeApiResponse,
  GetAdminUsersV1ApiResponse,
} from "../src/api/generated-api";
import { createAdminStore } from "../src/store";

const origin = "https://admin-api.v2.localhost:8443";
const me = (role: GetAdminAuthV1MeApiResponse["role"], mustChange = false) => ({
  id: "e40a32d5-84cb-43eb-9fb0-851c68801818",
  email: `${role}@backoffice.example`,
  name: "Fictional Staff",
  role,
  mustChange,
});
const agent = {
  id: "58b0f132-2a16-4d1f-9a4c-cd8007cd2623",
  agentCode: "10000003",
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
  http.get(origin + "/admin/auth/v1/me", () => problem(401, "UNAUTHENTICATED")),
  http.get(origin + "/admin/users/v1", () => HttpResponse.json([])),
  http.get(origin + "/admin/banners/v1", () => HttpResponse.json([])),
  http.get(origin + "/admin/agents/v1/:id", () => HttpResponse.json(agent)),
  http.get(origin + "/admin/agents/v1/:id/app-device", () => HttpResponse.json(null)),
  http.get(origin + "/admin/agents/v1/:id/money-submissions", () => HttpResponse.json([])),
  http.get(origin + "/admin/i18n/v1/public/locales", () => HttpResponse.json([])),
  http.get(origin + "/admin/i18n/v1/public/packs/:locale", () =>
    HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
  ),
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

const bankAccount: GetAdminCreditV1AccountsApiResponse["items"][number] = {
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

it("lets an admin save zero as the password reset cooling-off period", async () => {
  const path = origin + "/admin/settings/v1/auth";
  let stored = 1440;
  const save = vi.fn();
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(path, () => HttpResponse.json({ passwordResetCoolOffMinutes: stored })),
    http.put(path, async ({ request }) => {
      const body = (await request.json()) as { passwordResetCoolOffMinutes: number };
      save(body);
      stored = body.passwordResetCoolOffMinutes;
      return HttpResponse.json(body);
    }),
  );
  open("/settings/auth");
  const input = await screen.findByTestId("admin-auth-settings-minutes");
  expect(input).toHaveValue(1440);
  fireEvent.change(input, { target: { value: "0" } });
  fireEvent.click(screen.getByTestId("admin-auth-settings-save"));
  expect(await screen.findByTestId("admin-auth-settings-saved")).toBeVisible();
  expect(save).toHaveBeenCalledExactlyOnceWith({ passwordResetCoolOffMinutes: 0 });
});

it("pages through bank accounts and starts a new list when searching by IFSC", async () => {
  const accounts = Array.from({ length: 21 }, (_, index) => ({
    ...bankAccount,
    id: `${bankAccount.id.slice(0, -2)}${String(index).padStart(2, "0")}`,
    bankName: `Fictional Bank ${String(index + 1).padStart(2, "0")}`,
    ifsc: `FICT000${4000 + index}`,
  }));
  const list = vi.fn();
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(origin + "/admin/credit/v1/accounts", ({ request }) => {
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
  expect(button("Previous page")).toBeDisabled();
  fireEvent.click(button("Next page"));
  expect(await screen.findByRole("rowheader", { name: /Fictional Bank 21/ })).toBeVisible();
  expect(list).toHaveBeenLastCalledWith({ pageSize: "20", cursor: "second-page" });
  expect(button("Next page")).toBeDisabled();
  fireEvent.click(button("Previous page"));
  expect(await screen.findByRole("rowheader", { name: /Fictional Bank 20/ })).toBeVisible();
  fireEvent.click(button("Next page"));
  expect(await screen.findByRole("rowheader", { name: /Fictional Bank 21/ })).toBeVisible();

  fill("Bank name, IFSC, reference or last four digits", " fict0004020 ");
  fireEvent.click(button("Search"));
  await waitFor(() =>
    expect(list).toHaveBeenLastCalledWith({ pageSize: "20", search: "fict0004020" }),
  );
  expect(await screen.findByRole("rowheader", { name: /Fictional Bank 21/ })).toBeVisible();
  expect(button("Previous page")).toBeDisabled();
  expect(button("Next page")).toBeDisabled();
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
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(origin + "/admin/credit/v1/accounts", () =>
      HttpResponse.json({
        items: [saved ? { ...account, depositDetails: settings, cashBranches: branches } : account],
        nextCursor: null,
      }),
    ),
    http.patch(origin + `/admin/credit/v1/accounts/${account.id}`, async ({ request }) => {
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
  const outcomeDialog = await screen.findByRole("alertdialog", { name: "Bank account updated" });
  expect(
    within(outcomeDialog).getByText(/^Ref admin@backoffice\.example · [a-f0-9]{8}$/),
  ).toBeVisible();
  fireEvent.click(within(outcomeDialog).getByRole("button", { name: "Details" }));
  expect(outcomeDialog).toHaveTextContent(`Staff ${me("admin").email}`);
  expect(outcomeDialog).toHaveTextContent(/IST/);
  fireEvent.click(within(outcomeDialog).getByRole("button", { name: "Close" }));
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
    http.post(origin + "/admin/auth/v1/login", async ({ request }) => {
      expect(request.credentials).toBe("include");
      expect(request.headers.get("X-Requested-With")).toBe("admin");
      expect(await request.json()).toEqual({ email: "admin@backoffice.example", password });
      return HttpResponse.json(me("admin", true));
    }),
    http.post(origin + "/admin/auth/v1/password/change", async ({ request }) => {
      const body = (await request.json()) as { newPassword: string };
      if (body.newPassword === "distributor2026!")
        return HttpResponse.json({ code: "WEAK_PASSWORD" }, { status: 422 });
      expect(body).toEqual({
        currentPassword: password,
        newPassword: "Monsoon-Lantern-82",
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
  const input = screen.getByLabelText(/^Password/);
  expect(input).toHaveAttribute("type", "password");
  fireEvent.click(button("Show Password"));
  expect(input).toHaveAttribute("type", "text");
  expect(input).toHaveValue(password);
  fireEvent.click(button("Hide Password"));
  expect(input).toHaveAttribute("type", "password");
  fireEvent.click(button("Sign in"));
  await screen.findByRole("heading", { name: "Change password" });
  for (const label of ["Current password", "New password"]) {
    const input = screen.getByLabelText(new RegExp(`^${label}`));
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("autocomplete", "new-password");
    expect(fireEvent.paste(input), label).toBe(false);
    expect(fireEvent.drop(input), label).toBe(false);
  }
  expect(screen.getByTestId("admin-auth-password-visibility")).toBeInTheDocument();
  expect(screen.getByTestId("admin-auth-new-password-visibility")).toBeInTheDocument();
  expect(screen.getByTestId("admin-auth-new-password")).toHaveAttribute("maxlength", "20");
  expect(screen.getByTestId("admin-auth-password")).toHaveAttribute("maxlength", "1024");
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
  fill("New password", "Monsoon-Lantern-82");
  fireEvent.click(button("Change password"));
  expect(await screen.findByRole("heading", { name: "Users" })).toBeVisible();
});

const roleCases = [
  [
    "admin",
    [
      "Agents",
      "Attendance",
      "Employees",
      "Hierarchy",
      "Loan overdue",
      "Users",
      "Bank accounts",
      "Downloads",
      "Security settings",
      "Integrity & location",
      "Default services",
      "Service switches",
      "KYC rejection reasons",
      "Lead dropdown lists",
      "Roles & Responsibilities",
      "Onboarding config",
      "Languages",
      "SDK config",
    ],
    ["Exempt from Play Integrity"],
  ],
  [
    "manager",
    [
      "Credit requests",
      "Agents",
      "Attendance",
      "Complaints",
      "IIBF certificates",
      "Request lookup",
      "Banners",
      "Notices",
      "Service incidents",
      "Downloads",
      "Onboarding config",
      "Languages",
      "SDK config",
    ],
    [
      "KYC record",
      "Clear money cooldown",
      "Edit proofs",
      "Edit entitlements",
      "Activate",
      "Reset PIN",
      "Reset TPIN",
      "Reset password",
    ],
  ],
  [
    "officer",
    ["Credit requests", "Agents", "Complaints", "IIBF certificates", "Request lookup"],
    ["KYC record", "Edit proofs"],
  ],
  [
    "support",
    ["Credit requests", "Agents", "Complaints", "Request lookup", "Service incidents"],
    ["Clear money cooldown", "Reset PIN", "Reset TPIN", "Reset password"],
  ],
] as const;
it.each(roleCases)(
  "shows only the %s navigation and permitted agent actions",
  async (role, links, actions) => {
    server.use(http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me(role))));
    open(`/agents/${agent.id}`);
    const nav = await screen.findByRole("navigation", { name: "Main navigation" });
    expect(
      within(nav)
        .queryAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(links);
    expect(within(nav).queryByRole("button", { name: "Configuration" })).toBeNull();
    expect(within(nav).getByRole("link", { name: "Agents" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await screen.findByRole("heading", { name: agent.name });
    const main = within(screen.getByRole("main"));
    const copyId = main.getByRole("button", { name: "Copy Agent ID" });
    const visible = main.getAllByRole("button").filter((button) => button !== copyId);
    expect(visible.map((element) => element.textContent)).toEqual(actions);
    if (role === "manager") {
      const reset = main.getByRole("button", { name: "Reset PIN" });
      expect(reset).toHaveClass("MuiButton-outlinedError");
      expect(screen.getByRole("heading", { name: "Reset credentials" })).toBeVisible();
      fireEvent.click(button("Edit entitlements"));
      expect(screen.getByLabelText("Entitlements")).toHaveValue(agent.entitlements.join("\n"));
    }
  },
);

const appDevice = {
  id: "58b0f132-2a16-4d1f-9a4c-cd8007cd2624",
  model: "Fictional phone",
  appVersion: "1.2.3",
  boundAt: "2026-11-18T00:00:00.000Z",
  lastSeenAt: "2026-11-19T00:00:00.000Z",
  biometricEnabled: true,
};
const appDevicePath = origin + "/admin/agents/v1/:id/app-device";

it("shows no app device when the agent has no binding", async () => {
  server.use(http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("support"))));
  open(`/agents/${agent.id}`);
  expect(await screen.findByRole("heading", { name: "App device" })).toBeVisible();
  expect(await screen.findByText("No app device bound")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Revoke app device" })).not.toBeInTheDocument();
});

it("shows device details to an officer and hides the revoke action", async () => {
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("officer"))),
    http.get(appDevicePath, () => HttpResponse.json(appDevice)),
  );
  open(`/agents/${agent.id}`);
  expect(await screen.findByText(appDevice.model)).toBeVisible();
  expect(screen.getByText(appDevice.id)).toBeVisible();
  expect(screen.getByText(appDevice.appVersion)).toBeVisible();
  expect(screen.getByText("On")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Revoke app device" })).not.toBeInTheDocument();
});

it("confirms device revocation, shows the outcome and refreshes the binding", async () => {
  let revoked = false;
  const revoke = vi.fn();
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("support"))),
    http.get(appDevicePath, () => HttpResponse.json(revoked ? null : appDevice)),
    http.post(appDevicePath + "/revoke", ({ params }) => {
      revoke(params.id);
      revoked = true;
      return HttpResponse.json({ revoked });
    }),
  );
  open(`/agents/${agent.id}`);
  fireEvent.click(await screen.findByRole("button", { name: "Revoke app device" }));
  const confirmation = await screen.findByRole("dialog", { name: /revoke app device/i });
  expect(revoke).not.toHaveBeenCalled();
  fireEvent.click(within(confirmation).getByRole("button", { name: "Confirm" }));
  const outcome = await screen.findByRole("alertdialog", { name: "App device revoked" });
  expect(within(outcome).getByText("The agent’s app device has been revoked.")).toBeVisible();
  expect(revoke).toHaveBeenCalledExactlyOnceWith(agent.id);
  expect(await screen.findByText("No app device bound")).toBeVisible();
});

it("shows the temporary password delivery result and offers a new reset on failure", async () => {
  const user = {
    ...me("support", true),
    id: agent.id,
    disabledAt: null,
    temporaryExpiresAt: "2020-01-01T00:00:00.000Z",
  };
  const self = { ...me("admin"), disabledAt: null, temporaryExpiresAt: null };
  let users: GetAdminUsersV1ApiResponse = [self];
  let resetCalls = 0;
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(origin + "/admin/users/v1", () => HttpResponse.json(users)),
    http.post(origin + "/admin/users/v1", () => {
      users = [self, user];
      return HttpResponse.json(
        {
          user,
          delivery: {
            email: "failed",
            sms: "none",
            emailMasked: "s***@backoffice.example",
            smsMasked: null,
          },
        },
        { status: 201 },
      );
    }),
    http.post(origin + `/admin/users/v1/${user.id}/password/reset`, () => {
      resetCalls += 1;
      return HttpResponse.json({
        delivery: {
          email: "sent",
          sms: "none",
          emailMasked: "s***@backoffice.example",
          smsMasked: null,
        },
      });
    }),
  );
  open("/users");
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
  const dialog = await screen.findByRole("dialog", { name: "Temporary password delivery" });
  expect(within(dialog).getByTestId("admin-temp-password-delivery-status")).toHaveTextContent(
    "Delivery failed",
  );
  expect(within(dialog).getByTestId("admin-temp-password-delivery-email")).toHaveTextContent(
    "s***@backoffice.example",
  );
  expect(within(dialog).queryByTestId("admin-temp-password-value")).toBeNull();
  expect(within(dialog).queryByRole("button", { name: "Copy password" })).toBeNull();

  fireEvent.click(within(dialog).getByRole("button", { name: "Send new reset" }));
  await waitFor(() => expect(resetCalls).toBe(1));
  expect(within(dialog).getByTestId("admin-temp-password-delivery-status")).toHaveTextContent(
    "Sent by email.",
  );
  fireEvent.click(button("Close"));
  await waitFor(() =>
    expect(screen.queryByTestId("admin-temp-password-delivery-dialog")).toBeNull(),
  );
  expect(await screen.findByText("Expired")).toBeVisible();
  expect(screen.getByText(formatDateTime(user.temporaryExpiresAt))).toHaveAttribute(
    "dateTime",
    user.temporaryExpiresAt,
  );
});

it("keeps the create action and uses the small primary toolbar search for managers", async () => {
  server.use(http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("manager"))));
  open("/agents");
  expect(await screen.findByRole("button", { name: "Create agent" })).toHaveClass(
    "MuiButton-contained",
  );
  expect(screen.getByTestId("agents-filters-submit")).toHaveClass(
    "MuiButton-contained",
    "MuiButton-sizeSmall",
  );
});

it("searches by mobile, PAN, and agent code and opens the agent's factor and proof detail", async () => {
  const temporaryExpiresAt = "2020-01-01T00:00:00.000Z";
  server.use(
    http.get(origin + "/admin/agents/v1/:id", () =>
      HttpResponse.json({
        ...agent,
        password: { ...agent.password, mustChange: true, temporaryExpiresAt },
      }),
    ),
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("support"))),
    http.get(origin + "/admin/agents/v1", ({ request }) => {
      const search = new URL(request.url).searchParams.get("mobile");
      expect([agent.mobile, "ABCDE1234F", agent.agentCode]).toContain(search);
      return HttpResponse.json([
        {
          id: agent.id,
          agentCode: agent.agentCode,
          name: agent.name,
          status: agent.status,
          mobileMasked: "******0003",
        },
      ]);
    }),
  );
  open("/agents");
  await screen.findByRole("heading", { name: "Agents" });
  const main = within(screen.getByRole("main"));
  const lookup = screen.getByRole("searchbox", { name: /Mobile, PAN, or agent code/ });
  fill("Mobile, PAN, or agent code", "1");
  expect(lookup).toHaveAttribute("aria-invalid", "false");
  fireEvent.blur(lookup);
  expect(lookup).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText(/valid 10-character PAN/)).toBeVisible();
  fill("Mobile, PAN, or agent code", "12");
  expect(lookup).toHaveAttribute("aria-invalid", "false");
  fireEvent.submit(lookup.closest("form")!);
  expect(lookup).toHaveAttribute("aria-invalid", "true");
  fill("Mobile, PAN, or agent code", agent.mobile);
  fireEvent.click(main.getByRole("button", { name: "Search" }));
  expect(await screen.findByText("******0003")).toBeVisible();
  expect(screen.getByLabelText(/^Mobile, PAN, or agent code/)).toHaveValue(agent.mobile);
  expect(screen.getByLabelText(/^Mobile, PAN, or agent code/)).toHaveAttribute(
    "autocomplete",
    "off",
  );
  fill("Mobile, PAN, or agent code", "abcde1234f");
  fireEvent.click(main.getByRole("button", { name: "Search" }));
  expect(await screen.findByLabelText(/^Mobile, PAN, or agent code/)).toHaveValue("ABCDE1234F");
  fill("Mobile, PAN, or agent code", agent.agentCode);
  fireEvent.click(main.getByRole("button", { name: "Search" }));
  expect(await screen.findByLabelText(/^Mobile, PAN, or agent code/)).toHaveValue(agent.agentCode);
  fireEvent.click(await screen.findByRole("link", { name: agent.name }));
  await screen.findByRole("heading", { name: agent.name });
  expect(screen.getByText(agent.mobile)).toBeVisible();
  expect(screen.getByText(agent.agentCode)).toBeVisible();
  expect(screen.getByText("PIN locked").nextElementSibling).toHaveTextContent("Yes");
  expect(screen.getByText("Temporary password expiry").nextElementSibling).toHaveTextContent(
    "Expired",
  );
  expect(screen.getByText("1 Jan 2020, 5:30 am IST")).toHaveAttribute(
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
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("manager"))),
    http.post(origin + "/admin/banners/v1", create),
  );
  open("/banners");
  fireEvent.click(await screen.findByRole("button", { name: "Create banner" }));
  const dialog = screen.getByRole("dialog", { name: "Create banner" });
  const title = within(dialog).getByRole("textbox", { name: /^Title/ });
  fireEvent.change(title, { target: { value: "Draft banner" } });
  fireEvent.keyDown(dialog, { key: "Escape" });
  fireEvent.click(document.querySelector(".MuiBackdrop-root")!);
  expect(title).toHaveValue("Draft banner");
  fireEvent.change(title, { target: { value: "" } });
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
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(origin + "/admin/users/v1", () => problem(401, "UNAUTHENTICATED")),
  );
  open("/users");
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(screen.queryByRole("navigation")).toBeNull();
});

it("shows a plain-English login error with Retry-After", async () => {
  server.use(
    http.post(origin + "/admin/auth/v1/login", () =>
      problem(429, "RATE_LIMITED", { "Retry-After": "24" }),
    ),
  );
  open("/login");
  await screen.findByRole("heading", { name: "Sign in" });
  fill("Email", "admin@backoffice.example");
  fill("Password", "Fictional password");
  fireEvent.click(button("Sign in"));
  const dialog = await screen.findByRole("alertdialog", { name: "Request failed" });
  expect(dialog).toHaveTextContent("Too many requests. Try again in 24 seconds.");
  expect(within(dialog).getByText(/^Ref [a-f0-9]{8}$/)).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Details" }));
  expect(dialog).toHaveTextContent(/IST/);
  expect(dialog).not.toHaveTextContent(/Agent code|Staff/);
  expect(within(dialog).getByRole("button", { name: "Copy support details" })).toBeVisible();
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
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("support"))),
    http.get(origin + "/admin/incidents/v1", () =>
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
    http.put(origin + "/admin/incidents/v1/recharge", putIncident),
    http.delete(origin + "/admin/incidents/v1/bbps", deleteIncident),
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
  const updatedDialog = await screen.findByRole("alertdialog", { name: "Service status updated" });
  fireEvent.click(within(updatedDialog).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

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

const credit: GetAdminCreditV1RequestsByIdApiResponse = {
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
const creditListUrl = origin + "/admin/credit/v1/requests";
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
      http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("manager"))),
      http.get(creditListUrl, () => HttpResponse.json({ items: [item], nextCursor: null })),
      http.get(creditUrl, () => HttpResponse.json(item)),
    );

    open("/credit/requests");
    const request = await screen.findByRole("row", { name: /Fictional Agent/ });
    const cells = within(request).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("18 Nov 2026, 5:30 am IST");
    expect(cells[1]).toHaveTextContent("1,250");
    expect(cells[2]).toHaveTextContent(stateLabel);
    if (reasonLabel) expect(cells[2]).toHaveTextContent(reasonLabel);
    expect(cells[3]).toHaveTextContent(new RegExp(`^${decisionLabel}$`));

    fireEvent.click(within(request).getByRole("button", { name: /Fictional Agent/ }));
    const detail = within(await screen.findByRole("dialog", { name: "Credit request details" }));
    expect(await detail.findByText(stateLabel)).toBeVisible();
    if (reasonLabel) expect(detail.getByText(reasonLabel)).toBeVisible();
    expect(detail.getByText(decisionLabel)).toBeVisible();
  },
);

async function openCredit(role: GetAdminAuthV1MeApiResponse["role"], getDetail = () => credit) {
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me(role))),
    http.get(creditListUrl, () => HttpResponse.json({ items: [credit], nextCursor: null })),
    http.get(creditUrl, () => HttpResponse.json(getDetail())),
  );
  open("/credit/requests");
  fireEvent.click(await screen.findByRole("button", { name: credit.agent.name }));
  const detail = await screen.findByRole("dialog", { name: "Credit request details" });
  await within(detail).findByText(credit.utr!);
  return detail;
}

it("shows the saved location of a credit request", async () => {
  const detail = await openCredit("manager", () => ({
    ...credit,
    geo: {
      latitude: 12.9716,
      longitude: 77.5946,
      accuracyM: 12,
      fixAt: "2026-11-18T00:00:00.000Z",
      precision: "precise",
      mock: false,
    },
  }));
  expect(within(detail).getByText("12.971600, 77.594600 (±12 m)")).toBeVisible();
  expect(within(detail).getByText("Precise")).toBeVisible();
  expect(within(detail).getByText("Mock location")).toBeVisible();
});

it.each([undefined, null])("says an old request has no saved location (%s)", async (geo) => {
  const detail = await openCredit("manager", () => ({ ...credit, geo }));
  expect(within(detail).getByText("Not recorded")).toBeVisible();
  expect(within(detail).queryByText("Mock location")).not.toBeInTheDocument();
});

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
      http.post(origin + "/admin/credit/v1/slips/view", async ({ request }) => {
        expect(request.url).toBe(origin + "/admin/credit/v1/slips/view");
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
    http.post(origin + "/admin/credit/v1/slips/view", () => {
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
  server.use(http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("admin"))));
  open("/credit/requests");
  expect(await screen.findByRole("heading", { name: "Users" })).toBeVisible();
  const nav = await screen.findByRole("navigation", { name: "Main navigation" });
  expect(within(nav).getByRole("link", { name: "Bank accounts" })).toBeVisible();
  expect(within(nav).queryByRole("link", { name: "Credit requests" })).toBeNull();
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

it("finds an agent by agent code from the command search", async () => {
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("support"))),
    http.get(creditListUrl, () => HttpResponse.json({ items: [], nextCursor: null })),
    http.get(origin + "/admin/agents/v1", ({ request }) => {
      expect(new URL(request.url).searchParams.get("mobile")).toBe(agent.agentCode);
      return HttpResponse.json([
        {
          id: agent.id,
          agentCode: agent.agentCode,
          name: agent.name,
          status: agent.status,
          mobileMasked: "******0003",
        },
      ]);
    }),
  );
  open("/credit/requests");
  await screen.findByRole("heading", { name: "Credit requests" });
  fireEvent.keyDown(window, { key: "k", metaKey: true });
  const palette = within(await screen.findByRole("dialog", { name: "Search commands" }));
  expect(palette.queryByText("Staff users")).toBeNull();
  fireEvent.click(palette.getByText("Find agent by mobile, PAN, or agent code"));
  const lookup = await screen.findByRole("dialog", {
    name: "Find agent by mobile, PAN, or agent code",
  });
  fireEvent.change(within(lookup).getByLabelText(/^Mobile, PAN, or agent code/), {
    target: { value: agent.agentCode },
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
      http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("manager"))),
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
    serviceCode: null,
    transactionRef: null,
    createdAt: "2026-11-20T05:00:00.000Z",
  };
  let body: unknown;
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("support"))),
    http.get(origin + "/admin/support/v1/tickets", () =>
      HttpResponse.json({ items: [ticket], hasMore: false }),
    ),
    http.get(origin + "/admin/support/v1/tickets/:id", () =>
      HttpResponse.json({
        ...ticket,
        description: "Money is missing",
        transaction: null,
        remarks: [],
      }),
    ),
    http.post(origin + "/admin/support/v1/tickets/:id/status", async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({
        ...ticket,
        status: "resolved",
        description: "Money is missing",
        transaction: null,
        remarks: [
          {
            id: 1,
            authorKind: "staff",
            staffName: "Support",
            text: "Fixed",
            createdAt: ticket.createdAt,
          },
        ],
      });
    }),
  );
  open("/support");
  fireEvent.click(await screen.findByRole("button", { name: "Open complaint Settlement delayed" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Complaint" }));
  expect(await dialog.findByText("Money is missing")).toBeVisible();
  fireEvent.change(dialog.getByLabelText("Move to"), { target: { value: "resolved" } });
  fireEvent.change(dialog.getByTestId("complaints-remark-input"), { target: { value: "Fixed" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(body).toEqual({ status: "resolved", remark: "Fixed" }));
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
      http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("officer"))),
      http.get(origin + "/admin/iibf/v1/certificates", () =>
        HttpResponse.json({ items: [summary], hasMore: false }),
      ),
      http.get(origin + "/admin/iibf/v1/certificates/:agentId", () =>
        HttpResponse.json({
          ...summary,
          data: btoa(valid ? "%PDF-1.4" : "<html>Incorrect file</html>"),
        }),
      ),
      http.post(origin + "/admin/iibf/v1/certificates/:agentId/decision", async ({ request }) => {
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
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("officer"))),
    http.get(origin + "/admin/iibf/v1/certificates", () =>
      HttpResponse.json({ items: [summary], hasMore: false }),
    ),
    http.get(origin + "/admin/iibf/v1/certificates/:agentId", () =>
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
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("officer"))),
    http.get(origin + "/admin/agents/v1/:id/kyc", () => {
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
    http.get(origin + "/admin/agents/v1/:id/kyc/documents/:documentId", () => {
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
    http.get(origin + "/admin/auth/v1/me", ({ request }) => {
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

it("collapses and expands the shell sidebar, highlights the active item, and shows env badge", async () => {
  window.localStorage.removeItem("rd-backoffice-sidebar-collapsed");
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("manager"))),
    http.get(creditListUrl, () => HttpResponse.json({ items: [], nextCursor: null })),
    http.get(origin + "/admin/support/v1/tickets", () =>
      HttpResponse.json({ items: [], hasMore: false }),
    ),
  );
  open("/credit/requests");
  const nav = await screen.findByRole("navigation", { name: "Main navigation" });
  expect(within(nav).getByRole("link", { name: "Credit requests" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getAllByText("local")[0]).toBeVisible();

  const aside = screen.getByRole("complementary", { name: "Sidebar" });
  expect(aside).toHaveAttribute("data-collapsed", "false");
  fireEvent.click(button("Collapse sidebar"));
  expect(aside).toHaveAttribute("data-collapsed", "true");
  fireEvent.click(button("Expand sidebar"));
  expect(aside).toHaveAttribute("data-collapsed", "false");

  fireEvent.click(within(nav).getByRole("link", { name: "Complaints" }));
  expect(await screen.findByRole("heading", { name: "Complaints" })).toBeVisible();
  expect(within(nav).getByRole("link", { name: "Complaints" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

it("filters credit requests via KPI StatCard and steps prev/next in DetailDrawer", async () => {
  const second = {
    ...credit,
    id: "99999999-2222-4444-8888-111111111111",
    agent: { id: agent.id, name: "Second Agent", mobileMasked: "******0009" },
    utr: "UTR222222",
    state: "success" as const,
    decisionStatus: "applied" as const,
  };
  const requestedStates: (string | null)[] = [];
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("manager"))),
    http.get(creditListUrl, ({ request }) => {
      requestedStates.push(new URL(request.url).searchParams.get("state"));
      return HttpResponse.json({ items: [credit, second], nextCursor: null });
    }),
    http.get(origin + "/admin/credit/v1/requests/:id", ({ params }) =>
      HttpResponse.json(params.id === second.id ? second : credit),
    ),
  );
  open("/credit/requests");
  await screen.findByRole("button", { name: credit.agent.name });

  const summary = within(screen.getByLabelText("Credit request summary"));
  fireEvent.click(summary.getByRole("button", { name: /Click to filter pending/i }));
  await waitFor(() => expect(requestedStates).toContain("pending"));

  fireEvent.click(screen.getByRole("button", { name: credit.agent.name }));
  const drawer = within(await screen.findByRole("dialog", { name: "Credit request details" }));
  expect(await drawer.findByText(credit.utr!)).toBeVisible();

  const nextBtn = drawer.getByRole("button", { name: "Next credit request" });
  const prevBtn = drawer.getByRole("button", { name: "Previous credit request" });
  expect(prevBtn).toBeDisabled();
  expect(nextBtn).toBeEnabled();

  fireEvent.click(nextBtn);
  expect(await drawer.findByText(second.utr)).toBeVisible();
  expect(drawer.getByRole("button", { name: "Previous credit request" })).toBeEnabled();

  fireEvent.click(drawer.getByRole("button", { name: "Previous credit request" }));
  expect(await drawer.findByText(credit.utr!)).toBeVisible();
});

it("opens a credit request directly via deep link query parameter", async () => {
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("support"))),
    http.get(creditListUrl, () => HttpResponse.json({ items: [credit], nextCursor: null })),
    http.get(creditUrl, () => HttpResponse.json(credit)),
  );
  open(`/credit/requests?requestId=${credit.id}`);
  const drawer = within(await screen.findByRole("dialog", { name: "Credit request details" }));
  expect(await drawer.findByText(credit.utr!)).toBeVisible();
});

it("steps prev/next through complaints in DetailDrawer", async () => {
  const first = {
    id: "0c2b6f2e-1d0e-4f6a-9a58-0f0a1d7b2c11",
    agent: { id: agent.id, name: agent.name, mobileMasked: "******0003" },
    subject: "Settlement delayed",
    status: "open" as const,
    serviceCode: null,
    transactionRef: null,
    createdAt: "2026-11-20T05:00:00.000Z",
  };
  const second = {
    ...first,
    id: "0c2b6f2e-1d0e-4f6a-9a58-0f0a1d7b2c22",
    subject: "Payout pending",
  };
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("support"))),
    http.get(origin + "/admin/support/v1/tickets", () =>
      HttpResponse.json({ items: [first, second], hasMore: false }),
    ),
    http.get(origin + "/admin/support/v1/tickets/:id", ({ params }) =>
      HttpResponse.json({
        ...(params.id === second.id ? second : first),
        description: params.id === second.id ? "Second description" : "First description",
        transaction: null,
        remarks: [],
      }),
    ),
  );
  open("/support");
  fireEvent.click(await screen.findByRole("button", { name: "Open complaint Settlement delayed" }));
  const drawer = within(await screen.findByRole("dialog", { name: "Complaint" }));
  expect(await drawer.findByText("First description")).toBeVisible();
  fireEvent.click(drawer.getByRole("button", { name: "Next complaint" }));
  expect(await drawer.findByText("Second description")).toBeVisible();
});

it("shows AgentDetail entitlements as chips and separates destructive resets with confirmation", async () => {
  const pinReset = vi.fn();
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("manager"))),
    http.get(origin + "/admin/agents/v1/" + agent.id, () =>
      HttpResponse.json({ ...agent, entitlements: ["aeps", "bbps", "wallet"] }),
    ),
    http.get(origin + "/admin/agents/v1/" + agent.id + "/app-device", () =>
      HttpResponse.json(null),
    ),
    http.post(origin + "/admin/agents/v1/" + agent.id + "/factors/pin/reset", () => {
      pinReset();
      return HttpResponse.json({ ok: true });
    }),
  );

  open(`/agents/${agent.id}`);
  expect(await screen.findByText("Quick actions")).toBeVisible();
  expect(screen.getByText("Reset credentials")).toBeVisible();
  expect(screen.getByText("aeps")).toBeVisible();
  expect(screen.getByText("bbps")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Reset PIN" }));
  const confirmDialog = within(await screen.findByRole("dialog", { name: "Reset PIN?" }));
  fireEvent.click(confirmDialog.getByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(pinReset).toHaveBeenCalledOnce());
});

it("filters Users and opens user details in DetailDrawer with prev/next stepping", async () => {
  const users: GetAdminUsersV1ApiResponse = [
    {
      id: "00000000-0000-4000-8000-000000000010",
      email: "active@backoffice.example",
      name: "Active Staff",
      role: "support",
      mustChange: true,
      disabledAt: null,
      temporaryExpiresAt: "2026-12-20T05:30:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-000000000011",
      email: "disabled@backoffice.example",
      name: "Disabled Staff",
      role: "officer",
      mustChange: false,
      disabledAt: "2026-12-10T05:30:00.000Z",
      temporaryExpiresAt: null,
    },
  ];
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(origin + "/admin/users/v1", () => HttpResponse.json(users)),
  );

  open("/users");
  expect(await screen.findByText("Active Staff")).toBeVisible();
  expect(screen.getByText("Disabled Staff")).toBeVisible();

  const statusGroup = screen.getByRole("group", { name: "Filter by status" });
  fireEvent.click(within(statusGroup).getByRole("button", { name: "Inactive" }));
  expect(screen.getByText("Disabled Staff")).toBeVisible();
  expect(screen.queryByText("Active Staff")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  fireEvent.click(screen.getByText("Active Staff"));
  const drawer = within(await screen.findByRole("dialog", { name: "Active Staff" }));
  expect(drawer.getAllByText("active@backoffice.example").length).toBeGreaterThan(0);
  fireEvent.click(drawer.getByRole("button", { name: "Next item" }));
  expect(await screen.findByRole("dialog", { name: "Disabled Staff" })).toBeVisible();
});

it("places Add bank account in PageHeader and opens bank account DetailDrawer", async () => {
  const accounts: GetAdminCreditV1AccountsApiResponse = {
    items: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        bankName: "HDFC Bank",
        accountLast4: "4321",
        ifsc: "HDFC0000001",
        accountRef: "REF-HDFC-1",
        modes: ["neft", "rtgs"],
        active: true,
        depositDetails: {
          accountHolder: "Rudra Ltd",
          accountNumber: "123456784321",
          accountBranch: "Mumbai Main",
          acceptsCheque: true,
          challanTemplate: null,
          instructions: "Transfer via NEFT",
        },
        cashBranches: [],
      },
    ],
    nextCursor: null,
  };
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(origin + "/admin/credit/v1/accounts", () => HttpResponse.json(accounts)),
  );

  open("/credit/accounts");
  expect(await screen.findByText(/HDFC Bank/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Add bank account" })).toBeVisible();

  fireEvent.click(screen.getByText(/HDFC Bank/));
  const drawer = within(await screen.findByRole("dialog", { name: /HDFC Bank/ }));
  expect(drawer.getByText("HDFC0000001")).toBeVisible();
  expect(drawer.getByText("REF-HDFC-1")).toBeVisible();
});

it("filters Downloads and opens download details in DetailDrawer", async () => {
  server.use(
    http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("admin"))),
    http.get(origin + "/admin/downloads/v1", () =>
      HttpResponse.json([
        {
          id: "22222222-2222-4222-8222-222222222222",
          title: "Agent Handbook",
          category: "Guides",
          service: null,
          description: "Onboarding manual",
          sortOrder: 1,
          active: true,
        },
        {
          id: "33333333-3333-4333-8333-333333333333",
          title: "Archived Tariff",
          category: "Pricing",
          service: "aeps",
          description: "Old rates",
          sortOrder: 2,
          active: false,
        },
      ]),
    ),
  );

  open("/downloads");
  expect(await screen.findByText("Agent Handbook")).toBeVisible();
  expect(screen.getByText("Archived Tariff")).toBeVisible();

  const statusGroup = screen.getByRole("group", { name: "Filter by status" });
  fireEvent.click(within(statusGroup).getByRole("button", { name: "Inactive" }));
  expect(screen.getByText("Archived Tariff")).toBeVisible();
  expect(screen.queryByText("Agent Handbook")).toBeNull();

  fireEvent.click(screen.getByText("Archived Tariff"));
  const drawer = within(await screen.findByRole("dialog", { name: "Archived Tariff" }));
  expect(drawer.getByText("Old rates")).toBeVisible();
});

it("validates all sign-in fields at once, focuses first field, and maps server fieldErrors", async () => {
  server.use(
    http.post(origin + "/admin/auth/v1/login", () =>
      HttpResponse.json(
        { code: "VALIDATION_ERROR", fieldErrors: { password: "Password expired" } },
        { status: 422 },
      ),
    ),
  );

  open("/");
  await screen.findByTestId("admin-auth-form");
  fireEvent.click(screen.getByTestId("admin-auth-submit"));

  expect(await screen.findByTestId("admin-auth-email-error")).toHaveTextContent(
    "Enter a valid email address.",
  );
  expect(screen.getByTestId("admin-auth-password-error")).toHaveTextContent("Enter your password.");
  expect(document.activeElement).toBe(screen.getByTestId("admin-auth-email"));

  fireEvent.change(screen.getByTestId("admin-auth-email"), {
    target: { value: "admin@backoffice.example" },
  });
  fireEvent.change(screen.getByTestId("admin-auth-password"), {
    target: { value: "wrong-password" },
  });
  fireEvent.click(screen.getByTestId("admin-auth-submit"));

  expect(await screen.findByTestId("admin-auth-password-error")).toHaveTextContent(
    "Password expired",
  );
  expect(document.activeElement).toBe(screen.getByTestId("admin-auth-password"));
});

it("checks every dialog field at once, focuses the first bad one and clears it on edit", async () => {
  server.use(http.get(origin + "/admin/auth/v1/me", () => HttpResponse.json(me("manager"))));
  open("/agents");
  fireEvent.click(await screen.findByRole("button", { name: "Create agent" }));
  fireEvent.click(await screen.findByTestId("admin-agent-create-dialog-submit"));

  const dialog = within(screen.getByTestId("admin-agent-create-dialog"));
  expect((await dialog.findAllByText("Fill in this field.")).length).toBeGreaterThan(1);
  expect(dialog.getByTestId("name-error")).toBeVisible();
  expect(dialog.getByTestId("mobile-error")).toBeVisible();
  expect(document.activeElement).toBe(screen.getByTestId("admin-agent-create-name"));

  fireEvent.change(screen.getByTestId("admin-agent-create-name"), { target: { value: "Asha" } });
  await waitFor(() => expect(dialog.queryByTestId("name-error")).toBeNull());
  expect(dialog.getByTestId("mobile-error")).toBeVisible();
});
