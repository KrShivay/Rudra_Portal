import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { App } from "../src/App";
import { createAdminStore } from "../src/store";

const origin = "https://admin-api.v2.localhost:8443";
const i18nBase = origin + "/admin/i18n/v1";
const server = setupServer(
  http.get(origin + "/admin/i18n/v1/public/locales", () => HttpResponse.json([])),
  http.get(origin + "/admin/i18n/v1/public/packs/:locale", () =>
    HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const localesFixture = [
  {
    tag: "en",
    englishName: "English",
    nativeName: "English",
    script: "Latn",
    direction: "ltr",
    fallbackChain: [],
    minCompleteness: 100,
    status: "enabled",
    completenessPercent: 100,
    createdAt: "2026-12-10T00:00:00Z",
    updatedAt: "2026-12-10T00:00:00Z",
  },
  {
    tag: "mr",
    englishName: "Marathi",
    nativeName: "मराठी",
    script: "Deva",
    direction: "ltr",
    fallbackChain: ["hi", "en"],
    minCompleteness: 80,
    status: "draft",
    completenessPercent: 45,
    createdAt: "2026-12-10T00:00:00Z",
    updatedAt: "2026-12-10T00:00:00Z",
  },
  {
    tag: "ur",
    englishName: "Urdu",
    nativeName: "اردو",
    script: "Arab",
    direction: "rtl",
    fallbackChain: ["hi", "en"],
    minCompleteness: 80,
    status: "enabled",
    completenessPercent: 90,
    createdAt: "2026-12-10T00:00:00Z",
    updatedAt: "2026-12-10T00:00:00Z",
  },
];

const draftPackId = "11111111-1111-4111-8111-111111111111";
const publishedPackId = "22222222-2222-4222-8222-222222222222";
const checksum = "a".repeat(64);

function openLanguages(role = "admin") {
  server.use(
    http.get(origin + "/admin/auth/v1/me", () =>
      HttpResponse.json({
        id: "00000000-0000-4000-8000-000000000001",
        role,
        email: "staff@backoffice.example",
        name: "Staff User",
        mustChange: false,
      }),
    ),
  );
  render(
    <Provider store={createAdminStore(origin)}>
      <MemoryRouter
        initialEntries={["/languages"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <App adminApiUrl={origin} />
      </MemoryRouter>
    </Provider>,
  );
}

it("explains how to add the first language", async () => {
  server.use(http.get(i18nBase + "/locales", () => HttpResponse.json([])));
  openLanguages();
  expect(await screen.findByText("No languages configured.")).toBeVisible();
  expect(screen.getByText("Add a language to start translating.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Add language" })).toBeEnabled();
});

it("lists locales with completeness gate explanation and per-namespace bars", async () => {
  server.use(
    http.get(i18nBase + "/locales", () => HttpResponse.json(localesFixture)),
    http.get(i18nBase + "/locales/mr/completeness", () =>
      HttpResponse.json({
        locale: "mr",
        completenessPercent: 45,
        totalKeys: 10,
        translatedKeys: 4,
        namespaces: [
          {
            namespace: "sdk.chrome",
            totalKeys: 6,
            translatedKeys: 3,
            completenessPercent: 50,
            missingKeys: ["btn.submit"],
          },
          {
            namespace: "sdk.journeys",
            totalKeys: 4,
            translatedKeys: 1,
            completenessPercent: 25,
            missingKeys: ["visit.count"],
          },
        ],
      }),
    ),
  );

  openLanguages("admin");

  expect(await screen.findByText("मराठी")).toBeVisible();
  expect(screen.getByText("اردو")).toBeVisible();
  expect(screen.getByText("RTL")).toBeVisible();
  expect(screen.getByText("Requires 80% completeness to enable (45% translated).")).toBeVisible();

  const mrRow = screen.getByRole("row", { name: /mr/i });
  expect(within(mrRow).getByRole("button", { name: "Enable" })).toBeDisabled();

  fireEvent.click(within(mrRow).getByRole("button", { name: "Namespaces" }));
  expect(await screen.findByText("sdk.chrome")).toBeVisible();
  expect(screen.getByText("3 / 6 (50%)")).toBeVisible();
  expect(screen.getByText("1 / 4 (25%)")).toBeVisible();
});

it("hides management controls for non-admin view roles", async () => {
  server.use(
    http.get(i18nBase + "/locales", () => HttpResponse.json(localesFixture)),
    http.get(i18nBase + "/locales/mr/export", () =>
      HttpResponse.json({
        locale: "mr",
        namespaces: [
          {
            namespace: "sdk.chrome",
            entries: [{ key: "btn.next", en: "Next", value: null, missing: true }],
          },
        ],
      }),
    ),
    http.get(i18nBase + "/packs", () => HttpResponse.json([])),
  );

  openLanguages("manager");
  expect(await screen.findByText("मराठी")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Add language" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Enable" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Disable" })).toBeNull();

  const mrRow = screen.getByRole("row", { name: /mr/i });
  fireEvent.click(within(mrRow).getByRole("button", { name: "Translate" }));
  expect(await screen.findByText("btn.next")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
  expect(screen.queryByRole("textbox", { name: "btn.next translation" })).toBeNull();
});

it("keeps add-language dialog inputs on API failure and retries list errors", async () => {
  let failList = true;
  server.use(
    http.get(i18nBase + "/locales", () => {
      if (failList) {
        return HttpResponse.json({ code: "INTERNAL_ERROR", detail: "Failed" }, { status: 500 });
      }
      return HttpResponse.json(localesFixture);
    }),
    http.post(i18nBase + "/locales", () =>
      HttpResponse.json(
        { code: "VALIDATION_ERROR", detail: "Tag already exists", invalidFields: ["tag"] },
        { status: 422 },
      ),
    ),
  );

  openLanguages("admin");
  const errDialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(errDialog).getByRole("button", { name: "Close" }));
  failList = false;
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByText("मराठी")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Add language" }));
  const tagInput = screen.getByLabelText(/Tag/i);
  fireEvent.change(tagInput, { target: { value: "ta" } });
  fireEvent.change(screen.getByLabelText(/English name/i), { target: { value: "Tamil" } });
  fireEvent.change(screen.getByLabelText(/Native name/i), { target: { value: "தமிழ்" } });
  fireEvent.change(screen.getByLabelText(/Script/i), { target: { value: "Taml" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("alert")).toBeVisible();
  expect((screen.getByLabelText(/Tag/i) as HTMLInputElement).value).toBe("ta");
});

it("orders missing keys first, validates ICU placeholders, edits plurals, saves, publishes via diff, and retires", async () => {
  const patchSpy = vi.fn();
  const publishSpy = vi.fn();
  const retireSpy = vi.fn();

  server.use(
    http.get(i18nBase + "/locales", () => HttpResponse.json(localesFixture)),
    http.get(i18nBase + "/locales/mr/export", () =>
      HttpResponse.json({
        locale: "mr",
        namespaces: [
          {
            namespace: "sdk.journeys",
            entries: [
              {
                key: "greeting",
                en: "Hello {name}",
                value: "नमस्कार {name}",
                missing: false,
              },
              {
                key: "visit.count",
                en: "{count, plural, one {# visit} other {# visits}}",
                value: null,
                missing: true,
              },
            ],
          },
        ],
      }),
    ),
    http.get(i18nBase + "/packs", () =>
      HttpResponse.json([
        {
          id: draftPackId,
          namespace: "sdk.journeys",
          locale: "mr",
          version: 2,
          status: "draft",
          checksum,
          createdAt: "2026-12-10T00:00:00Z",
          createdBy: "admin@example.com",
          updatedAt: "2026-12-10T00:00:00Z",
          publishedAt: null,
          publishedBy: null,
        },
        {
          id: publishedPackId,
          namespace: "sdk.journeys",
          locale: "mr",
          version: 1,
          status: "published",
          checksum,
          createdAt: "2026-12-09T00:00:00Z",
          createdBy: "admin@example.com",
          updatedAt: "2026-12-09T00:00:00Z",
          publishedAt: "2026-12-09T00:00:00Z",
          publishedBy: "admin@example.com",
        },
      ]),
    ),
    http.get(i18nBase + `/packs/${draftPackId}`, () =>
      HttpResponse.json({
        id: draftPackId,
        namespace: "sdk.journeys",
        locale: "mr",
        version: 2,
        status: "draft",
        checksum,
        createdAt: "2026-12-10T00:00:00Z",
        createdBy: "admin@example.com",
        updatedAt: "2026-12-10T00:00:00Z",
        publishedAt: null,
        publishedBy: null,
        body: { greeting: "नमस्कार {name}" },
      }),
    ),
    http.patch(i18nBase + `/packs/${draftPackId}`, async ({ request }) => {
      patchSpy(await request.json());
      return HttpResponse.json({
        id: draftPackId,
        namespace: "sdk.journeys",
        locale: "mr",
        version: 2,
        status: "draft",
        checksum,
        createdAt: "2026-12-10T00:00:00Z",
        createdBy: "admin@example.com",
        updatedAt: "2026-12-10T00:00:00Z",
        publishedAt: null,
        publishedBy: null,
      });
    }),
    http.get(i18nBase + "/packs/diff", ({ request }) => {
      const url = new URL(request.url);
      expect(url.searchParams.get("fromId")).toBe(publishedPackId);
      expect(url.searchParams.get("toId")).toBe(draftPackId);
      return HttpResponse.json({
        fromVersion: 1,
        toVersion: 2,
        toChecksum: checksum,
        changes: [
          {
            key: "visit.count",
            after: "{count, plural, one {# भेट} other {# भेटी}}",
          },
        ],
      });
    }),
    http.post(i18nBase + `/packs/${draftPackId}/publish`, async ({ request }) => {
      publishSpy(await request.json());
      return HttpResponse.json({
        id: draftPackId,
        namespace: "sdk.journeys",
        locale: "mr",
        version: 2,
        status: "published",
        checksum,
        createdAt: "2026-12-10T00:00:00Z",
        createdBy: "admin@example.com",
        updatedAt: "2026-12-10T00:00:00Z",
        publishedAt: "2026-12-10T00:00:00Z",
        publishedBy: "admin@example.com",
      });
    }),
    http.post(i18nBase + `/packs/${draftPackId}/retire`, () => {
      retireSpy();
      return HttpResponse.json({
        id: draftPackId,
        namespace: "sdk.journeys",
        locale: "mr",
        version: 2,
        status: "retired",
        checksum,
        createdAt: "2026-12-10T00:00:00Z",
        createdBy: "admin@example.com",
        updatedAt: "2026-12-10T00:00:00Z",
        publishedAt: null,
        publishedBy: null,
      });
    }),
  );

  openLanguages("admin");
  const mrRow = await screen.findByRole("row", { name: /mr/i });
  fireEvent.click(within(mrRow).getByRole("button", { name: "Translate" }));

  // Missing key (visit.count) appears before translated key (greeting)
  const rows = await screen.findAllByRole("row");
  expect(rows[1]).toHaveTextContent("visit.count");
  expect(rows[2]).toHaveTextContent("greeting");
  expect(screen.getByText("{count}")).toBeVisible();
  expect(screen.getByText("{name}")).toBeVisible();

  // Inline ICU validation catches placeholder mismatch
  const greetingInput = screen.getByRole("textbox", { name: "greeting translation" });
  fireEvent.change(greetingInput, { target: { value: "नमस्कार" } });
  expect(screen.getByText(/Placeholder mismatch: missing \{name\}/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();

  // Fix greeting and use plural editor for visit.count
  fireEvent.change(greetingInput, { target: { value: "नमस्कार {name}" } });
  fireEvent.click(screen.getByRole("button", { name: "Plural editor" }));
  fireEvent.change(screen.getByLabelText("visit.count (one)"), { target: { value: "# भेट" } });
  fireEvent.change(screen.getByLabelText("visit.count (other)"), { target: { value: "# भेटी" } });

  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() => expect(patchSpy).toHaveBeenCalled());
  expect(patchSpy.mock.calls[0][0]).toEqual({
    expectedChecksum: checksum,
    body: {
      "visit.count": "{count, plural, one {# भेट} other {# भेटी}}",
      greeting: "नमस्कार {name}",
    },
  });

  // Publish via diff dialog
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  expect(await screen.findByText("Compared with published version 1")).toBeVisible();
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(publishSpy).toHaveBeenCalledWith({ expectedCurrentVersion: 1 }));
  expect(await screen.findByText("Language pack published.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));

  // Retire via confirm dialog
  fireEvent.click(screen.getByRole("button", { name: "Retire" }));
  const retireDialog = await screen.findByRole("dialog");
  fireEvent.click(within(retireDialog).getByRole("button", { name: "Retire" }));
  await waitFor(() => expect(retireSpy).toHaveBeenCalled());
});

it("filters languages by status and search and opens namespaces in DetailDrawer", async () => {
  server.use(
    http.get(i18nBase + "/locales", () => HttpResponse.json(localesFixture)),
    http.get(i18nBase + "/locales/mr/completeness", () =>
      HttpResponse.json({
        locale: "mr",
        completenessPercent: 45,
        totalKeys: 10,
        translatedKeys: 4,
        namespaces: [
          {
            namespace: "sdk.chrome",
            totalKeys: 6,
            translatedKeys: 3,
            completenessPercent: 50,
            missingKeys: ["btn.submit"],
          },
        ],
      }),
    ),
  );

  openLanguages("admin");
  expect(await screen.findByText("मराठी")).toBeVisible();
  expect(screen.getByText("اردو")).toBeVisible();

  const statusGroup = screen.getByRole("group", { name: "Filter by status" });
  fireEvent.click(within(statusGroup).getByRole("button", { name: "Draft" }));
  expect(screen.getByText("मराठी")).toBeVisible();
  expect(screen.queryByText("اردو")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByText("اردو")).toBeVisible();

  fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), {
    target: { value: "Urdu" },
  });
  expect(screen.getByText("اردو")).toBeVisible();
  expect(screen.queryByText("मराठी")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  const mrRow = screen.getByRole("row", { name: /mr/i });
  fireEvent.click(within(mrRow).getByRole("button", { name: "Namespaces" }));
  const drawer = within(await screen.findByRole("dialog", { name: "Namespaces · mr" }));
  expect(await drawer.findByText("sdk.chrome")).toBeVisible();
});
