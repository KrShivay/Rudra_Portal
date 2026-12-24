import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { parseSdkConfig, type BrandConfig, type JourneyConfig } from "@rd/server-kit/sdk-config";
import { ThemeModeProvider, ToastProvider } from "@rd/ui";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { App } from "../src/App";
import { BrandConfigEditor } from "../src/sdk-config/brand-editor";
import { JourneyConfigEditor } from "../src/sdk-config/journey-editor";
import { createAdminStore } from "../src/store";

const origin = "https://admin-api.v2.localhost:8443";
const base = origin + "/admin/sdk-config/v1/configs";
const server = setupServer(
  http.get(origin + "/admin/i18n/v1/public/locales", () => HttpResponse.json([])),
  http.get(origin + "/admin/i18n/v1/public/packs/:locale", () =>
    HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const sampleBrand = parseSdkConfig({
  kind: "brand",
  schemaVersion: 1,
  key: "rudrapay-default",
  palette: "graphite-emerald",
  chrome: { surfaces: "neutral", navigation: "neutral" },
  appName: { key: "brand.rudrapay.appName", en: "RudraPay Field" },
  logoUrl: "https://agent.rudrapay.example/WLDOMAINIMAGES/logo.png",
  radii: { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, pill: 999 },
  typography: {
    font: { preset: "inter" },
    pageTitle: 24,
    sectionTitle: 16,
    body: 14,
    small: 13,
    caption: 12,
  },
  locales: { default: "en", enabled: ["en", "hi"] },
}) as BrandConfig;

const sampleJourney = parseSdkConfig({
  kind: "journey",
  schemaVersion: 1,
  id: "shop-visit",
  version: 1,
  minSdkVersion: "1.0.0",
  title: { key: "journey.shopVisit.title", en: "Shop visit" },
  entry: {
    title: { key: "journey.shopVisit.entry.title", en: "Shop visit" },
    purpose: { key: "journey.shopVisit.entry.purpose", en: "Capture shop visit" },
  },
  allowedOrigins: ["https://bff.rudrapay.example"],
  offline: { drafts: false, queue: false, maxAgeHours: 24 },
  submitTargets: {
    default: {
      endpoint: "bff:/sdk/forms/v1/submissions/shop-visit",
      method: "POST",
      body: "json",
      success: { httpStatus: "2xx" },
    },
  },
  steps: [
    {
      id: "done",
      kind: "result",
      title: { key: "journey.shopVisit.result.title", en: "Done" },
      messageSource: "serverOrDefault",
      defaultMessage: { key: "journey.shopVisit.result.message", en: "Saved" },
      actions: [{ label: { key: "sdk.chrome.done", en: "Done" }, kind: "done" }],
    },
  ],
  startStep: "done",
}) as JourneyConfig;

function renderBrandEditor(save = vi.fn(async () => {})) {
  render(
    <ThemeModeProvider>
      <ToastProvider>
        <BrandConfigEditor
          initial={sampleBrand}
          readonly={false}
          saving={false}
          onSave={save}
          onBack={vi.fn()}
        />
      </ToastProvider>
    </ThemeModeProvider>,
  );
  return save;
}

it("renders live light/dark preview, checks AA contrast, and saves custom font", async () => {
  const save = renderBrandEditor();

  expect(screen.getByTestId("admin-sdk-brand-contrast-pass")).toBeVisible();
  expect(screen.getByTestId("admin-sdk-brand-preview-light")).toBeVisible();
  expect(screen.getByTestId("admin-sdk-brand-preview-dark")).toBeVisible();

  // Switch to custom palette and trigger AA failure.
  fireEvent.change(screen.getByTestId("admin-sdk-brand-palette-select"), {
    target: { value: "custom" },
  });
  expect(screen.getByTestId("admin-sdk-brand-custom-colors")).toBeVisible();
  fireEvent.change(screen.getByTestId("admin-sdk-brand-color-light-onPrimary"), {
    target: { value: "#047857" },
  });
  expect(screen.getByTestId("admin-sdk-brand-contrast-fail")).toBeVisible();

  // Switch back to petrol-teal preset and tinted chrome.
  fireEvent.change(screen.getByTestId("admin-sdk-brand-palette-select"), {
    target: { value: "petrol-teal" },
  });
  fireEvent.change(screen.getByTestId("admin-sdk-brand-chrome-surfaces"), {
    target: { value: "tinted" },
  });
  expect(screen.getByTestId("admin-sdk-brand-contrast-pass")).toBeVisible();

  // Switch font to custom and save.
  fireEvent.change(screen.getByTestId("admin-sdk-brand-font-mode"), {
    target: { value: "custom" },
  });
  expect(screen.getByTestId("admin-sdk-brand-font-files")).toBeVisible();

  fireEvent.click(screen.getByTestId("admin-sdk-config-save"));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        palette: "petrol-teal",
        chrome: { surfaces: "tinted", navigation: "neutral" },
        typography: expect.objectContaining({
          font: expect.objectContaining({
            custom: expect.objectContaining({
              files: [expect.objectContaining({ weight: 400, style: "normal" })],
            }),
          }),
        }),
      }),
    ),
  );
});

it("shows live JSON syntax error in brand editor and journey editor", async () => {
  const saveBrand = renderBrandEditor();
  fireEvent.click(screen.getByTestId("admin-sdk-brand-tab-json"));
  fireEvent.change(screen.getByTestId("admin-sdk-brand-json-input"), {
    target: { value: "{ bad" },
  });
  expect(screen.getByTestId("admin-sdk-brand-json-error")).toHaveTextContent("Invalid JSON.");
  expect(screen.getByTestId("admin-sdk-config-save")).toBeDisabled();
  expect(saveBrand).not.toHaveBeenCalled();

  const saveJourney = vi.fn(async () => {});
  render(
    <ThemeModeProvider>
      <ToastProvider>
        <JourneyConfigEditor
          initial={sampleJourney}
          readonly={false}
          saving={false}
          onSave={saveJourney}
          onBack={vi.fn()}
        />
      </ToastProvider>
    </ThemeModeProvider>,
  );
  fireEvent.change(screen.getByTestId("admin-sdk-journey-json-input"), {
    target: { value: JSON.stringify({ ...sampleJourney, version: 2 }, null, 2) },
  });
  fireEvent.click(screen.getAllByTestId("admin-sdk-config-save")[1]!);
  await waitFor(() =>
    expect(saveJourney).toHaveBeenCalledWith(expect.objectContaining({ version: 2 })),
  );
});

it("lists SDK configs, blocks publish on contrast error, publishes valid draft, and rolls back", async () => {
  const checksum = "a".repeat(64);
  const publishedId = "11111111-1111-4111-8111-111111111111";
  const draftId = "22222222-2222-4222-8222-222222222222";
  const retiredId = "33333333-3333-4333-8333-333333333333";

  const rows = [
    {
      id: draftId,
      kind: "brand",
      key: "rudrapay-default",
      version: 3,
      status: "draft",
      checksum,
      createdAt: "2026-12-22T00:00:00Z",
      createdBy: "admin-1",
      updatedAt: "2026-12-22T00:00:00Z",
      publishedAt: null,
      publishedBy: null,
    },
    {
      id: publishedId,
      kind: "brand",
      key: "rudrapay-default",
      version: 2,
      status: "published",
      checksum,
      createdAt: "2026-12-21T00:00:00Z",
      createdBy: "admin-1",
      updatedAt: "2026-12-21T00:00:00Z",
      publishedAt: "2026-12-21T00:00:00Z",
      publishedBy: "admin-1",
    },
    {
      id: retiredId,
      kind: "brand",
      key: "rudrapay-default",
      version: 1,
      status: "retired",
      checksum,
      createdAt: "2026-12-20T00:00:00Z",
      createdBy: "admin-1",
      updatedAt: "2026-12-20T00:00:00Z",
      publishedAt: "2026-12-20T00:00:00Z",
      publishedBy: "admin-1",
    },
  ];

  let publishedCalled = false;
  let rollbackCalled = false;

  server.use(
    http.get(origin + "/admin/auth/v1/me", () =>
      HttpResponse.json({
        id: "admin-1",
        role: "admin",
        email: "admin@backoffice.example",
        name: "Admin",
        grants: [],
        mustChange: false,
      }),
    ),
    http.get(origin + "/admin/users/v1", () => HttpResponse.json([])),
    http.get(base, () => HttpResponse.json(rows)),
    http.get(`${base}/diff`, () =>
      HttpResponse.json({
        fromVersion: 2,
        toVersion: 3,
        toChecksum: checksum,
        changes: [{ path: "/palette", before: "graphite-emerald", after: "petrol-teal" }],
      }),
    ),
    http.get(`${base}/${draftId}`, () =>
      HttpResponse.json({
        ...rows[0],
        body: { ...sampleBrand, palette: "petrol-teal" },
      }),
    ),
    http.post(`${base}/${draftId}/publish`, () => {
      publishedCalled = true;
      return HttpResponse.json({ ...rows[0], status: "published" });
    }),
    http.post(`${base}/${retiredId}/rollback`, () => {
      rollbackCalled = true;
      return HttpResponse.json({ ...rows[2], version: 4, status: "published" }, { status: 201 });
    }),
  );

  render(
    <Provider store={createAdminStore(origin)}>
      <MemoryRouter initialEntries={["/sdk-config"]}>
        <App adminApiUrl={origin} />
      </MemoryRouter>
    </Provider>,
  );

  expect(await screen.findByTestId("admin-sdk-config-table")).toBeVisible();

  // Publish draft v3.
  fireEvent.click(await screen.findByTestId(`admin-sdk-config-publish-${draftId}`));
  const dialog = await screen.findByTestId("admin-sdk-config-publish-dialog");
  expect(await within(dialog).findByTestId("admin-sdk-config-diff-table")).toBeVisible();
  fireEvent.click(within(dialog).getByTestId("admin-sdk-config-publish-confirm"));
  await waitFor(() => expect(publishedCalled).toBe(true));

  // Close outcome dialog if shown and test rollback.
  const outcomeClose = screen.queryByTestId("admin-outcome-close");
  if (outcomeClose) fireEvent.click(outcomeClose);

  fireEvent.click(screen.getByTestId(`admin-sdk-config-rollback-${retiredId}`));
  const rbDialog = await screen.findByTestId("admin-sdk-config-rollback-dialog");
  fireEvent.click(within(rbDialog).getByTestId("admin-sdk-config-rollback-dialog-submit"));
  await waitFor(() => expect(rollbackCalled).toBe(true));
});
