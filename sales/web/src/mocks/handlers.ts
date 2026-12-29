import { http, HttpResponse } from "msw";
import type {
  SalesReportsDetailApiResponse,
  SalesReportsRunApiArg,
  SalesDsrActivitiesApiResponse,
  SalesDsrDetailApiResponse,
  SalesOverdueDetailApiResponse,
  SalesOverdueListApiResponse,
  SalesOverdueHistoryApiResponse,
  SalesOverdueSearchApiArg,
  SalesJoinersDetailApiResponse,
  SalesJoinersSearchApiArg,
  SalesVisitsListApiResponse,
  SalesLeadsDetailApiResponse,
  SalesMeApiResponse,
  SalesTeamListApiResponse,
} from "../api/generated-api";
import { todayIst } from "../time";

export const employee: SalesMeApiResponse = {
  employeeId: "00000000-0000-4000-8000-000000000001",
  name: "Demo",
  levelLabel: "L1",
  employeeCode: "DEMO",
  maskedMobile: "******0000",
  permissions: [
    "sales.team.read",
    "sales.overdue.read",
    "sales.dsr.read",
    "sales.reports.read",
    "sales.joiners.read",
    "sales.visits.read",
    "sales.leads.read",
    "sales.leads.create",
    "sales.leads.remap",
  ],
};

const MGR_A = "00000000-0000-4000-8000-000000000010";
const EMP_B = "00000000-0000-4000-8000-000000000011";
const EMP_TAIL = "00000000-0000-4000-8000-000000000012";

const LEAD_1 = "10000000-0000-4000-8000-000000000001";
const LEAD_2 = "10000000-0000-4000-8000-000000000002";
const LEAD_3 = "10000000-0000-4000-8000-000000000003";

export const mockTeam: SalesTeamListApiResponse["items"] = [
  {
    employeeId: MGR_A,
    employeeCode: "EMP101",
    name: "Asha Verma",
    levelLabel: "State Head",
    managerId: employee.employeeId,
    managerName: employee.name,
    status: "active",
    relation: "own_line",
    directReports: 1,
    attendanceToday: {
      state: "in",
      firstInAt: `${todayIst()}T03:45:00.000Z`,
      lastOutAt: null,
    },
  },
  {
    employeeId: EMP_B,
    employeeCode: "EMP102",
    name: "Ravi Kumar",
    levelLabel: "Field Officer",
    managerId: MGR_A,
    managerName: "Asha Verma",
    status: "active",
    relation: "own_line",
    directReports: 0,
    attendanceToday: {
      state: "out",
      firstInAt: `${todayIst()}T03:30:00.000Z`,
      lastOutAt: `${todayIst()}T12:00:00.000Z`,
    },
  },
  {
    employeeId: EMP_TAIL,
    employeeCode: "EMP103",
    name: "Suresh Nair",
    levelLabel: "Field Officer",
    managerId: null,
    managerName: "External Manager",
    status: "active",
    relation: "tail",
    directReports: 0,
    attendanceToday: {
      state: "none",
      firstInAt: null,
      lastOutAt: null,
    },
  },
];

function makeInitialLeads(): SalesLeadsDetailApiResponse[] {
  const today = todayIst();
  return [
    {
      id: LEAD_1,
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
      locationFixAt: `${today}T04:10:00.000Z`,
      shopAddress: "14 Connaught Place",
      district: "New Delhi",
      city: "New Delhi",
      state: "Delhi",
      pincode: "110001",
      businessType: "telecom",
      businessTypeLabel: "Telecom Shop",
      businessPotential: "high",
      businessPotentialLabel: "High",
      productsInterested: ["bbps", "recharge"],
      productsInterestedLabels: ["BBPS", "Recharge"],
      competitor: null,
      remarks: "Interested in BBPS",
      email: "kiran@example.test",
      alternateMobile: null,
      alternateMobileMasked: null,
      ownerEmployeeId: MGR_A,
      ownerName: "Asha Verma",
      ownerEmployeeCode: "EMP101",
      createdByEmployeeId: MGR_A,
      nextVisitAt: `${today}T10:30:00.000Z`,
      formSubmittedAt: `${today}T04:15:00.000Z`,
      kycSubmittedAt: null,
      applicationId: null,
      agentId: null,
      version: 1,
      createdAt: `${today}T04:15:00.000Z`,
      updatedAt: `${today}T04:15:00.000Z`,
      events: [
        {
          id: "30000000-0000-4000-8000-000000000001",
          eventType: "created",
          actorType: "employee",
          actorEmployeeId: MGR_A,
          actorAdminId: null,
          fromStatus: null,
          toStatus: "new",
          fromOwnerId: null,
          toOwnerId: MGR_A,
          changes: {},
          remark: "Initial shop visit",
          createdAt: `${today}T04:15:00.000Z`,
        },
      ],
    },
    {
      id: LEAD_2,
      customerType: "merchant",
      outcome: "not_interested",
      status: "not_interested",
      customerName: "Meena Joshi",
      shopName: "Joshi Kirana",
      rmn: "9876543212",
      rmnMasked: "******3212",
      shopPhotoFileId: "20000000-0000-4000-8000-000000000002",
      latitude: 19.076,
      longitude: 72.8777,
      accuracyM: 18,
      locationFixAt: `${today}T05:00:00.000Z`,
      shopAddress: "22 MG Road",
      district: "Mumbai",
      city: "Mumbai",
      state: "Maharashtra",
      pincode: "400001",
      businessType: "kirana",
      businessTypeLabel: "Kirana Store",
      businessPotential: "medium",
      businessPotentialLabel: "Medium",
      productsInterested: ["dmt"],
      productsInterestedLabels: ["DMT"],
      competitor: "OtherApp",
      remarks: "Not ready this month",
      email: null,
      alternateMobile: null,
      alternateMobileMasked: null,
      ownerEmployeeId: EMP_B,
      ownerName: "Ravi Kumar",
      ownerEmployeeCode: "EMP102",
      createdByEmployeeId: EMP_B,
      nextVisitAt: null,
      formSubmittedAt: `${today}T05:05:00.000Z`,
      kycSubmittedAt: null,
      applicationId: null,
      agentId: null,
      version: 2,
      createdAt: `${today}T05:05:00.000Z`,
      updatedAt: `${today}T05:10:00.000Z`,
      events: [],
    },
    {
      id: LEAD_3,
      customerType: "agent",
      outcome: "onboarding",
      status: "kyc_submitted",
      customerName: "Arjun Rao",
      shopName: "Rao Digital",
      rmn: "9876543213",
      rmnMasked: "******3213",
      shopPhotoFileId: "20000000-0000-4000-8000-000000000003",
      latitude: 12.9716,
      longitude: 77.5946,
      accuracyM: 9,
      locationFixAt: `${today}T06:00:00.000Z`,
      shopAddress: "8 Brigade Road",
      district: "Bengaluru Urban",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
      businessType: "csc",
      businessTypeLabel: "CSC Centre",
      businessPotential: "high",
      businessPotentialLabel: "High",
      productsInterested: ["aeps", "bbps"],
      productsInterestedLabels: ["AePS", "BBPS"],
      competitor: null,
      remarks: null,
      email: "arjun@example.test",
      alternateMobile: null,
      alternateMobileMasked: null,
      ownerEmployeeId: MGR_A,
      ownerName: "Asha Verma",
      ownerEmployeeCode: "EMP101",
      createdByEmployeeId: MGR_A,
      nextVisitAt: null,
      formSubmittedAt: `${today}T06:05:00.000Z`,
      kycSubmittedAt: `${today}T07:00:00.000Z`,
      applicationId: "40000000-0000-4000-8000-000000000001",
      agentId: null,
      version: 3,
      createdAt: `${today}T06:05:00.000Z`,
      updatedAt: `${today}T07:00:00.000Z`,
      events: [],
    },
  ];
}

const summarizeLead = (lead: SalesLeadsDetailApiResponse) => ({
  id: lead.id,
  customerType: lead.customerType,
  outcome: lead.outcome,
  status: lead.status,
  customerName: lead.customerName,
  shopName: lead.shopName,
  rmnMasked: lead.rmnMasked,
  city: lead.city,
  state: lead.state,
  pincode: lead.pincode,
  businessType: lead.businessType,
  businessPotential: lead.businessPotential,
  ownerEmployeeId: lead.ownerEmployeeId,
  ownerName: lead.ownerName,
  ownerEmployeeCode: lead.ownerEmployeeCode,
  nextVisitAt: lead.nextVisitAt,
  formSubmittedAt: lead.formSubmittedAt,
  kycSubmittedAt: lead.kycSubmittedAt,
  version: lead.version,
  createdAt: lead.createdAt,
  updatedAt: lead.updatedAt,
});

function mockPhoto() {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" fill="#e3f2fd"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#1565c0" font-size="18">Shop Photo (Mock)</text></svg>';
  return new HttpResponse(svg, { headers: { "Content-Type": "image/svg+xml" } });
}

function demoReport(request: Request) {
  const hi = request.headers.get("accept-language") === "hi";
  return {
    id: "20000000-0000-4000-8000-000000000001",
    versionId: "20000000-0000-4000-8000-000000000002",
    name: hi ? "उदाहरण" : "Example",
    group: hi ? "सारांश" : "Summary",
  };
}

const dsrTotals: SalesDsrDetailApiResponse["totals"] = {
  daysPresent: 1,
  firstInAt: "2026-12-29T04:05:00.000Z",
  lastOutAt: null,
  leadsCreated: 2,
  leadsMovedToOnboarding: 1,
  kycSubmitted: 1,
  approved: 0,
  rejected: 0,
  leadVisits: 1,
  agentVisits: 1,
  overdueCalls: 1,
  overdueVisits: 1,
  customerReportedPaymentCount: 1,
  customerReportedPaymentPaise: 125050,
};

function mockPage<T>(rows: T[], cursor?: string, limit = 20) {
  const start = Number(cursor ?? 0);
  return HttpResponse.json({
    items: rows.slice(start, start + limit),
    limit,
    nextCursor: start + limit < rows.length ? String(start + limit) : null,
  });
}

export function createMocks(origin: string) {
  let signedIn = false,
    answer = "",
    left = 0;
  const leads = makeInitialLeads();
  const approved = leads.slice(0, 2).map((lead, i) => ({
    ...lead,
    id: `20000000-0000-4000-8000-00000000000${i}`,
    agentId: `30000000-0000-4000-8000-00000000000${i}`,
    status: "approved" as const,
    outcome: "onboarding" as const,
  }));
  const joiners: SalesJoinersDetailApiResponse[] = approved.map(({ id, ...lead }, i) => ({
    ...lead,
    leadId: id,
    agentCode: String(10000001 + i),
    agentStatus: i ? "blocked" : "active",
    approvedAt: i ? "2026-12-25T18:30:00Z" : "2026-12-26T18:30:00Z",
    lastVisitAt: i ? null : "2026-12-29T04:00:00Z",
  }));
  const loans: SalesOverdueDetailApiResponse[] = mockTeam.slice(0, 3).map((owner, i) => ({
    id: `50000000-0000-4000-8000-00000000000${i}`,
    loanId: `LN-10${i}`,
    customerName: `Customer ${i + 1}`,
    customerType: "merchant",
    shopName: `Market ${i + 1}`,
    customerMobileMasked: "******4321",
    customerMobile: i === 0 ? "9876544321" : null,
    alternateMobile: null,
    shopAddress: "Market Road",
    pincode: "110001",
    agentCode: null,
    ownerName: owner.name,
    ownerEmployeeCode: owner.employeeCode,
    ownerEmployeeId: owner.employeeId,
    latitude: i ? null : 28.6,
    longitude: i ? null : 77.2,
    canRecordVisit: !i,
    lender: "Example Bank",
    loanAmountPaise: 1000000,
    disbursalDate: "2026-09-01",
    lastPaymentDate: null,
    asOfDate: "2026-12-29",
    dpd: 40 - i,
    overdueAmountPaise: 123456,
    ediPaise: 5010,
    listed: i !== 2,
  }));
  function overduePage(filters: Partial<SalesOverdueSearchApiArg["body"]>) {
    const q = filters.query?.toLowerCase();
    const rows: SalesOverdueListApiResponse["items"] = loans
      .filter(
        (l) =>
          l.listed &&
          (!filters.ownerId || filters.ownerId === l.ownerEmployeeId) &&
          (filters.minDpd === undefined || l.dpd >= filters.minDpd) &&
          (filters.maxDpd === undefined || l.dpd <= filters.maxDpd) &&
          (!filters.disbursalMonth || l.disbursalDate?.startsWith(filters.disbursalMonth)) &&
          (!filters.notContactedSince ||
            l !== loans[0] ||
            filters.notContactedSince > "2026-12-28") &&
          (!q ||
            [l.customerName, l.shopName, l.loanId].some((v) => v?.toLowerCase().includes(q)) ||
            q === l.customerMobile),
      )
      .map(
        ({
          id,
          loanId,
          customerName,
          customerType,
          customerMobileMasked,
          shopName,
          ownerName,
          ownerEmployeeCode,
          ownerEmployeeId,
          listed,
          asOfDate,
          dpd,
          overdueAmountPaise,
          ediPaise,
          disbursalDate,
        }) => ({
          id,
          loanId,
          customerName,
          customerType,
          customerMobileMasked,
          shopName,
          ownerName,
          ownerEmployeeCode,
          ownerEmployeeId,
          listed,
          asOfDate,
          dpd,
          overdueAmountPaise,
          ediPaise,
          disbursalDate,
        }),
      );
    return mockPage(rows, filters.cursor, filters.limit ?? 1);
  }
  function joinerPage({
    ownerId,
    fromDate,
    toDate,
    query,
    cursor,
    limit = 20,
  }: SalesJoinersSearchApiArg["body"]) {
    const rows = joiners
      .filter((j) => {
        const date = todayIst(Date.parse(j.approvedAt));
        return (
          (!ownerId || ownerId === j.ownerEmployeeId) &&
          (!fromDate || date >= fromDate) &&
          (!toDate || date <= toDate) &&
          (!query ||
            [j.shopName, j.customerName, j.agentCode].some((v) =>
              v?.toLowerCase().includes(query.toLowerCase()),
            ) ||
            query === j.rmn)
        );
      })
      .map(
        ({
          agentId,
          agentCode,
          leadId,
          customerName,
          shopName,
          rmnMasked,
          ownerEmployeeId,
          ownerName,
          ownerEmployeeCode,
          approvedAt,
          agentStatus,
          lastVisitAt,
        }) => ({
          agentId,
          agentCode,
          leadId,
          customerName,
          shopName,
          rmnMasked,
          ownerEmployeeId,
          ownerName,
          ownerEmployeeCode,
          approvedAt,
          agentStatus,
          lastVisitAt,
        }),
      );
    return mockPage(rows, cursor, limit);
  }
  const auth = origin + "/sales/auth/v1";
  const fail = (code: string, status = 422) => HttpResponse.json({ code }, { status });

  return {
    handlers: [
      http.get(origin + "/sales/me/v1/", () =>
        signedIn
          ? HttpResponse.json(employee)
          : HttpResponse.json(
              { code: "SESSION_EXPIRED", reason: "SALES_COOKIE_MISSING" },
              { status: 401 },
            ),
      ),
      http.get(auth + "/captcha", () => {
        answer = String(Math.floor(1000 + Math.random() * 9000));
        const svg =
          '<svg xmlns="http://www.w3.org/2000/svg" width="132" height="52"><rect width="100%" height="100%" fill="white"/><text x="14" y="36" font-size="30" letter-spacing="8">' +
          answer +
          "</text></svg>";
        return HttpResponse.json({
          id: crypto.randomUUID(),
          image: "data:image/svg+xml," + encodeURIComponent(svg),
          length: 4,
          expiresIn: 120,
        });
      }),
      http.post(auth + "/login", async ({ request }) => {
        const body = (await request.json()) as { captcha: { answer: string } };
        if (body.captcha.answer !== answer) return fail("CAPTCHA_INVALID");
        left = 2;
        return HttpResponse.json({
          challengeId: crypto.randomUUID(),
          maskedMobile: employee.maskedMobile,
          expiresIn: 120,
          resendIn: 30,
          sendsLeft: left,
        });
      }),
      http.post(auth + "/challenge/:id/otp/resend", () => {
        if (!left) return fail("OTP_LIMIT_REACHED", 429);
        left--;
        return HttpResponse.json({ expiresIn: 120, resendIn: left ? 30 : null, sendsLeft: left });
      }),
      http.post(auth + "/challenge/:id/otp/verify", async ({ request }) => {
        const body = (await request.json()) as { code: string };
        if (body.code !== "123456") return fail("OTP_INVALID");
        signedIn = true;
        return HttpResponse.json({ status: "ok" });
      }),
      http.post(auth + "/logout", () => {
        signedIn = false;
        return HttpResponse.json({ status: "ok" });
      }),
      http.get(origin + "/sales/team/v1/", ({ request }) => {
        const url = new URL(request.url);
        const search = url.searchParams.get("search")?.toLowerCase() ?? "";
        const managerId = url.searchParams.get("managerId");
        const status = url.searchParams.get("status") ?? "active";
        const limit = Number(url.searchParams.get("limit") ?? 20);
        const offset = Number(url.searchParams.get("offset") ?? 0);
        const filtered = mockTeam.filter((m) => {
          if (status !== "all" && m.status !== status) return false;
          if (managerId && m.managerId !== managerId) return false;
          if (
            search &&
            !m.name.toLowerCase().includes(search) &&
            !m.employeeCode.toLowerCase().includes(search)
          )
            return false;
          return true;
        });
        return HttpResponse.json({
          total: filtered.length,
          limit,
          offset,
          items: filtered.slice(offset, offset + limit),
        });
      }),
      http.get(origin + "/sales/attendance/v1/day", ({ request }) => {
        const url = new URL(request.url);
        const employeeId = url.searchParams.get("employeeId") ?? MGR_A;
        const date = url.searchParams.get("date") ?? todayIst();
        const member = mockTeam.find((item) => item.employeeId === employeeId) ?? mockTeam[0];
        const isPast = date < todayIst();
        return HttpResponse.json({
          employeeId,
          employeeName: member.name,
          employeeCode: member.employeeCode,
          eventDate: date,
          open: true,
          message: isPast ? "No punch out recorded." : null,
          serverTime: new Date().toISOString(),
          trackingEndsAt: `${date}T14:30:00.000Z`,
          shouldTrack: !isPast,
          trackingIntervalMinutes: 5,
          trackingEndTime: "20:00",
          punches: [
            {
              eventId: "50000000-0000-4000-8000-000000000001",
              eventType: "check_in",
              eventDate: date,
              geofenceStatus: "inside",
              status: "recorded",
              recordedAt: `${date}T03:45:00.000Z`,
            },
          ],
        });
      }),
      http.get(origin + "/sales/trail/v1/day", ({ request }) => {
        const url = new URL(request.url);
        const employeeId = url.searchParams.get("employeeId") ?? MGR_A;
        const date = url.searchParams.get("date") ?? todayIst();
        const limit = Number(url.searchParams.get("limit") ?? 100);
        const offset = Number(url.searchParams.get("offset") ?? 0);
        const allPoints = [
          {
            id: "60000000-0000-4000-8000-000000000001",
            deviceId: "dev-1",
            seq: 1,
            lat: 28.6139,
            lon: 77.209,
            accuracyM: 12,
            fixTime: `${date}T04:00:00.000Z`,
            provider: "gps",
            isMock: false,
            address: "Connaught Place, New Delhi",
          },
          {
            id: "60000000-0000-4000-8000-000000000002",
            deviceId: "dev-1",
            seq: 2,
            lat: 28.6289,
            lon: 77.2195,
            accuracyM: 25,
            fixTime: `${date}T04:35:00.000Z`,
            provider: "gps",
            isMock: true,
            address: null,
          },
        ];
        return HttpResponse.json({
          employeeId,
          eventDate: date,
          trackingIntervalMinutes: 5,
          trackingEndTime: "20:00",
          total: allPoints.length,
          limit,
          offset,
          points: allPoints.slice(offset, offset + limit),
          periods: [
            { startedAt: `${date}T03:45:00.000Z`, endedAt: `${date}T14:30:00.000Z`, open: true },
          ],
          gaps: [
            {
              startedAt: `${date}T04:00:00.000Z`,
              endedAt: `${date}T04:35:00.000Z`,
              durationMinutes: 35,
            },
          ],
        });
      }),
      http.get(origin + "/sales/leads/v1/", ({ request }) => {
        const url = new URL(request.url);
        const status = url.searchParams.get("status");
        const limit = Number(url.searchParams.get("limit") ?? 20);
        const offset = Number(url.searchParams.get("offset") ?? 0);
        const filtered = leads.filter((l) => !status || l.status === status);
        return HttpResponse.json({
          total: filtered.length,
          limit,
          offset,
          items: filtered.slice(offset, offset + limit).map(summarizeLead),
        });
      }),
      http.post(origin + "/sales/leads/v1/search", async ({ request }) => {
        const body = (await request.json()) as {
          rmn?: string;
          submittedDate?: string;
          limit?: number;
          offset?: number;
        };
        const limit = body.limit ?? 20;
        const offset = body.offset ?? 0;
        const filtered = leads.filter((l) => {
          if (l.kycSubmittedAt !== null) return false;
          if (body.rmn && l.rmn !== body.rmn) return false;
          if (body.submittedDate && !l.formSubmittedAt.startsWith(body.submittedDate)) return false;
          return true;
        });
        return HttpResponse.json({
          total: filtered.length,
          limit,
          offset,
          items: filtered.slice(offset, offset + limit).map(summarizeLead),
        });
      }),
      http.post(origin + "/sales/leads/v1/remap", async ({ request }) => {
        const body = (await request.json()) as {
          leadIds: string[];
          newOwnerId: string;
          remark: string;
        };
        const owner = mockTeam.find((t) => t.employeeId === body.newOwnerId);
        const fieldErrors: Record<string, string> = {};
        for (const id of body.leadIds) {
          const lead = leads.find((l) => l.id === id);
          if (!lead) fieldErrors[`leadIds.${id}`] = "FIELD_LEAD_REMAP_NOT_FOUND";
          else if (lead.status === "not_interested" || lead.status === "approved")
            fieldErrors[`leadIds.${id}`] = "FIELD_LEAD_REMAP_CLOSED";
        }
        if (Object.keys(fieldErrors).length > 0) {
          return HttpResponse.json(
            {
              code: "SALES_LEAD_REMAP_REJECTED",
              detail: "One or more selected leads cannot be remapped",
              requestId: "req-bulk-reject",
              fieldErrors,
            },
            { status: 422 },
          );
        }
        const updated = body.leadIds.map((id) => {
          const lead = leads.find((l) => l.id === id)!;
          lead.ownerEmployeeId = body.newOwnerId;
          if (owner) {
            lead.ownerName = owner.name;
            lead.ownerEmployeeCode = owner.employeeCode;
          }
          lead.version += 1;
          return summarizeLead(lead);
        });
        return HttpResponse.json({ remappedCount: updated.length, items: updated });
      }),
      http.get(origin + "/sales/reports/v1/", ({ request }) =>
        HttpResponse.json({ items: [demoReport(request)] }),
      ),
      http.get(origin + "/sales/reports/v1/exports", ({ request }) => {
        const rep = demoReport(request);
        const now = Date.now();
        return HttpResponse.json({
          items: [
            {
              id: "70000000-0000-4000-8000-000000000001",
              reportId: rep.id,
              name: rep.name,
              status: "ready",
              failure: null,
              rowCount: 120,
              capped: false,
              createdAt: new Date(now - 60_000).toISOString(),
              expiresAt: new Date(now + 24 * 3_600_000).toISOString(),
            },
          ],
        });
      }),
      http.get(
        origin + "/sales/reports/v1/exports/:id/file",
        () =>
          new HttpResponse("\uFEFFCategory,Total\r\nA,1", {
            headers: { "Content-Type": "text/csv; charset=utf-8" },
          }),
      ),
      http.get(origin + "/sales/reports/v1/:id", ({ request }) => {
        const hi = request.headers.get("accept-language") === "hi";
        return HttpResponse.json({
          ...demoReport(request),
          levels: [
            {
              columns: [
                { type: "text", label: hi ? "श्रेणी" : "Category" },
                { type: "number", label: hi ? "कुल" : "Total" },
              ],
            },
            { columns: [{ type: "date", label: hi ? "दिन" : "Day" }] },
          ],
          filters: [],
          date: null,
          output: { table: true, download: false, background: false },
        } satisfies SalesReportsDetailApiResponse);
      }),
      http.post(origin + "/sales/reports/v1/:id/run", async ({ request }) => {
        const { path } = (await request.json()) as SalesReportsRunApiArg["body"];
        return HttpResponse.json({
          items: path?.length
            ? [{ cells: [todayIst()], key: null }]
            : [{ cells: ["A", "1"], key: '["A"]' }],
          nextCursor: null,
          capped: false,
        });
      }),
      http.post(origin + "/sales/reports/v1/:id/lookup", () => HttpResponse.json({ items: [] })),
      http.post(
        origin + "/sales/reports/v1/:id/download",
        () =>
          new HttpResponse("\uFEFFCategory,Total\r\nA,1", {
            headers: { "Content-Type": "text/csv; charset=utf-8" },
          }),
      ),
      http.post(origin + "/sales/reports/v1/:id/exports", ({ request }) => {
        const rep = demoReport(request);
        return HttpResponse.json(
          {
            id: "70000000-0000-4000-8000-000000000001",
            reportId: rep.id,
            name: rep.name,
            status: "queued",
            failure: null,
            rowCount: null,
            capped: false,
            createdAt: new Date().toISOString(),
            expiresAt: null,
          },
          { status: 202 },
        );
      }),
      http.get(origin + "/sales/dsr/v1/", ({ request }) => {
        const p = new URL(request.url).searchParams;
        const rows = mockTeam
          .filter((e) => !p.get("employeeId") || p.get("employeeId") === e.employeeId)
          .map(({ employeeId, employeeCode, name, status }) => ({
            employeeId,
            employeeCode,
            name,
            status,
            totals: dsrTotals,
          }));
        return mockPage(rows, p.get("cursor") ?? undefined, 2);
      }),
      http.get(origin + "/sales/dsr/v1/:employeeId", ({ request, params }) => {
        const p = new URL(request.url).searchParams;
        const who = mockTeam.find((e) => e.employeeId === params.employeeId);
        if (!who) return fail("SALES_DSR_NOT_FOUND", 404);
        const fromDate = p.get("fromDate") ?? todayIst();
        const toDate = p.get("toDate") ?? todayIst();
        const days = [];
        for (let t = Date.parse(fromDate); t <= Date.parse(toDate); t += 86400000)
          days.push({ date: new Date(t).toISOString().slice(0, 10), totals: dsrTotals });
        return HttpResponse.json({
          employeeId: who.employeeId,
          employeeCode: who.employeeCode,
          name: who.name,
          status: who.status,
          totals: { ...dsrTotals, daysPresent: days.length },
          fromDate,
          toDate,
          days,
        } satisfies SalesDsrDetailApiResponse);
      }),
      http.get(origin + "/sales/dsr/v1/:employeeId/activities", ({ request }) => {
        const p = new URL(request.url).searchParams;
        const date = p.get("date") ?? todayIst();
        const shared = { label: "Lead visit", outcomeLabel: "Interested", subjectHidden: false };
        const items: SalesDsrActivitiesApiResponse["items"] = p.get("cursor")
          ? [
              {
                ...shared,
                time: `${date}T04:05:00.000000Z`,
                kind: "punch_in",
                label: "Punch in",
                outcomeLabel: null,
                distanceM: null,
              },
            ]
          : [
              {
                ...shared,
                time: `${date}T09:30:00.000000Z`,
                kind: "overdue_call",
                label: "Overdue call",
                subjectHidden: true,
                distanceM: null,
              },
              {
                ...shared,
                time: `${date}T06:10:00.000000Z`,
                kind: "lead_visit",
                subjectId: leads[0].id,
                subjectName: leads[0].shopName,
                distanceM: 41.6,
              },
            ];
        return HttpResponse.json({ date, items, nextCursor: p.get("cursor") ? null : "a+b" });
      }),
      http.get(origin + "/sales/overdue/v1/", ({ request }) => {
        const p = new URL(request.url).searchParams;
        return overduePage({
          ownerId: p.get("ownerId") ?? undefined,
          minDpd: p.has("minDpd") ? Number(p.get("minDpd")) : undefined,
          maxDpd: p.has("maxDpd") ? Number(p.get("maxDpd")) : undefined,
          disbursalMonth: p.get("disbursalMonth") ?? undefined,
          notContactedSince: p.get("notContactedSince") ?? undefined,
          cursor: p.get("cursor") ?? undefined,
        });
      }),
      http.post(origin + "/sales/overdue/v1/search", async ({ request }) =>
        overduePage((await request.json()) as SalesOverdueSearchApiArg["body"]),
      ),
      http.get(origin + "/sales/overdue/v1/:id", ({ params }) => {
        const loan = loans.find((l) => l.id === params.id);
        return loan ? HttpResponse.json(loan) : fail("SALES_OVERDUE_NOT_FOUND", 404);
      }),
      http.get(origin + "/sales/overdue/v1/:id/history", ({ params, request }) => {
        const loan = loans.find((l) => l.id === params.id);
        if (!loan) return fail("SALES_OVERDUE_NOT_FOUND", 404);
        const more = new URL(request.url).searchParams.has("cursor");
        const hi = request.headers.get("accept-language") === "hi";
        const items: SalesOverdueHistoryApiResponse["items"] =
          loan === loans[0]
            ? [
                {
                  id: more
                    ? "60000000-0000-4000-8000-000000000001"
                    : "60000000-0000-4000-8000-000000000000",
                  interactionType: more ? "call" : "visit",
                  employeeName: loan.ownerName,
                  employeeCode: loan.ownerEmployeeCode,
                  outcome: more ? "later" : "met",
                  outcomeLabel: more
                    ? hi
                      ? "फिर कॉल करें"
                      : "Call later"
                    : hi
                      ? "मुलाक़ात हुई"
                      : "Met customer",
                  remarks: "Follow up",
                  nextVisitAt: more ? "2026-12-29T06:00:00Z" : null,
                  paymentMade: !more,
                  paymentAmountPaise: more ? null : 23450,
                  nonPaymentReason: more ? "closed" : null,
                  nonPaymentReasonLabel: more ? (hi ? "दुकान बंद" : "Shop closed") : null,
                  shopAddress: more ? null : "New Market Road",
                  pincode: more ? null : "110002",
                  alternateMobile: null,
                  latitude: null,
                  longitude: null,
                  accuracyM: null,
                  locationFixAt: null,
                  distanceM: more ? null : 125,
                  hasPaymentProof: !more,
                  hasShopPhoto: !more,
                  createdAt: more ? "2026-12-26T09:00:00Z" : "2026-12-28T08:00:00Z",
                },
              ]
            : [];
        const { asOfDate, dpd, listed, overdueAmountPaise } = loan;
        return HttpResponse.json({
          items,
          nextCursor: items.length && !more ? "older" : null,
          limit: 1,
          figureHistory: [
            { asOfDate, dpd, listed, overdueAmountPaise },
            { asOfDate: "2026-12-25", dpd: 36, listed: true, overdueAmountPaise: 100000 },
          ],
        } satisfies SalesOverdueHistoryApiResponse);
      }),
      http.get(origin + "/sales/overdue/v1/interactions/:id/photo/:kind", () => mockPhoto()),
      http.get(origin + "/sales/joiners/v1/", ({ request }) => {
        const params = new URL(request.url).searchParams;
        return joinerPage({
          ownerId: params.get("ownerId") ?? undefined,
          fromDate: params.get("fromDate") ?? undefined,
          toDate: params.get("toDate") ?? undefined,
          cursor: params.get("cursor") ?? undefined,
          limit: Number(params.get("limit") ?? 20),
        });
      }),
      http.post(origin + "/sales/joiners/v1/search", async ({ request }) =>
        joinerPage((await request.json()) as SalesJoinersSearchApiArg["body"]),
      ),
      http.get(origin + "/sales/joiners/v1/:agentId", ({ params }) => {
        const detail = joiners.find((j) => j.agentId === params.agentId);
        return detail ? HttpResponse.json(detail) : fail("SALES_JOINER_NOT_FOUND", 404);
      }),
      http.get(origin + "/sales/visits/v1/", ({ request }) => {
        const params = new URL(request.url).searchParams;
        const subjectId = params.get("subjectId");
        const subjectType = params.get("subjectType");
        const visits: SalesVisitsListApiResponse["items"] = [];
        if (
          (subjectType === "joiner" && subjectId === joiners[0].agentId) ||
          (subjectType === "lead" && (subjectId === LEAD_1 || subjectId === approved[0].id))
        ) {
          for (const i of [0, 1]) {
            const createdAt = i ? "2026-12-24T04:00:00Z" : "2026-12-29T04:00:00Z";
            visits.push({
              id: `40000000-0000-4000-8000-00000000000${i}`,
              subjectId,
              subjectType,
              interactionType: "visit",
              employeeId: MGR_A,
              employeeName: mockTeam[0].name,
              employeeCode: mockTeam[0].employeeCode,
              shopPhotoFileId: leads[0].shopPhotoFileId,
              latitude: 28.61,
              longitude: 77.2,
              accuracyM: 10,
              locationFixAt: createdAt,
              createdAt,
              distanceM: i ? null : 120,
              outcome: "met",
              outcomeLabel:
                request.headers.get("Accept-Language") === "hi" ? "मुलाकात हुई" : "Met owner",
              remarks: "Follow up",
              nextVisitAt: "2026-12-30T04:00:00Z",
            });
          }
        }
        return mockPage(
          visits,
          params.get("cursor") ?? undefined,
          Number(params.get("limit") ?? 1),
        );
      }),
      http.get(origin + "/sales/leads/v1/:id/photo", mockPhoto),
      http.get(origin + "/sales/visits/v1/:id/photo", mockPhoto),
      http.get(origin + "/sales/leads/v1/:id", ({ params }) => {
        const lead = [...leads, ...approved].find((l) => l.id === params.id);
        if (!lead) return fail("SALES_LEAD_NOT_FOUND", 404);
        return HttpResponse.json(lead);
      }),
      http.post(origin + "/sales/leads/v1/:id/not-interested", async ({ params, request }) => {
        const lead = leads.find((l) => l.id === params.id);
        if (!lead) return fail("SALES_LEAD_NOT_FOUND", 404);
        const body = (await request.json()) as { remark: string };
        lead.status = "not_interested";
        lead.outcome = "not_interested";
        lead.remarks = body.remark;
        lead.version += 1;
        return HttpResponse.json(lead);
      }),
      http.post(origin + "/sales/leads/v1/:id/reopen", async ({ params, request }) => {
        const lead = leads.find((l) => l.id === params.id);
        if (!lead) return fail("SALES_LEAD_NOT_FOUND", 404);
        const body = (await request.json()) as {
          outcome: "prospect" | "onboarding";
          nextVisitAt?: string | null;
          remark?: string;
        };
        lead.status = "new";
        lead.outcome = body.outcome;
        lead.nextVisitAt = body.nextVisitAt ?? null;
        if (body.remark) lead.remarks = body.remark;
        lead.version += 1;
        return HttpResponse.json(lead);
      }),
      http.post(origin + "/sales/leads/v1/:id/remap", async ({ params, request }) => {
        const lead = leads.find((l) => l.id === params.id);
        if (!lead) return fail("SALES_LEAD_NOT_FOUND", 404);
        const body = (await request.json()) as { newOwnerId: string; remark: string };
        const owner = mockTeam.find((t) => t.employeeId === body.newOwnerId);
        lead.ownerEmployeeId = body.newOwnerId;
        if (owner) {
          lead.ownerName = owner.name;
          lead.ownerEmployeeCode = owner.employeeCode;
        }
        lead.version += 1;
        return HttpResponse.json(summarizeLead(lead));
      }),
    ],
  };
}
