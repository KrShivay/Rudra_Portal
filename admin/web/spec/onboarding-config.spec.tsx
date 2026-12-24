import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { defaultOnboardingConfig } from "@rd/server-kit/onboarding-config-server";
import { ThemeModeProvider, ToastProvider } from "@rd/ui";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { App } from "../src/App";
import { OnboardingEditor } from "../src/onboarding-config/editor";
import { createAdminStore } from "../src/store";

const origin = "https://admin-api.v2.localhost:8443";
const path = origin + "/admin/onboarding-config/v1";
const server = setupServer(
  http.get(origin + "/admin/i18n/v1/public/locales", () => HttpResponse.json([])),
  http.get(origin + "/admin/i18n/v1/public/packs/:locale", () =>
    HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function editor(save = vi.fn(async () => {})) {
  render(
    <ThemeModeProvider>
      <ToastProvider>
        <OnboardingEditor initial={defaultOnboardingConfig} close={vi.fn()} save={save} />
      </ToastProvider>
    </ThemeModeProvider>,
  );
  return save;
}
const click = (role: string, name: string) => fireEvent.click(screen.getByRole(role, { name }));
const fill = (name: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

it("locks Core-required fields and fixed steps while allowing an email condition", () => {
  editor();
  const config = screen.getByRole("tabpanel");
  expect(within(config).getAllByRole("heading")[0]).toHaveTextContent("Fields");
  expect(screen.getByRole("button", { name: "Save draft" }).parentElement).toHaveStyle({
    position: "sticky",
    bottom: "0px",
  });
  expect(screen.getByRole("checkbox", { name: "Language" })).toBeDisabled();
  expect(screen.getAllByText("Fixed entry step")).toHaveLength(4);
  expect(screen.getByRole("checkbox", { name: "Pan" })).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Email" })).toBeEnabled();
  expect(screen.getByRole("checkbox", { name: "Visible" })).toBeDisabled();
  expect(screen.getByRole("checkbox", { name: "Required" })).toBeDisabled();
  fireEvent.change(screen.getByRole("combobox", { name: "Email runs for" }), {
    target: { value: "distributor" },
  });
  click("tab", "Preview");
  expect(
    within(screen.getByRole("region", { name: "Distributor" })).getByText("Email"),
  ).toBeVisible();
  expect(within(screen.getByRole("region", { name: "Agent" })).queryByText("Email")).toBeNull();
});

it("edits coded options with both labels and the Other setting", async () => {
  const save = editor();
  fireEvent.change(screen.getByRole("combobox", { name: "Field" }), {
    target: { value: "personal.education" },
  });
  const next = defaultOnboardingConfig.fields["personal.education"].options!.length + 1;
  click("button", "Add option");
  expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  fill(`Option ${next} code`, "certificate");
  fill(`Option ${next} label (EN)`, "Certificate");
  fill(`Option ${next} label (HI)`, "प्रमाणपत्र");
  click("checkbox", "Allow Other");
  click("button", "Save draft");
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        fields: expect.objectContaining({
          "personal.education": expect.objectContaining({
            allowOther: false,
            options: expect.arrayContaining([
              { code: "certificate", label: { en: "Certificate", hi: "प्रमाणपत्र" } },
            ]),
          }),
        }),
      }),
    ),
  );
  expect((await screen.findAllByText("Draft saved.")).length).toBeGreaterThan(0);
});

it("shows live syntax and schema errors and recovers when JSON is fixed", () => {
  editor();
  click("tab", "JSON");
  fill("Configuration JSON", "{");
  expect(screen.getByText("Invalid JSON.")).toBeVisible();
  const invalid = structuredClone(defaultOnboardingConfig);
  invalid.fields["personal.dob"].required = false;
  fill("Configuration JSON", JSON.stringify(invalid));
  expect(screen.getByText(/fields \/ personal.dob \/ required.*Core-required/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
  fill("Configuration JSON", JSON.stringify(defaultOnboardingConfig));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("tab", { name: "Structured" })).toBeEnabled();
});

it("edits required documents per agent type and saves the setting", async () => {
  const save = editor();
  const agentDocs = screen.getByRole("group", { name: "Required documents for Agent" });
  const goodsCheckbox = within(agentDocs).getByRole("checkbox", { name: "Business goods photo" });
  expect(goodsCheckbox).not.toBeChecked();
  fireEvent.click(goodsCheckbox);
  expect(goodsCheckbox).toBeChecked();
  click("button", "Save draft");
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        documents: expect.objectContaining({
          requiredByAgentType: expect.objectContaining({
            agent: expect.arrayContaining(["business_goods_photo"]),
          }),
        }),
      }),
    ),
  );
});

const checksum = "a".repeat(64);
const base = {
  id: "e40a32d5-84cb-43eb-9fb0-851c68801818",
  version: 1,
  status: "published",
  checksum,
  createdAt: "2026-12-04T00:00:00Z",
  createdBy: "system:seed",
  publishedAt: "2026-12-04T00:00:00Z",
  publishedBy: "system:seed",
};
const draft = {
  ...base,
  id: "e40a32d5-84cb-43eb-9fb0-851c68801819",
  version: 2,
  status: "draft",
  publishedAt: null,
  publishedBy: null,
};

function openPage(role: string) {
  server.use(
    http.get(origin + "/admin/auth/v1/me", () =>
      HttpResponse.json({
        id: base.id,
        role,
        email: "fictional@backoffice.example",
        name: "Fictional Staff",
        mustChange: false,
      }),
    ),
    http.get(origin + "/admin/users/v1", () =>
      HttpResponse.json([
        {
          id: base.id,
          email: "fictional@backoffice.example",
          name: "Fictional Staff",
          role: "admin",
          mustChange: false,
          disabledAt: null,
          temporaryExpiresAt: null,
        },
      ]),
    ),
    http.get(path, () => HttpResponse.json([draft, base])),
  );
  render(
    <Provider store={createAdminStore(origin)}>
      <MemoryRouter
        initialEntries={["/onboarding-config"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <App adminApiUrl={origin} />
      </MemoryRouter>
    </Provider>,
  );
}

it("shows the current diff and sends the reviewed version and checksum on publish", async () => {
  const publish = vi.fn();
  server.use(
    http.get(path + "/diff", ({ request }) => {
      expect(new URL(request.url).searchParams.get("toId")).toBe(draft.id);
      return HttpResponse.json({
        fromVersion: 1,
        toVersion: 2,
        toChecksum: checksum,
        changes: [{ path: "/fields/personal.name/label/en", before: "Name", after: "Legal name" }],
      });
    }),
    http.post(path + "/:id/publish", async ({ request }) => {
      publish(await request.json());
      return HttpResponse.json({ ...draft, status: "published" });
    }),
  );
  openPage("admin");
  fireEvent.click(await screen.findByRole("button", { name: "Publish version 2" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Publish version 2?" }));
  expect(await dialog.findByText("Compared with published version 1")).toBeVisible();
  expect(dialog.getByText("/fields/personal.name/label/en")).toBeVisible();
  expect(dialog.getByText('"Legal name"')).toBeVisible();
  fireEvent.click(dialog.getByRole("button", { name: "Publish" }));
  const outcomeDialog = await screen.findByRole("alertdialog");
  expect(outcomeDialog).toHaveTextContent("Configuration published");
  expect(outcomeDialog).toHaveTextContent("Version 2 published.");
  expect(
    within(outcomeDialog).getByText(/^Ref fictional@backoffice\.example · [a-f0-9]{8}$/),
  ).toBeVisible();
  fireEvent.click(within(outcomeDialog).getByRole("button", { name: "Details" }));
  expect(outcomeDialog).toHaveTextContent("Staff fictional@backoffice.example");
  expect(outcomeDialog).toHaveTextContent(/IST/);
  fireEvent.click(within(outcomeDialog).getByRole("button", { name: "Close" }));
  expect(await screen.findByText("Version 2 published.")).toBeVisible();
  expect(publish).toHaveBeenCalledExactlyOnceWith({
    expectedCurrentVersion: 1,
    expectedChecksum: checksum,
  });
});

it("lets KYC managers open versions without management controls", async () => {
  server.use(
    http.get(path + "/:id", () => HttpResponse.json({ ...draft, body: defaultOnboardingConfig })),
  );
  openPage("kyc_manager");
  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
  expect(within(navigation).getByRole("link", { name: "Onboarding config" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  fireEvent.click(await screen.findByRole("button", { name: "Open version 2" }));
  expect(await screen.findByRole("textbox", { name: "Configuration JSON" })).toHaveAttribute(
    "readonly",
  );
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
  click("button", "Back to versions");
  expect(screen.queryByRole("button", { name: /publish version|new draft|roll back/i })).toBeNull();
});

it("resolves staff names, truncates unknown actor UUIDs, and filters by status", async () => {
  const unknownActor = "40b14867-341e-414c-a68f-72cdf80ee0dc";
  server.use(
    http.get(origin + "/admin/auth/v1/me", () =>
      HttpResponse.json({
        id: base.id,
        role: "admin",
        email: "fictional@backoffice.example",
        name: "Fictional Staff",
        mustChange: false,
      }),
    ),
    http.get(origin + "/admin/users/v1", () =>
      HttpResponse.json([
        {
          id: base.id,
          email: "fictional@backoffice.example",
          name: "Fictional Staff",
          role: "admin",
          mustChange: false,
          disabledAt: null,
          temporaryExpiresAt: null,
        },
      ]),
    ),
    http.get(path, () =>
      HttpResponse.json([
        { ...draft, createdBy: base.id },
        { ...base, createdBy: unknownActor, publishedBy: unknownActor },
      ]),
    ),
  );
  render(
    <Provider store={createAdminStore(origin)}>
      <MemoryRouter
        initialEntries={["/onboarding-config"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <App adminApiUrl={origin} />
      </MemoryRouter>
    </Provider>,
  );

  expect(await screen.findByText("Fictional Staff · fictional@backoffice.example")).toBeVisible();
  expect(screen.getAllByText("40b14867").length).toBeGreaterThan(0);
  expect(screen.queryByText(unknownActor)).toBeNull();

  const statusGroup = screen.getByRole("group", { name: "Filter by status" });
  fireEvent.click(within(statusGroup).getByRole("button", { name: "Draft" }));
  expect(screen.getByRole("button", { name: "Open version 2" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Open version 1" })).toBeNull();
});

it("converts a draft to schemaVersion 2 and displays the diff", async () => {
  const convertedBody = { ...defaultOnboardingConfig, schemaVersion: 2 as const, formSteps: {} };
  const convert = vi.fn(async () => ({
    body: convertedBody,
    changes: [
      { path: "/schemaVersion", before: undefined, after: 2 },
      { path: "/formSteps/personal", before: undefined, after: {} },
    ],
  }));
  render(
    <ThemeModeProvider>
      <ToastProvider>
        <OnboardingEditor
          initial={defaultOnboardingConfig}
          close={vi.fn()}
          save={vi.fn(async () => {})}
          convert={convert}
        />
      </ToastProvider>
    </ThemeModeProvider>,
  );

  fireEvent.click(screen.getByTestId("admin-onboarding-convert"));
  await waitFor(() => expect(convert).toHaveBeenCalledTimes(1));
  expect(await screen.findByTestId("admin-onboarding-convert-diff")).toBeVisible();
  expect(screen.getByText("/formSteps/personal")).toBeVisible();
  expect(screen.queryByTestId("admin-onboarding-convert")).toBeNull();
});
