import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { App } from "../src/App";
import { createAdminStore } from "../src/store";

const origin = "https://admin.local";
const server = setupServer(
  http.get(origin + "/admin/i18n/v1/public/locales", () => HttpResponse.json([])),
  http.get(origin + "/admin/i18n/v1/public/packs/:locale", () =>
    HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

function renderApp(initialPath: string) {
  const store = createAdminStore(origin);
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialPath]}>
        <App adminApiUrl={origin} />
      </MemoryRouter>
    </Provider>,
  );
}

const sampleEventId = "11111111-1111-4111-8111-111111111111";

const sampleEvent = {
  id: sampleEventId,
  clientId: "22222222-2222-4222-8222-222222222222",
  clientName: "Field Host",
  tenant: "rudra",
  subject: "agent-101",
  team: "north",
  eventType: "check_in" as const,
  eventDate: "2026-12-23",
  livenessPassed: true,
  lat: 28.6139,
  lon: 77.209,
  accuracy: 12,
  isMock: false,
  geofenceStatus: "outside_flagged" as const,
  geofencePointId: null,
  geofencePointName: null,
  geofenceDistanceM: 420,
  status: "recorded" as const,
  correctedBy: null,
  correctionReason: null,
  correctedAt: null,
  createdAt: "2026-12-23T06:00:00.000Z",
  updatedAt: "2026-12-23T06:00:00.000Z",
  selfieFileId: "33333333-3333-4333-8333-333333333333",
  livenessDetails: { challenges: ["BLINK"] },
  deviceInfo: { deviceType: "mobile" },
};

describe("WP19 Attendance admin-web page", () => {
  it("hides correction and geofence edit controls when user only has admin.attendance.read", async () => {
    const employee = { ...sampleEvent, employeeName: "Field Example", employeeCode: "ATT812" };
    server.use(
      http.get(origin + "/admin/auth/v1/me", () =>
        HttpResponse.json({
          id: "00000000-0000-0000-0000-000000000020",
          email: "manager@backoffice.example",
          name: "Manager",
          role: "manager",
          permissions: [{ permission: "admin.attendance.read", scopes: null }],
          mustChange: false,
        }),
      ),
      http.get(origin + "/admin/attendance/v1/events", () =>
        HttpResponse.json({ items: [employee], total: 1 }),
      ),
      http.get(origin + `/admin/attendance/v1/events/${sampleEventId}`, () =>
        HttpResponse.json(employee),
      ),
      http.get(origin + "/admin/attendance/v1/geofence/settings", () =>
        HttpResponse.json({
          enabled: false,
          outsideAction: "flag",
          defaultRadiusM: 200,
          updatedBy: null,
          updatedAt: null,
        }),
      ),
      http.get(origin + "/admin/attendance/v1/geofence/points", () =>
        HttpResponse.json({ items: [] }),
      ),
    );

    renderApp("/attendance");

    expect(await screen.findByTestId(`attendance-row-${sampleEventId}`)).toBeVisible();
    expect(screen.getByTestId(`attendance-row-${sampleEventId}`)).toHaveTextContent(
      "Field Example (ATT812)",
    );
    fireEvent.click(screen.getByTestId(`attendance-view-${sampleEventId}`));
    expect(await screen.findByTestId("attendance-detail-content")).toBeVisible();
    expect(screen.getByTestId("attendance-detail-content")).toHaveTextContent(
      "Field Example (ATT812)",
    );
    expect(screen.queryByTestId("attendance-detail-correct-open")).toBeNull();
    fireEvent.click(screen.getByTestId("attendance-detail-close"));

    fireEvent.click(screen.getByTestId("attendance-tab-geofence"));
    expect(await screen.findByTestId("attendance-geofence-settings-form")).toBeVisible();
    expect(screen.queryByTestId("attendance-geofence-settings-save")).toBeNull();
    expect(screen.queryByTestId("attendance-geofence-add-point")).toBeNull();
  });

  it("filters, corrects status keeping input on failure, and manages geofence settings & points", async () => {
    let failCorrectionOnce = true;
    const correctCalls = vi.fn();
    const settingsCalls = vi.fn();
    const createPointCalls = vi.fn();

    server.use(
      http.get(origin + "/admin/auth/v1/me", () =>
        HttpResponse.json({
          id: "00000000-0000-0000-0000-000000000001",
          email: "admin@backoffice.example",
          name: "Admin",
          role: "admin",
          permissions: [
            { permission: "admin.attendance.read", scopes: null },
            { permission: "admin.attendance.correct", scopes: null },
            { permission: "admin.attendance.settings", scopes: null },
          ],
          mustChange: false,
        }),
      ),
      http.get(origin + "/admin/attendance/v1/events", ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get("subject") === "nobody") {
          return HttpResponse.json({ items: [], total: 0 });
        }
        return HttpResponse.json({ items: [sampleEvent], total: 1 });
      }),
      http.get(origin + `/admin/attendance/v1/events/${sampleEventId}`, () =>
        HttpResponse.json(sampleEvent),
      ),
      http.post(
        origin + `/admin/attendance/v1/events/${sampleEventId}/correct`,
        async ({ request }) => {
          const body = await request.json();
          correctCalls(body);
          if (failCorrectionOnce) {
            failCorrectionOnce = false;
            return HttpResponse.json(
              { code: "VALIDATION_ERROR", message: "Reason too vague" },
              { status: 422 },
            );
          }
          return HttpResponse.json({
            ...sampleEvent,
            status: "voided",
            correctedBy: "admin@backoffice.example",
            correctionReason: "Confirmed duplicate",
          });
        },
      ),
      http.get(origin + "/admin/attendance/v1/geofence/settings", () =>
        HttpResponse.json({
          enabled: false,
          outsideAction: "flag",
          defaultRadiusM: 200,
          updatedBy: null,
          updatedAt: null,
        }),
      ),
      http.put(origin + "/admin/attendance/v1/geofence/settings", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        settingsCalls(body);
        return HttpResponse.json({
          ...body,
          updatedBy: "admin@backoffice.example",
          updatedAt: new Date().toISOString(),
        });
      }),
      http.get(origin + "/admin/attendance/v1/geofence/points", () =>
        HttpResponse.json({ items: [] }),
      ),
      http.post(origin + "/admin/attendance/v1/geofence/points", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        createPointCalls(body);
        return HttpResponse.json(
          {
            id: "44444444-4444-4444-8444-444444444444",
            ...body,
            status: "active",
            createdBy: "admin@backoffice.example",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          { status: 201 },
        );
      }),
    );

    renderApp("/attendance");

    expect(await screen.findByTestId(`attendance-row-${sampleEventId}`)).toBeVisible();

    // Filter to empty and reset
    fireEvent.change(screen.getByTestId("attendance-filter-subject"), {
      target: { value: "nobody" },
    });
    fireEvent.click(screen.getByTestId("attendance-filter-apply"));
    expect(await screen.findByTestId("attendance-list-empty")).toBeVisible();

    fireEvent.click(screen.getByTestId("attendance-filter-reset"));
    expect(await screen.findByTestId(`attendance-row-${sampleEventId}`)).toBeVisible();

    // Open detail & correction dialog
    fireEvent.click(screen.getByTestId(`attendance-view-${sampleEventId}`));
    fireEvent.click(await screen.findByTestId("attendance-detail-correct-open"));

    fireEvent.change(screen.getByTestId("attendance-correct-reason"), {
      target: { value: "Confirmed duplicate" },
    });
    fireEvent.click(screen.getByTestId("attendance-correct-confirm"));

    // First attempt fails: dialog stays open and keeps input
    expect(await screen.findByTestId("attendance-correct-submit-error")).toBeVisible();
    expect(screen.getByTestId("attendance-correct-reason")).toHaveValue("Confirmed duplicate");

    // Retry succeeds
    fireEvent.click(screen.getByTestId("attendance-correct-confirm"));
    await waitFor(() => expect(screen.queryByTestId("attendance-correct-dialog")).toBeNull());
    expect(correctCalls).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByTestId("attendance-detail-close"));

    // Geofence tab: update settings and add point
    fireEvent.click(screen.getByTestId("attendance-tab-geofence"));
    const enabledSwitch = await screen.findByTestId("attendance-geofence-enabled");
    fireEvent.click(enabledSwitch);
    fireEvent.change(screen.getByTestId("attendance-geofence-settings-reason"), {
      target: { value: "Enable office check" },
    });
    fireEvent.click(screen.getByTestId("attendance-geofence-settings-save"));
    const confirmDialog = await screen.findByTestId("attendance-geofence-settings-confirm-dialog");
    fireEvent.click(
      within(confirmDialog).getByTestId("attendance-geofence-settings-confirm-apply"),
    );
    await waitFor(() => expect(settingsCalls).toHaveBeenCalledTimes(1));

    // Add point
    fireEvent.click(screen.getByTestId("attendance-geofence-add-point"));
    fireEvent.change(screen.getByTestId("attendance-point-name"), {
      target: { value: "Main Office" },
    });
    fireEvent.change(screen.getByTestId("attendance-point-lat"), {
      target: { value: "28.6139" },
    });
    fireEvent.change(screen.getByTestId("attendance-point-lon"), {
      target: { value: "77.209" },
    });
    fireEvent.click(screen.getByTestId("attendance-point-save"));
    await waitFor(() => expect(createPointCalls).toHaveBeenCalledTimes(1));
  });
});
