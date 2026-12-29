import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SalesError } from "../src/api";
import { App } from "../src/App";
import { formatErrorText } from "../src/components/States";
import { messages } from "../src/messages";
import { createMocks, employee, mockTeam } from "../src/mocks/handlers";
import { buildTrailTimeline, todayIst } from "../src/time";

const origin = "https://sales.example.test";
const server = setupServer();
const originalGeo = navigator.geolocation;

const setGeo = (value: unknown) =>
  Object.defineProperty(navigator, "geolocation", { configurable: true, value });

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  setGeo({
    watchPosition: (ok: PositionCallback) => {
      ok({
        coords: { latitude: 28.6139, longitude: 77.209, accuracy: 10 },
        timestamp: Date.now(),
      } as GeolocationPosition);
      return 1;
    },
    clearWatch: vi.fn(),
  });
  server.use(...createMocks(origin).handlers);
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => {
  server.close();
  setGeo(originalGeo);
});

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="test-location">{loc.pathname + loc.search}</div>;
}

function open(path = "/", permissions: string[] = employee.permissions) {
  server.use(
    http.get(origin + "/sales/me/v1/", () => HttpResponse.json({ ...employee, permissions })),
  );
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <LocationProbe />
      <App origin={origin} />
    </MemoryRouter>,
  );
}

describe("IST date helper", () => {
  it("handles IST midnight edges regardless of UTC date", () => {
    // 2026-12-28T18:29:59Z is 2026-12-28 23:59:59 IST
    expect(todayIst(Date.parse("2026-12-28T18:29:59.000Z"))).toBe("2026-12-28");
    // 2026-12-28T18:30:00Z is 2026-12-29 00:00:00 IST
    expect(todayIst(Date.parse("2026-12-28T18:30:00.000Z"))).toBe("2026-12-29");
  });

  it("merges trail gaps in place between surrounding points", () => {
    const timeline = buildTrailTimeline(
      [
        {
          id: "p1",
          deviceId: "d",
          seq: 1,
          lat: 1,
          lon: 2,
          accuracyM: 10,
          fixTime: "2026-12-29T04:00:00.000Z",
          provider: "gps",
          isMock: false,
          address: "Start",
        },
        {
          id: "p2",
          deviceId: "d",
          seq: 2,
          lat: 1,
          lon: 2,
          accuracyM: 10,
          fixTime: "2026-12-29T04:35:00.000Z",
          provider: "gps",
          isMock: true,
          address: null,
        },
      ],
      [
        {
          startedAt: "2026-12-29T04:00:00.000Z",
          endedAt: "2026-12-29T04:35:00.000Z",
          durationMinutes: 35,
        },
      ],
      false,
    );
    expect(timeline.map((e) => e.kind)).toEqual(["point", "gap", "point"]);
  });
});

describe("permission-based navigation", () => {
  it("shows only Team when user has sales.team.read", async () => {
    open("/", ["sales.team.read"]);
    await screen.findByTestId("sales-team-link");
    expect(screen.queryByTestId("sales-leads-link")).toBeNull();
  });

  it("shows only Leads when user has sales.leads.read", async () => {
    open("/", ["sales.leads.read"]);
    await screen.findByTestId("sales-leads-link");
    expect(screen.queryByTestId("sales-team-link")).toBeNull();
  });

  it("shows both Team and Leads when user has both permissions", async () => {
    open("/", ["sales.team.read", "sales.leads.read"]);
    await screen.findByTestId("sales-team-link");
    await screen.findByTestId("sales-leads-link");
  });
});

describe("Team and Member screens", () => {
  it("marks tail-mapped members view-only and drills down direct reports with breadcrumbs", async () => {
    open("/team");
    await screen.findByTestId("sales-team-table");
    expect(screen.getByTestId(`sales-team-row-tail-${mockTeam[2].employeeId}`)).toHaveTextContent(
      "View only",
    );
    fireEvent.click(screen.getByTestId(`sales-team-row-reports-${mockTeam[0].employeeId}`));
    await waitFor(() =>
      expect(screen.getByTestId("sales-team-breadcrumbs")).toHaveTextContent("Asha Verma"),
    );
    expect(await screen.findByTestId(`sales-team-row-${mockTeam[1].employeeId}`)).toBeVisible();
  });

  it("places gaps between trail points, warns on mock, and uses safe maps link", async () => {
    const memberId = mockTeam[0].employeeId;
    open(`/team/${memberId}`);
    const list = await screen.findByTestId("sales-trail-list");
    const children = within(list).getAllByTestId(/sales-trail-(point|gap)-/);
    expect(children.map((el) => el.getAttribute("data-testid"))).toEqual([
      "sales-trail-point-60000000-0000-4000-8000-000000000001",
      "sales-trail-gap-35",
      "sales-trail-point-60000000-0000-4000-8000-000000000002",
    ]);
    expect(screen.getByTestId("sales-trail-gap-35")).toHaveTextContent("No location for 35 min");
    expect(screen.getByText("Address not found")).toBeVisible();
    expect(
      screen.getByTestId("sales-trail-mock-60000000-0000-4000-8000-000000000002"),
    ).toHaveTextContent("Mock location");
    const mapLink = screen.getByTestId("sales-trail-map-60000000-0000-4000-8000-000000000001");
    expect(mapLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(mapLink.getAttribute("href")).toContain(
      "https://www.google.com/maps/search/?api=1&query=",
    );
  });
});

describe("Leads list and search", () => {
  it("never places RMN in URL or storage during search and shows unsubmitted notice", async () => {
    const rmn = "9876543211";
    open("/leads");
    expect(await screen.findByTestId("sales-leads-search-notice")).toHaveTextContent(
      "only leads not yet submitted for KYC",
    );
    fireEvent.change(screen.getByTestId("sales-leads-rmn-input"), { target: { value: rmn } });
    fireEvent.click(screen.getByTestId("sales-leads-search-submit"));
    await screen.findByTestId("sales-leads-search-active");
    expect(screen.getByTestId("test-location").textContent).not.toContain(rmn);
    expect(JSON.stringify(localStorage)).not.toContain(rmn);
    expect(JSON.stringify(sessionStorage)).not.toContain(rmn);
  });

  it("ignores stale responses when filters change quickly", async () => {
    let resolveSlow!: (value: Response) => void;
    const slowPromise = new Promise<Response>((resolve) => {
      resolveSlow = resolve;
    });
    server.use(
      http.get(origin + "/sales/leads/v1/", ({ request }) => {
        const status = new URL(request.url).searchParams.get("status");
        if (status === "new") {
          return slowPromise;
        }
        return HttpResponse.json({
          total: 1,
          limit: 20,
          offset: 0,
          items: [
            {
              id: "10000000-0000-4000-8000-000000000099",
              customerType: "agent",
              outcome: "onboarding",
              status: "approved",
              customerName: "Fresh Winner",
              shopName: "Winner Shop",
              rmnMasked: "******9999",
              city: "Pune",
              state: "MH",
              pincode: "411001",
              businessType: "kirana",
              businessPotential: "high",
              ownerEmployeeId: mockTeam[0].employeeId,
              ownerName: "Asha Verma",
              ownerEmployeeCode: "EMP101",
              nextVisitAt: null,
              formSubmittedAt: "2026-12-29T04:00:00.000Z",
              kycSubmittedAt: null,
              version: 1,
              createdAt: "2026-12-29T04:00:00.000Z",
              updatedAt: "2026-12-29T04:00:00.000Z",
            },
          ],
        });
      }),
    );

    open("/leads?status=new");
    // Before slow "new" request finishes, apply a new filter "approved"
    fireEvent.mouseDown(await screen.findByTestId("sales-leads-status"));
    fireEvent.click(await screen.findByRole("option", { name: "Approved" }));
    fireEvent.click(screen.getByTestId("sales-leads-apply-filters"));

    await screen.findByTestId("sales-lead-row-link-10000000-0000-4000-8000-000000000099");

    // Now resolve the stale "new" response
    resolveSlow(
      HttpResponse.json({
        total: 1,
        limit: 20,
        offset: 0,
        items: [
          {
            id: "10000000-0000-4000-8000-000000000088",
            customerType: "agent",
            outcome: "prospect",
            status: "new",
            customerName: "Stale Loser",
            shopName: "Stale Shop",
            rmnMasked: "******8888",
            city: "Delhi",
            state: "DL",
            pincode: "110001",
            businessType: "kirana",
            businessPotential: "low",
            ownerEmployeeId: mockTeam[0].employeeId,
            ownerName: "Asha Verma",
            ownerEmployeeCode: "EMP101",
            nextVisitAt: null,
            formSubmittedAt: "2026-12-29T04:00:00.000Z",
            kycSubmittedAt: null,
            version: 1,
            createdAt: "2026-12-29T04:00:00.000Z",
            updatedAt: "2026-12-29T04:00:00.000Z",
          },
        ],
      }),
    );

    // Ensure UI keeps Winner Shop and does not revert to Stale Shop
    await waitFor(() => {
      expect(
        screen.getByTestId("sales-lead-row-link-10000000-0000-4000-8000-000000000099"),
      ).toHaveTextContent("Winner Shop");
      expect(screen.queryByText("Stale Shop")).toBeNull();
    });
  });

  it("shows per-lead error results when bulk remap partially fails", async () => {
    open("/leads");
    await screen.findByTestId("sales-leads-table");
    // Select both LEAD_1 (open) and LEAD_2 (not_interested -> rejected by mock)
    fireEvent.click(
      screen.getByTestId("sales-lead-row-select-10000000-0000-4000-8000-000000000001"),
    );
    fireEvent.click(
      screen.getByTestId("sales-lead-row-select-10000000-0000-4000-8000-000000000002"),
    );
    fireEvent.click(await screen.findByTestId("sales-leads-bulk-remap-open"));

    fireEvent.mouseDown(await screen.findByTestId("sales-leads-bulk-owner-select"));
    fireEvent.click(
      await screen.findByTestId(`sales-leads-bulk-owner-option-${mockTeam[0].employeeId}`),
    );
    fireEvent.change(screen.getByTestId("sales-leads-bulk-remark"), {
      target: { value: "Reassign region" },
    });
    fireEvent.click(screen.getByTestId("sales-leads-bulk-confirm"));

    expect(
      await screen.findByTestId("sales-leads-bulk-result-10000000-0000-4000-8000-000000000002"),
    ).toHaveTextContent("Closed lead cannot be remapped.");
  });
});

describe("Lead detail screen", () => {
  it("loads the shop photo with an object URL and revokes it on unmount", async () => {
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-photo-url");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const view = open("/leads/10000000-0000-4000-8000-000000000001");
    const img = await screen.findByTestId("sales-lead-photo");
    expect(img).toHaveAttribute("src", "blob:mock-photo-url");
    expect(createSpy).toHaveBeenCalledTimes(1);

    view.unmount();
    expect(revokeSpy).toHaveBeenCalledWith("blob:mock-photo-url");
  });

  it("gives the server's reason for a 409 that is not a version conflict", () => {
    const m = messages.en;
    const text = (status: number, code: string) =>
      formatErrorText(new SalesError(status, code, "r", undefined, "Server reason"), m);
    expect(text(409, "LEAD_RMN_EXISTS")).toBe("Server reason");
    expect(text(409, "VERSION_CONFLICT")).toBe(m.conflict);
    expect(text(403, "SALES_LEAD_TAIL_READ_ONLY")).toBe("Server reason");
    expect(text(403, "SALES_LEAD_FORBIDDEN")).toBe(m.forbidden);
  });

  it("names the employee on the page opened from the team list", async () => {
    open("/team");
    const [link] = await screen.findAllByRole("link", {
      name: new RegExp(mockTeam[0].name),
    });
    const name = link.textContent!;
    fireEvent.click(link);
    await screen.findByTestId("sales-member-screen");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(name);
  });

  it("reloads the lead and shows a warning on 409 conflict without resending silently", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-photo-url");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    let detailCalls = 0;
    let actionCalls = 0;

    server.use(
      http.get(origin + "/sales/leads/v1/10000000-0000-4000-8000-000000000001", () => {
        detailCalls++;
        return HttpResponse.json({
          id: "10000000-0000-4000-8000-000000000001",
          customerType: "agent",
          outcome: "prospect",
          status: "new",
          customerName: "Kiran Patel",
          shopName: "Patel Telecom",
          rmn: "9876543211",
          rmnMasked: "******3211",
          shopPhotoFileId: "20000000-0000-4000-8000-000000000001",
          latitude: 28.6139,
          longitude: 77.209,
          accuracyM: 12,
          locationFixAt: "2026-12-29T04:10:00.000Z",
          shopAddress: "14 Connaught Place",
          district: "New Delhi",
          city: "New Delhi",
          state: "Delhi",
          pincode: "110001",
          businessType: "telecom",
          businessTypeLabel: "Telecom Shop",
          businessPotential: "high",
          businessPotentialLabel: "High",
          productsInterested: ["bbps"],
          productsInterestedLabels: ["BBPS"],
          competitor: null,
          remarks: null,
          email: null,
          alternateMobile: null,
          alternateMobileMasked: null,
          ownerEmployeeId: mockTeam[0].employeeId,
          ownerName: "Asha Verma",
          ownerEmployeeCode: "EMP101",
          createdByEmployeeId: mockTeam[0].employeeId,
          nextVisitAt: null,
          formSubmittedAt: "2026-12-29T04:15:00.000Z",
          kycSubmittedAt: null,
          applicationId: null,
          agentId: null,
          version: detailCalls === 1 ? 1 : 2,
          createdAt: "2026-12-29T04:15:00.000Z",
          updatedAt: "2026-12-29T04:15:00.000Z",
          events: [],
        });
      }),
      http.post(
        origin + "/sales/leads/v1/10000000-0000-4000-8000-000000000001/not-interested",
        () => {
          actionCalls++;
          return HttpResponse.json(
            { code: "VERSION_CONFLICT", requestId: "req-409-test" },
            { status: 409 },
          );
        },
      ),
    );

    open("/leads/10000000-0000-4000-8000-000000000001");
    await screen.findByTestId("sales-lead-action-not-interested");
    fireEvent.click(screen.getByTestId("sales-lead-action-not-interested"));
    fireEvent.change(await screen.findByTestId("sales-lead-action-remark"), {
      target: { value: "Changed mind" },
    });
    fireEvent.click(screen.getByTestId("sales-lead-action-confirm"));

    expect(await screen.findByTestId("sales-lead-conflict")).toHaveTextContent("req-409-test");
    await waitFor(() => expect(detailCalls).toBe(2));
    expect(actionCalls).toBe(1);
  });
});

describe("Joiners and visits", () => {
  const id = "30000000-0000-4000-8000-000000000000";
  const blocked = "30000000-0000-4000-8000-000000000001";
  const visit = "40000000-0000-4000-8000-000000000000";
  const list = origin + "/sales/joiners/v1/";
  const search = (value: string) => {
    fireEvent.change(screen.getByTestId("sales-joiners-search-input"), { target: { value } });
    fireEvent.click(screen.getByTestId("sales-joiners-search-submit"));
  };

  it("hides the menu and blocks direct entry without joiner access", async () => {
    open("/joiners", ["sales.leads.read"]);
    await screen.findByTestId("sales-joiners-no-permission");
    expect(screen.queryByTestId("sales-joiners-link")).toBeNull();
  });
  it("shows joiners by permission and keeps lead and visit access separate", async () => {
    open("/", ["sales.joiners.read"]);
    fireEvent.click(await screen.findByTestId("sales-joiners-link"));
    const row = await screen.findByTestId("sales-joiner-row-" + blocked);
    expect(row).toHaveTextContent("Blocked");
    expect(row).toHaveTextContent("Not visited yet");
    fireEvent.click(screen.getByTestId("sales-joiner-link-" + blocked));
    await screen.findByText(messages.en.lead.locationHeading);
    expect(screen.queryByTestId("sales-joiner-lead")).toBeNull();
    expect(screen.queryByTestId("sales-joiner-photo")).toBeNull();
    expect(screen.queryByTestId("sales-visits")).toBeNull();
  });
  it("keeps approved IST days and owner in the URL and the term only in the POST body", async () => {
    open("/joiners");
    await screen.findByTestId("sales-joiner-row-" + blocked);
    fireEvent.mouseDown(screen.getByTestId("sales-joiners-owner-select"));
    fireEvent.click(
      await screen.findByTestId("sales-joiners-owner-option-" + mockTeam[0].employeeId),
    );
    const day = "2026-12-27";
    for (const field of ["from", "to"])
      fireEvent.change(screen.getByTestId(`sales-joiners-${field}-date`), {
        target: { value: day },
      });
    fireEvent.click(screen.getByTestId("sales-joiners-apply-filters"));
    await screen.findByTestId("sales-joiner-row-" + id);
    expect(screen.queryByTestId("sales-joiner-row-" + blocked)).toBeNull();
    const term = "PrivateSearch";
    let matches = false;
    server.use(
      http.post(list + "search", async ({ request }) => {
        const body = (await request.json()) as Record<string, string>;
        matches =
          request.url === list + "search" &&
          body.query === term &&
          body.ownerId === mockTeam[0].employeeId &&
          body.fromDate === day &&
          body.toDate === day;
        return HttpResponse.json({ items: [], nextCursor: null, limit: 20 });
      }),
    );
    search(term);
    await screen.findByTestId("sales-joiners-empty");
    expect(matches).toBe(true);
    expect(screen.getByTestId("test-location").textContent).toBe(
      `/joiners?ownerId=${mockTeam[0].employeeId}&fromDate=${day}&toDate=${day}`,
    );
  });
  it("deduplicates overlapping pages and ignores a late search", async () => {
    const first = {
      agentId: id,
      customerName: "First",
      shopName: "Shop",
      agentStatus: "active",
      approvedAt: "2026-12-28T00:00:00Z",
      lastVisitAt: null,
    };
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let started = false;
    server.use(
      http.get(list, ({ request }) => {
        const more = new URL(request.url).searchParams.get("cursor") === "next";
        return HttpResponse.json({
          items: more ? [first, { ...first, agentId: blocked }] : [first],
          nextCursor: more ? null : "next",
          limit: 2,
        });
      }),
      http.post(list + "search", async ({ request }) => {
        const { query } = (await request.json()) as { query: string };
        if (query === "older") {
          started = true;
          await pending;
        }
        return HttpResponse.json({
          items: [{ ...first, customerName: query }],
          nextCursor: null,
          limit: 20,
        });
      }),
    );
    open("/joiners");
    fireEvent.click(await screen.findByTestId("sales-joiners-load-more"));
    await screen.findByTestId("sales-joiner-row-" + blocked);
    expect(screen.getAllByTestId(/sales-joiner-row-/)).toHaveLength(2);
    search("older");
    await waitFor(() => expect(started).toBe(true));
    search("newer");
    await screen.findByText("newer");
    release();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(screen.getByTestId("sales-joiner-row-" + id)).toHaveTextContent("newer");
  });
  it("pages visits newest first and revokes both the shop and requested visit photos", async () => {
    const create = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValueOnce("blob:shop")
      .mockReturnValue("blob:visit");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const view = open("/joiners/" + id);
    await screen.findByTestId("sales-joiner-photo");
    expect(screen.getByTestId("sales-joiner-lead")).toHaveAttribute(
      "href",
      "/leads/20000000-0000-4000-8000-000000000000",
    );
    await screen.findByText("120 m from the shop");
    fireEvent.click(screen.getByTestId("sales-visits-load-more"));
    await screen.findByText("Distance not known");
    expect(screen.getAllByTestId(/sales-visit-row-/)[0]).toHaveTextContent("120 m from the shop");
    expect(create).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("sales-visit-photo-" + visit + "-show"));
    expect(await screen.findByTestId("sales-visit-photo-" + visit)).toHaveAttribute(
      "src",
      "blob:visit",
    );
    view.unmount();
    expect(revoke).toHaveBeenCalledWith("blob:visit");
    expect(revoke).toHaveBeenCalledWith("blob:shop");
  });
  it("loads visit history for a lead", async () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:lead");
    open("/leads/10000000-0000-4000-8000-000000000001");
    expect(await screen.findByTestId("sales-visit-row-" + visit)).toHaveTextContent("Met owner");
  });
  it("retries a forbidden list and shows a missing joiner safely", async () => {
    server.use(
      http.get(list, () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }), {
        once: true,
      }),
    );
    const view = open("/joiners");
    expect(await screen.findByTestId("sales-joiners-error")).toHaveTextContent(
      messages.en.forbidden,
    );
    fireEvent.click(screen.getByTestId("sales-joiners-retry"));
    await screen.findByTestId("sales-joiner-row-" + id);
    view.unmount();
    open("/joiners/30000000-0000-4000-8000-000000000009");
    expect(await screen.findByTestId("sales-joiner-error")).toHaveTextContent(messages.en.notFound);
  });
  it("shows attendance name and code on a direct day link", async () => {
    const member = mockTeam[1];
    open("/team/" + member.employeeId);
    await screen.findByRole("heading", {
      level: 1,
      name: `${member.name} (${member.employeeCode})`,
    });
  });
});

describe("Overdue loans", () => {
  const list = origin + "/sales/overdue/v1/";
  const id = "50000000-0000-4000-8000-000000000000";
  const other = "50000000-0000-4000-8000-000000000001";
  const visit = "60000000-0000-4000-8000-000000000000";
  const field = (key: string, value: string) =>
    fireEvent.change(screen.getByTestId("sales-overdue-" + key), { target: { value } });
  const click = (key: string) => fireEvent.click(screen.getByTestId("sales-overdue-" + key));
  const search = (value: string) => {
    field("search-input", value);
    click("search-submit");
  };

  it.each(["/overdue", "/overdue/" + id])(
    "blocks direct access to %s without read permission",
    async (path) => {
      open(path, ["sales.overdue.capture"]);
      await screen.findByTestId("sales-overdue-no-permission");
      expect(screen.queryByTestId("sales-overdue-link")).toBeNull();
    },
  );
  it("shows the menu with read permission and uses the mask on list and restricted detail", async () => {
    open("/", ["sales.overdue.read"]);
    await screen.findByTestId("sales-overdue-link");
    click("link");
    const row = await screen.findByTestId("sales-overdue-row-" + id);
    expect(row).toHaveTextContent("******4321");
    expect(row).toHaveTextContent("₹1,234.56");
    expect(row).toHaveTextContent("₹50.10");
    expect(row).toHaveTextContent("29 Dec 2026");
    expect(screen.queryByTestId("sales-overdue-owner-picker")).toBeNull();
    click("load-more");
    await screen.findByTestId("sales-overdue-row-" + other);
    click("detail-link-" + other);
    expect(await screen.findByTestId("sales-overdue-details")).toHaveTextContent("******4321");
    expect(screen.queryByTestId("sales-overdue-map")).toBeNull();
    await screen.findByTestId("sales-overdue-history-empty");
    await screen.findByTestId("sales-overdue-figure-0");
  });
  it("stores only filters in the URL and submits private search in the POST body", async () => {
    open("/overdue");
    await screen.findByTestId("sales-overdue-row-" + id);
    fireEvent.mouseDown(screen.getByTestId("sales-overdue-owner-select"));
    fireEvent.click(
      await screen.findByTestId("sales-overdue-owner-option-" + mockTeam[0].employeeId),
    );
    field("min-dpd", "0");
    field("max-dpd", "40");
    field("disbursal-month", "2026-09");
    field("not-contacted-since", "2026-12-29");
    click("apply-filters");
    await screen.findByTestId("sales-overdue-row-" + id);
    const term = "PrivateTerm";
    let valid = false;
    server.use(
      http.post(list + "search", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        valid =
          request.url === list + "search" &&
          body.query === term &&
          body.maxDpd === 40 &&
          body.minDpd === 0 &&
          body.ownerId === mockTeam[0].employeeId &&
          body.disbursalMonth === "2026-09" &&
          body.notContactedSince === "2026-12-29";
        return HttpResponse.json({ items: [], limit: 20, nextCursor: null });
      }),
    );
    search(term);
    await screen.findByTestId("sales-overdue-empty");
    expect(valid).toBe(true);
    expect(screen.getByTestId("test-location").textContent).toBe(
      `/overdue?ownerId=${mockTeam[0].employeeId}&minDpd=0&maxDpd=40&disbursalMonth=2026-09&notContactedSince=2026-12-29`,
    );
    expect(JSON.stringify([localStorage, sessionStorage]).includes(term)).toBe(false);
  });

  it("deduplicates overlapping cursors and ignores a late search", async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    let started = false;
    const first = {
      id,
      customerName: "First",
      loanId: "LN",
      overdueAmountPaise: 100,
      ediPaise: null,
      asOfDate: "2026-12-29",
    };
    server.use(
      http.get(list, ({ request }) => {
        const more = new URL(request.url).searchParams.get("cursor") === "next";
        return HttpResponse.json({
          items: more ? [first, { ...first, id: other }] : [first],
          nextCursor: more ? null : "next",
          limit: 2,
        });
      }),
      http.post(list + "search", async ({ request }) => {
        const { query } = (await request.json()) as { query: string };
        if (query === "old") {
          started = true;
          await pending;
        }
        return HttpResponse.json({
          items: [{ ...first, customerName: query }],
          nextCursor: null,
          limit: 1,
        });
      }),
    );
    open("/overdue");
    await screen.findByTestId("sales-overdue-load-more");
    click("load-more");
    await screen.findByTestId("sales-overdue-row-" + other);
    expect(screen.getAllByTestId(/sales-overdue-row-/)).toHaveLength(2);
    search("old");
    await waitFor(() => expect(started).toBe(true));
    search("new");
    await screen.findByText("new");
    release();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(screen.getByTestId("sales-overdue-row-" + id)).toHaveTextContent("new");
  });
  it("shows permitted detail, pages newest first, and revokes both requested photos", async () => {
    const create = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValueOnce("blob:proof")
      .mockReturnValue("blob:shop");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const view = open("/overdue/" + id);
    const details = await screen.findByTestId("sales-overdue-details");
    expect(details.textContent?.includes("9876544321")).toBe(true);
    expect(screen.getByTestId("sales-overdue-map")).toHaveAttribute("target", "_blank");
    const row = await screen.findByTestId("sales-overdue-interaction-" + visit);
    expect(row).toHaveTextContent("Customer says they paid Rs 234.50");
    expect(row).toHaveTextContent("125 m from the shop");
    expect(row).toHaveTextContent(/01:30 pm/i);
    expect(row).toHaveTextContent("Met customer");
    expect(create).not.toHaveBeenCalled();
    click("proof-" + visit + "-show");
    await screen.findByTestId("sales-overdue-proof-" + visit);
    click("shop-" + visit + "-show");
    await screen.findByTestId("sales-overdue-shop-" + visit);
    click("history-load-more");
    await screen.findByText(/Shop closed/);
    const rows = screen.getAllByTestId(/sales-overdue-interaction-/);
    expect(rows[0]).toHaveTextContent("Visit");
    expect(rows[1]).toHaveTextContent("Call later");
    expect(rows[1]).toHaveTextContent("Next date");
    expect(screen.getAllByTestId(/sales-overdue-figure-/)).toHaveLength(2);
    expect(screen.getByTestId("sales-overdue-figure-1")).toHaveTextContent("₹1,000.00");
    view.unmount();
    expect(revoke).toHaveBeenCalledWith("blob:proof");
    expect(revoke).toHaveBeenCalledWith("blob:shop");
  });
  it("keeps upload history for loans that left the list", async () => {
    open("/overdue/50000000-0000-4000-8000-000000000002");
    await screen.findByTestId("sales-overdue-delisted");
    expect(await screen.findByTestId("sales-overdue-figure-0")).toHaveTextContent("Off the list");
  });
  it("retries a forbidden list and reports missing detail", async () => {
    server.use(
      http.get(list, () => HttpResponse.json({}, { status: 403 }), { once: true }),
      http.get(list + id, () => HttpResponse.json({}, { status: 404 })),
    );
    open("/overdue");
    expect(await screen.findByTestId("sales-overdue-error")).toHaveTextContent(
      messages.en.forbidden,
    );
    click("retry");
    await screen.findByTestId("sales-overdue-row-" + id);
    click("detail-link-" + id);
    expect(await screen.findByTestId("sales-overdue-error")).toHaveTextContent(
      messages.en.notFound,
    );
  });
  it("reloads history labels in Hindi", async () => {
    open("/overdue/" + id);
    await screen.findByTestId("sales-overdue-interaction-" + visit);
    fireEvent.click(screen.getByTestId("sales-language"));
    await screen.findByText(/मुलाक़ात हुई/);
    await screen.findByText(/ग्राहक के अनुसार भुगतान की राशि ₹ 234.50/);
    click("history-load-more");
    await screen.findByText(/दुकान बंद/);
  });
  it("returns to sign-in on a 401 during search", async () => {
    server.use(
      http.post(list + "search", () =>
        HttpResponse.json({ code: "SESSION_EXPIRED" }, { status: 401 }),
      ),
    );
    open("/overdue");
    await screen.findByTestId("sales-overdue-row-" + id);
    search("example");
    expect(await screen.findByTestId("sales-session")).toHaveTextContent(messages.en.expired);
    expect(screen.queryByTestId("sales-overdue-screen")).toBeNull();
  });
  it("gates a rejected location on history and reloads on retry", async () => {
    server.use(
      http.get(
        list + id + "/history",
        () => HttpResponse.json({ code: "LOCATION_STALE" }, { status: 428 }),
        { once: true },
      ),
    );
    open("/overdue/" + id);
    fireEvent.click(await screen.findByTestId("location-gate-retry"));
    await screen.findByTestId("sales-overdue-interaction-" + visit);
  });
});

describe("Daily activity", () => {
  const person = mockTeam[0].employeeId;
  const list = origin + "/sales/dsr/v1/";
  const at = () => screen.getByTestId("test-location").textContent;
  const click = (key: string) => fireEvent.click(screen.getByTestId("sales-dsr-" + key));
  const type = (key: string, value: string) =>
    fireEvent.change(screen.getByTestId("sales-dsr-" + key), { target: { value } });

  it.each(["/activity", "/activity/" + person])(
    "blocks %s and hides the menu without permission",
    async (path) => {
      open(path, ["sales.team.read"]);
      await screen.findByTestId("sales-dsr-no-permission");
      expect(screen.queryByTestId("sales-dsr-link")).toBeNull();
    },
  );

  it("starts on today, pages employees and calls payments the customer's word", async () => {
    open("/", ["sales.dsr.read"]);
    fireEvent.click(await screen.findByTestId("sales-dsr-link"));
    const row = await screen.findByTestId("sales-dsr-table-row-" + person);
    expect(row).toHaveTextContent("no punch out");
    expect(row).toHaveTextContent("1,250.50");
    expect(screen.getByText(messages.en.dsr.paymentNote)).toBeVisible();
    expect(screen.getByTestId("sales-dsr-fromDate")).toHaveValue(todayIst());
    expect(screen.queryByTestId("sales-dsr-employee-picker")).toBeNull();
    click("load-more");
    await waitFor(() =>
      expect(screen.getAllByTestId(/sales-dsr-table-row-/)).toHaveLength(mockTeam.length),
    );
  });

  it("checks the range before asking and keeps it in the URL", async () => {
    const asked: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.url.startsWith(list)) asked.push(new URL(request.url).search);
    });
    open("/activity");
    await screen.findByTestId("sales-dsr-table");
    const before = asked.length;
    type("fromDate", "2026-01-01");
    type("toDate", "2026-02-01");
    click("apply");
    expect(await screen.findByText(messages.en.dsr.rangeError)).toBeVisible();
    expect(asked).toHaveLength(before);
    type("toDate", "2026-01-31");
    click("apply");
    await waitFor(() => expect(at()).toBe("/activity?fromDate=2026-01-01&toDate=2026-01-31"));
    await waitFor(() => expect(asked.at(-1)).toBe("?fromDate=2026-01-01&toDate=2026-01-31"));
    fireEvent.click(await screen.findByTestId("sales-dsr-link-" + person));
    await screen.findByTestId("sales-dsr-totals");
    expect(at()).toBe(`/activity/${person}?fromDate=2026-01-01&toDate=2026-01-31`);
    expect(screen.getAllByTestId(/sales-dsr-days-row-/)).toHaveLength(31);
    server.events.removeAllListeners();
  });

  it("opens one day of a range with its activities, links and hidden subjects", async () => {
    open(`/activity/${person}?fromDate=2026-01-01&toDate=2026-01-03`);
    await screen.findByTestId("sales-dsr-days");
    expect(screen.queryByTestId("sales-dsr-activities")).toBeNull();
    click("day-2026-01-02");
    const cards = await screen.findAllByTestId("sales-dsr-activity");
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent(messages.en.dsr.subjectHidden);
    expect(within(cards[0]).queryByRole("link")).toBeNull();
    expect(within(cards[1]).getByRole("link").getAttribute("href")).toMatch(/^\/leads\//);
    expect(cards[1]).toHaveTextContent("42 m");
    click("activities-load-more");
    await waitFor(() => expect(screen.getAllByTestId("sales-dsr-activity")).toHaveLength(3));
    expect(screen.getByTestId("sales-dsr-day-2026-01-02")).toHaveAttribute("aria-current", "date");
  });

  it("falls back to today for dates that cannot be used and shows Hindi", async () => {
    open(`/activity/${person}?fromDate=2026-02-30&toDate=2999-01-01&date=2026-01-01`);
    await screen.findByTestId("sales-dsr-activities");
    expect(screen.getByTestId("sales-dsr-toDate")).toHaveValue(todayIst());
    expect(screen.queryByTestId("sales-dsr-days")).toBeNull();
    fireEvent.click(screen.getByTestId("sales-language"));
    expect(await screen.findByText(messages.hi.dsr.paymentNote)).toBeVisible();
  });

  it("explains an employee outside the team and retries", async () => {
    open("/activity/00000000-0000-4000-8000-000000000099");
    expect(await screen.findByTestId("sales-dsr-detail-error")).toHaveTextContent(
      messages.en.notFound,
    );
    server.use(
      http.get(list + ":id", () => HttpResponse.json({ code: "NOT_READY" }, { status: 503 })),
    );
    click("detail-retry");
    await waitFor(() =>
      expect(screen.getByTestId("sales-dsr-detail-error")).toHaveTextContent(messages.en.error),
    );
  });
});

describe("Dynamic reports", () => {
  const base = origin + "/sales/reports/v1/";
  const detail = base + "demo";
  const route = "/reports/demo";
  const header = { id: "demo", name: "Daily", group: "Z", versionId: "v1" };
  const amount = {
    key: "amount",
    label: "Amount",
    kind: "number",
    valueType: "money",
    required: true,
    options: [],
  };
  const note = { ...amount, key: "note", label: "Note", kind: "text", valueType: "text" };
  const range = {
    label: "Period",
    mode: "range",
    maxDays: 31,
    required: true,
    start: { from: "2026-12-01", to: "2026-12-02" },
  };
  const definition = {
    ...header,
    filters: [],
    date: null,
    levels: [{ columns: [{ type: "text", label: "Area" }] }],
    output: { table: true, download: true, background: true },
  };
  const empty = { items: [], nextCursor: null, capped: false };
  const click = (id: string) => fireEvent.click(screen.getByTestId("sales-report-" + id));
  const input = (id: string, value: string) =>
    fireEvent.change(screen.getByTestId("sales-report-" + id), { target: { value } });
  function setup(
    overrides: object = {},
    response: () => Response = () => HttpResponse.json(empty),
  ) {
    const requests: unknown[] = [];
    server.use(
      http.get(detail, () => HttpResponse.json({ ...definition, ...overrides })),
      http.post(detail + "/run", async ({ request }) => {
        requests.push(await request.json());
        return response();
      }),
    );
    open(route);
    return requests;
  }

  it.each(["/reports", route])(
    "hides the link and route without read permission at %s",
    async (path) => {
      open(path, ["sales.dsr.read"]);
      await screen.findByTestId("sales-unknown");
      expect(screen.queryByTestId("sales-reports-link")).toBeNull();
      expect(screen.queryByTestId("sales-reports-screen")).toBeNull();
    },
  );

  it("groups the list in response order and opens a report", async () => {
    server.use(
      http.get(base, () =>
        HttpResponse.json({
          items: [
            header,
            { ...header, id: "two", group: "A", name: "Weekly" },
            { ...header, id: "three", name: "Monthly" },
          ],
        }),
      ),
    );
    open("/", ["sales.reports.read"]);
    fireEvent.click(await screen.findByTestId("sales-reports-link"));
    const group = await screen.findByTestId("sales-reports-group-0");
    expect(
      within(group)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Daily", "Monthly"]);
    expect(screen.getByTestId("sales-reports-group-1")).toHaveTextContent("Weekly");
    fireEvent.click(screen.getByTestId("sales-reports-item-demo"));
    await screen.findByTestId("sales-report-table");
    expect(screen.getByTestId("test-location")).toHaveTextContent(route);
  });

  it("shows the empty list, offline notice and retry", async () => {
    let first = true;
    server.use(
      http.get(base, () => {
        if (first) {
          first = false;
          return HttpResponse.error();
        }
        return HttpResponse.json({ items: [] });
      }),
    );
    open("/reports");
    await screen.findByTestId("sales-reports-error");
    vi.spyOn(navigator, "onLine", "get").mockReturnValueOnce(false);
    fireEvent(window, new Event("offline"));
    expect(screen.getByTestId("sales-reports-offline")).toBeVisible();
    fireEvent(window, new Event("online"));
    fireEvent.click(screen.getByTestId("sales-reports-retry"));
    await screen.findByTestId("sales-reports-empty");
  });

  it("blocks missing inputs, converts integer paise exactly and submits a range privately", async () => {
    const requests = setup({ filters: [amount, note], date: { ...range, start: null } });
    await screen.findByTestId("sales-report-form");
    click("run");
    expect(screen.getAllByText(messages.en.reports.required)).toHaveLength(3);
    expect(requests).toHaveLength(0);
    input("filter-0-min", "0.29");
    input("filter-0-max", "123456.7");
    input("filter-1-text", " example ");
    input("from", range.start.from);
    input("to", range.start.to);
    click("run");
    await screen.findByTestId("sales-report-empty");
    expect(requests).toEqual([
      {
        versionId: "v1",
        path: [],
        limit: 20,
        date: range.start,
        filters: [
          { key: "amount", min: 29, max: 12345670 },
          { key: "note", text: "example" },
        ],
      },
    ]);
    expect(screen.getByTestId("test-location").textContent).toBe(route);
  });

  it("starts with the configured month, then submits a new month", async () => {
    const requests = setup({ date: { ...range, mode: "month", start: { month: "2026-11" } } });
    await screen.findByTestId("sales-report-empty");
    input("month", "2026-12");
    click("run");
    await waitFor(() =>
      expect(requests).toMatchObject([
        { date: { month: "2026-11" } },
        { date: { month: "2026-12" } },
      ]),
    );
  });

  it("drops a late lookup answer and sends selected values", async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const searches: string[] = [];
    server.use(
      http.post(detail + "/lookup", async ({ request }) => {
        const { search } = (await request.json()) as { search: string };
        searches.push(search);
        if (search === "old") await pending;
        return HttpResponse.json({ items: [{ label: search, value: "id-" + search }] });
      }),
    );
    const requests = setup({ filters: [{ ...note, kind: "lookup" }] });
    const field = await screen.findByTestId("sales-report-filter-0");
    fireEvent.focus(field);
    input("filter-0", "old");
    await waitFor(() => expect(searches).toEqual(["old"]));
    input("filter-0", "new");
    await screen.findByRole("option", { name: "new" });
    release();
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(screen.queryByRole("option", { name: "old" })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "new" }));
    click("run");
    await screen.findByTestId("sales-report-empty");
    expect(requests).toMatchObject([{ filters: [{ key: "note", values: ["id-new"] }] }]);
  });

  it("selects multiple options and removes one", async () => {
    const requests = setup({
      filters: [
        {
          ...note,
          kind: "select",
          options: ["A", "B", "C"].map((value) => ({ value, label: value })),
        },
      ],
    });
    await screen.findByTestId("sales-report-form");
    for (const name of ["A", "B", "C"]) {
      fireEvent.mouseDown(screen.getByTestId("sales-report-filter-0"));
      fireEvent.click(await screen.findByRole("option", { name }));
    }
    click("filter-0-remove-1");
    click("run");
    await screen.findByTestId("sales-report-empty");
    expect(requests).toMatchObject([{ filters: [{ values: ["A", "C"] }] }]);
  });

  it("appends, drills with the opaque key, and restores both pages without refetching", async () => {
    const key = '["a/b",null,"  +%"]';
    const pages = [
      {
        ...empty,
        items: [{ cells: ["North", "900719925474099329", null], key: null }],
        nextCursor: 20,
      },
      { ...empty, items: [{ cells: ["South", "29", "3"], key }], capped: true },
      { ...empty, items: [{ cells: ["2026-12-28T19:00:00Z"], key: null }] },
    ];
    const requests = setup(
      {
        date: range,
        levels: [
          {
            columns: [
              { type: "text", label: "Area" },
              { type: "money", label: "Value" },
              { type: "number", label: "Qty" },
            ],
          },
          { columns: [{ type: "datetime", label: "When" }] },
        ],
      },
      () => HttpResponse.json(pages.shift()),
    );
    await screen.findByRole("columnheader", { name: "Value" });
    expect(screen.getByTestId("sales-report-row-0")).toHaveTextContent(
      "₹9,00,71,99,25,47,40,993.29",
    );
    expect(screen.getByText("—")).toBeVisible();
    click("load-more");
    await screen.findByTestId("sales-report-capped");
    fireEvent.click(screen.getByRole("button", { name: "Open South" }));
    await screen.findByRole("columnheader", { name: "When" });
    expect(screen.getByTestId("sales-report-row-0")).toHaveTextContent("29 Dec 2026");
    click("level-0");
    expect(screen.getByText("North")).toBeVisible();
    expect(screen.getByText("South")).toBeVisible();
    expect(requests).toMatchObject([
      { date: range.start, path: [] },
      { cursor: 20, path: [] },
      { path: [key] },
    ]);
    expect(requests[2]).not.toHaveProperty("cursor");
  });
  it("reloads an updated definition, clears the form and resets drill-down", async () => {
    let reads = 0;
    const bodies: unknown[] = [];
    server.use(
      http.get(detail, () =>
        HttpResponse.json({
          ...definition,
          filters: [note],
          levels: [...definition.levels, ...definition.levels],
          versionId: "v" + ++reads,
        }),
      ),
      http.post(detail + "/run", async ({ request }) => {
        bodies.push(await request.json());
        return bodies.length === 2
          ? HttpResponse.json({ code: "SALES_REPORT_CHANGED" }, { status: 409 })
          : HttpResponse.json({ ...empty, items: [{ cells: ["X"], key: "opaque" }] });
      }),
    );
    open(route);
    await screen.findByTestId("sales-report-form");
    input("filter-0-text", "first");
    click("run");
    fireEvent.click(await screen.findByTestId("sales-report-open-0"));
    await screen.findByTestId("sales-report-changed");
    expect(await screen.findByTestId("sales-report-filter-0-text")).toHaveValue("");
    expect(screen.queryByTestId("sales-report-table")).toBeNull();
    input("filter-0-text", "second");
    click("run");
    await screen.findByTestId("sales-report-table");
    expect(bodies[2]).toMatchObject({ versionId: "v2", path: [], filters: [{ text: "second" }] });
  });

  it("shows each server validation message under its input", async () => {
    setup({ date: range, filters: [{ ...note, required: false }] }, () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          fieldErrors: { "filters.note": "Check note", date: "Check period" },
        },
        { status: 422 },
      ),
    );
    await screen.findByText("Check note");
    expect(screen.getByTestId("sales-report-filter-0-text")).toHaveAccessibleDescription(
      "Check note",
    );
    expect(screen.getByTestId("sales-report-from")).toHaveAccessibleDescription("Check period");
  });

  it("prepares a file for a report that is too slow for the screen", async () => {
    const asked: unknown[] = [];
    server.use(
      http.post(detail + "/exports", async ({ request }) => {
        asked.push(await request.json());
        return HttpResponse.json({ code: "SALES_REPORT_EXPORT_BUSY" }, { status: 409 });
      }),
    );
    const output = { table: true, download: false, background: true };
    const requests = setup({ output }, () =>
      HttpResponse.json({ code: "SALES_REPORT_TOO_LARGE" }, { status: 503 }),
    );
    await screen.findByText(messages.en.reports.tooLarge);
    click("prepare");
    await screen.findByTestId("sales-report-file-error");
    const { limit: _limit, ...body } = requests[0] as { limit: number };
    expect(_limit).toBe(20);
    expect(asked).toEqual([body]);
  });

  it("retries a report that was too large", async () => {
    let attempts = 0;
    const requests = setup({}, () =>
      ++attempts === 1
        ? HttpResponse.json({ code: "SALES_REPORT_TOO_LARGE" }, { status: 503 })
        : HttpResponse.json(empty),
    );
    await screen.findByText(messages.en.reports.tooLarge);
    click("run-retry");
    await screen.findByTestId("sales-report-empty");
    expect(requests[1]).toEqual(requests[0]);
  });

  it.each([true, false])("handles a file-only report (table enabled %s)", async (table) => {
    const downloads: unknown[] = [];
    server.use(
      http.post(detail + "/download", async ({ request }) => {
        downloads.push(await request.json());
        return new HttpResponse("\uFEFFArea\r\nNorth", {
          headers: { "Content-Type": "text/csv; charset=utf-8" },
        });
      }),
    );
    const requests = setup(
      { output: { table, download: true, background: true }, filters: [note] },
      () => HttpResponse.json({ code: "SALES_REPORT_FILE_ONLY" }, { status: 409 }),
    );
    await screen.findByTestId("sales-report-form");
    if (table) {
      input("filter-0-text", "hello");
      click("run");
      await waitFor(() => expect(requests).toHaveLength(1));
      await screen.findByTestId("sales-report-file-only");
    } else {
      await screen.findByTestId("sales-report-file-only");
      expect(requests).toHaveLength(0);
    }
    const form = await screen.findByTestId("sales-report-form");
    expect(within(form).queryByTestId("sales-report-run")).toBeNull();
    input("filter-0-text", "");
    click("download");
    expect(await screen.findByText(messages.en.reports.required)).toBeVisible();
    expect(downloads).toHaveLength(0);
    input("filter-0-text", "valid");
    click("download");
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]).toEqual({
      versionId: "v1",
      filters: [{ key: "note", text: "valid" }],
      path: [],
    });
    expect(downloads[0]).not.toHaveProperty("limit");
    expect(downloads[0]).not.toHaveProperty("cursor");
  });

  it("shows Download and Prepare file buttons strictly from output flags", async () => {
    setup({ output: { table: true, download: false, background: false } });
    await screen.findByTestId("sales-report-empty");
    expect(screen.queryByTestId("sales-report-download")).toBeNull();
    expect(screen.queryByTestId("sales-report-prepare")).toBeNull();
  });

  it("shows only Download when background is false, and only Prepare file when download is false", async () => {
    setup({ output: { table: true, download: true, background: false } });
    await screen.findByTestId("sales-report-empty");
    expect(screen.getByTestId("sales-report-download")).toBeVisible();
    expect(screen.queryByTestId("sales-report-prepare")).toBeNull();
  });

  it("sends applied filters, not unsaved edits, and prevents double tap", async () => {
    const downloads: unknown[] = [];
    const exportsReq: unknown[] = [];
    let releaseDownload!: () => void;
    const downloadGate = new Promise<void>((resolve) => {
      releaseDownload = resolve;
    });
    const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:csv-1");
    const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    server.use(
      http.post(detail + "/download", async ({ request }) => {
        downloads.push(await request.json());
        await downloadGate;
        return new HttpResponse("\uFEFFArea\r\nNorth", {
          headers: { "Content-Type": "text/csv; charset=utf-8" },
        });
      }),
      http.post(detail + "/exports", async ({ request }) => {
        exportsReq.push(await request.json());
        return HttpResponse.json(
          {
            id: "exp-1",
            reportId: "demo",
            name: "Daily",
            status: "queued",
            failure: null,
            rowCount: null,
            capped: false,
            createdAt: "2026-12-29T06:00:00Z",
            expiresAt: null,
          },
          { status: 202 },
        );
      }),
    );
    setup({ filters: [note] });
    await screen.findByTestId("sales-report-form");
    input("filter-0-text", "applied");
    click("run");
    await screen.findByTestId("sales-report-empty");
    input("filter-0-text", "unsaved");
    click("download");
    click("download");
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]).toEqual({
      versionId: "v1",
      filters: [{ key: "note", text: "applied" }],
      path: [],
    });
    releaseDownload();
    await waitFor(() => expect(createUrl).toHaveBeenCalledTimes(1));
    expect(anchorClick).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(revokeUrl).toHaveBeenCalledWith("blob:csv-1"), { timeout: 2000 });
    click("prepare");
    await screen.findByTestId("sales-report-file-prepared");
    expect(exportsReq).toEqual([
      {
        versionId: "v1",
        filters: [{ key: "note", text: "applied" }],
        path: [],
      },
    ]);
    createUrl.mockRestore();
    revokeUrl.mockRestore();
    anchorClick.mockRestore();
  });

  it("offers background file when direct download is too long and shows busy state", async () => {
    let busy = true;
    server.use(
      http.post(detail + "/download", () =>
        HttpResponse.json({ code: "SALES_REPORT_FILE_TOO_LONG" }, { status: 409 }),
      ),
      http.post(detail + "/exports", () => {
        if (busy) {
          busy = false;
          return HttpResponse.json({ code: "SALES_REPORT_EXPORT_BUSY" }, { status: 409 });
        }
        return HttpResponse.json(
          {
            id: "exp-1",
            reportId: "demo",
            name: "Daily",
            status: "queued",
            failure: null,
            rowCount: null,
            capped: false,
            createdAt: "2026-12-29T06:00:00Z",
            expiresAt: null,
          },
          { status: 202 },
        );
      }),
    );
    setup();
    await screen.findByTestId("sales-report-empty");
    click("download");
    await screen.findByText(messages.en.reports.fileTooLongOffer);
    click("prepare-from-error");
    await screen.findByText(messages.en.reports.fileBusy);
    click("prepare");
    await screen.findByTestId("sales-report-file-prepared");
  });

  it("does not offer background file on too-long when background flag is false", async () => {
    server.use(
      http.post(detail + "/download", () =>
        HttpResponse.json({ code: "SALES_REPORT_FILE_TOO_LONG" }, { status: 409 }),
      ),
    );
    setup({ output: { table: true, download: true, background: false } });
    await screen.findByTestId("sales-report-empty");
    click("download");
    await screen.findByText(messages.en.reports.fileTooLong);
    expect(screen.queryByTestId("sales-report-prepare-from-error")).toBeNull();
  });

  it("lists My files with statuses, failure reasons, capped note, expiry and safe download name", async () => {
    const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:exp-1");
    const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    let downloadedName = "";
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedName = this.download;
    });
    server.use(
      http.get(base + "exports", () =>
        HttpResponse.json({
          items: [
            {
              id: "r1",
              reportId: "demo",
              name: "Daily: Sales / North?",
              status: "ready",
              failure: null,
              rowCount: 50000,
              capped: true,
              createdAt: "2026-12-29T06:00:00Z",
              expiresAt: "2026-12-30T06:00:00Z",
            },
            {
              id: "f1",
              reportId: "demo",
              name: "Big",
              status: "failed",
              failure: "too_large",
              rowCount: null,
              capped: false,
              createdAt: "2026-12-29T05:00:00Z",
              expiresAt: null,
            },
            {
              id: "f2",
              reportId: "demo",
              name: "Restricted",
              status: "failed",
              failure: "not_allowed",
              rowCount: null,
              capped: false,
              createdAt: "2026-12-29T04:00:00Z",
              expiresAt: null,
            },
            {
              id: "f3",
              reportId: "demo",
              name: "Broken",
              status: "failed",
              failure: "error",
              rowCount: null,
              capped: false,
              createdAt: "2026-12-29T03:00:00Z",
              expiresAt: null,
            },
            {
              id: "e1",
              reportId: "demo",
              name: "Old",
              status: "expired",
              failure: null,
              rowCount: 10,
              capped: false,
              createdAt: "2026-12-27T06:00:00Z",
              expiresAt: "2026-12-28T06:00:00Z",
            },
          ],
        }),
      ),
      http.get(
        base + "exports/r1/file",
        () =>
          new HttpResponse("\uFEFFArea\r\nNorth", {
            headers: { "Content-Type": "text/csv; charset=utf-8" },
          }),
      ),
    );
    open("/reports/files");
    await screen.findByTestId("sales-files-table");
    expect(screen.getByTestId("sales-file-row-r1")).toHaveTextContent(
      messages.en.reports.fileCapped,
    );
    expect(screen.getByTestId("sales-file-row-f1")).toHaveTextContent(
      messages.en.reports.fileFailures.too_large,
    );
    expect(screen.getByTestId("sales-file-row-f2")).toHaveTextContent(
      messages.en.reports.fileFailures.not_allowed,
    );
    expect(screen.getByTestId("sales-file-row-f3")).toHaveTextContent(
      messages.en.reports.fileFailures.error,
    );
    expect(screen.getByTestId("sales-file-row-e1")).toHaveTextContent(
      messages.en.reports.fileStatuses.expired,
    );
    expect(screen.queryByTestId("sales-file-download-e1")).toBeNull();
    fireEvent.click(screen.getByTestId("sales-file-download-r1"));
    await waitFor(() => expect(createUrl).toHaveBeenCalledTimes(1));
    expect(downloadedName).toBe("Daily-Sales-North-2026-12-29.csv");
    await waitFor(() => expect(revokeUrl).toHaveBeenCalledWith("blob:exp-1"), { timeout: 2000 });
    createUrl.mockRestore();
    revokeUrl.mockRestore();
    anchorClick.mockRestore();
  });

  it("shows expired message when downloading an expired export file", async () => {
    server.use(
      http.get(base + "exports", () =>
        HttpResponse.json({
          items: [
            {
              id: "r1",
              reportId: "demo",
              name: "Daily",
              status: "ready",
              failure: null,
              rowCount: 10,
              capped: false,
              createdAt: "2026-12-29T06:00:00Z",
              expiresAt: "2026-12-30T06:00:00Z",
            },
          ],
        }),
      ),
      http.get(base + "exports/r1/file", () =>
        HttpResponse.json({ code: "SALES_REPORT_EXPORT_EXPIRED" }, { status: 409 }),
      ),
    );
    open("/reports/files");
    fireEvent.click(await screen.findByTestId("sales-file-download-r1"));
    await screen.findByText(messages.en.reports.fileExpired);
  });

  it("polls My files every 10s while queued/running and stops when hidden, offline or finished", async () => {
    let calls = 0;
    server.use(
      http.get(base + "exports", () => {
        calls++;
        const status = calls < 2 ? "queued" : "ready";
        return HttpResponse.json({
          items: [
            {
              id: "p1",
              reportId: "demo",
              name: "Pending",
              status,
              failure: null,
              rowCount: status === "ready" ? 5 : null,
              capped: false,
              createdAt: "2026-12-29T06:00:00Z",
              expiresAt: status === "ready" ? "2026-12-30T06:00:00Z" : null,
            },
          ],
        });
      }),
    );
    const visSpy = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const onlineSpy = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    open("/reports/files");
    await screen.findByTestId("sales-file-row-p1");
    expect(calls).toBe(1);
    const setIntervalSpy = vi.spyOn(window, "setInterval");
    const clearIntervalSpy = vi.spyOn(window, "clearInterval");

    // Going hidden stops polling.
    visSpy.mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
    expect(clearIntervalSpy).toHaveBeenCalled();

    // Returning visible resumes polling.
    visSpy.mockReturnValue("visible");
    fireEvent(document, new Event("visibilitychange"));
    let pollCb!: () => void;
    await waitFor(() => {
      const match = setIntervalSpy.mock.calls.find(([, ms]) => ms === 10_000);
      expect(match).toBeDefined();
      pollCb = match![0] as () => void;
    });

    // Offline stops polling.
    onlineSpy.mockReturnValue(false);
    fireEvent(window, new Event("offline"));
    const clearsBeforePoll = clearIntervalSpy.mock.calls.length;
    expect(clearsBeforePoll).toBeGreaterThan(0);

    // Online resumes, next poll finishes and clears interval.
    onlineSpy.mockReturnValue(true);
    fireEvent(window, new Event("online"));
    pollCb();
    await waitFor(() => expect(calls).toBe(2));
    await screen.findByTestId("sales-file-download-p1");
    expect(clearIntervalSpy.mock.calls.length).toBeGreaterThan(clearsBeforePoll);

    visSpy.mockRestore();
    onlineSpy.mockRestore();
    setIntervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
  });

  it("renders Hindi labels for report files and My files", async () => {
    open("/reports/files");
    await screen.findByTestId("sales-files-table");
    fireEvent.click(screen.getByTestId("sales-language"));
    await screen.findByText(messages.hi.reports.files);
    expect(
      screen.getByRole("columnheader", { name: messages.hi.reports.fileStatus }),
    ).toBeVisible();
    expect(screen.getByRole("columnheader", { name: messages.hi.reports.fileRows })).toBeVisible();
    expect(screen.getByText(messages.hi.reports.download)).toBeVisible();
  });

  it("returns to the list from a missing definition", async () => {
    server.use(http.get(detail, () => HttpResponse.json({}, { status: 404 })));
    open(route);
    await screen.findByTestId("sales-report-missing");
    click("back");
    await screen.findByTestId("sales-reports-list");
  });

  it("refetches the list and renders Hindi labels and controls", async () => {
    open("/reports");
    await screen.findByText("Example");
    fireEvent.click(screen.getByTestId("sales-language"));
    fireEvent.click(await screen.findByRole("link", { name: "उदाहरण" }));
    await screen.findByRole("columnheader", { name: "श्रेणी" });
    expect(screen.getByTestId("sales-report-run")).toHaveTextContent(messages.hi.reports.run);
  });
});
