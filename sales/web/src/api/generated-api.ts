// Generated from contracts/bff-api/openapi.json. Do not edit.
import { emptyApi as api } from "./base-api";
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    salesAuthCaptcha: build.query<SalesAuthCaptchaApiResponse, SalesAuthCaptchaApiArg>({
      query: () => ({ url: `/sales/auth/v1/captcha` }),
    }),
    salesAuthLogin: build.mutation<SalesAuthLoginApiResponse, SalesAuthLoginApiArg>({
      query: (queryArg) => ({
        url: `/sales/auth/v1/login`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesAuthOtpResend: build.mutation<SalesAuthOtpResendApiResponse, SalesAuthOtpResendApiArg>({
      query: (queryArg) => ({
        url: `/sales/auth/v1/challenge/${encodeURIComponent(String(queryArg.challengeId))}/otp/resend`,
        method: "POST",
      }),
    }),
    salesAuthOtpVerify: build.mutation<SalesAuthOtpVerifyApiResponse, SalesAuthOtpVerifyApiArg>({
      query: (queryArg) => ({
        url: `/sales/auth/v1/challenge/${encodeURIComponent(String(queryArg.challengeId))}/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesAuthLogout: build.mutation<SalesAuthLogoutApiResponse, SalesAuthLogoutApiArg>({
      query: () => ({ url: `/sales/auth/v1/logout`, method: "POST" }),
    }),
    salesMe: build.query<SalesMeApiResponse, SalesMeApiArg>({
      query: () => ({ url: `/sales/me/v1/` }),
    }),
    salesAttendanceDay: build.query<SalesAttendanceDayApiResponse, SalesAttendanceDayApiArg>({
      query: (queryArg) => ({
        url: `/sales/attendance/v1/day`,
        params: {
          employeeId: queryArg.employeeId,
          date: queryArg.date,
        },
      }),
    }),
    salesTrailDay: build.query<SalesTrailDayApiResponse, SalesTrailDayApiArg>({
      query: (queryArg) => ({
        url: `/sales/trail/v1/day`,
        params: {
          employeeId: queryArg.employeeId,
          date: queryArg.date,
          limit: queryArg.limit,
          offset: queryArg.offset,
        },
      }),
    }),
    salesLeadsOptions: build.query<SalesLeadsOptionsApiResponse, SalesLeadsOptionsApiArg>({
      query: () => ({ url: `/sales/leads/v1/options` }),
    }),
    salesLeadsCreate: build.mutation<SalesLeadsCreateApiResponse, SalesLeadsCreateApiArg>({
      query: (queryArg) => ({
        url: `/sales/leads/v1/`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    salesLeadsList: build.query<SalesLeadsListApiResponse, SalesLeadsListApiArg>({
      query: (queryArg) => ({
        url: `/sales/leads/v1/`,
        params: {
          status: queryArg.status,
          fromDate: queryArg.fromDate,
          toDate: queryArg.toDate,
          limit: queryArg.limit,
          offset: queryArg.offset,
        },
      }),
    }),
    salesLeadsSearch: build.mutation<SalesLeadsSearchApiResponse, SalesLeadsSearchApiArg>({
      query: (queryArg) => ({
        url: `/sales/leads/v1/search`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesLeadsRemapBulk: build.mutation<SalesLeadsRemapBulkApiResponse, SalesLeadsRemapBulkApiArg>({
      query: (queryArg) => ({
        url: `/sales/leads/v1/remap`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesLeadsDetail: build.query<SalesLeadsDetailApiResponse, SalesLeadsDetailApiArg>({
      query: (queryArg) => ({
        url: `/sales/leads/v1/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    salesLeadsEdit: build.mutation<SalesLeadsEditApiResponse, SalesLeadsEditApiArg>({
      query: (queryArg) => ({
        url: `/sales/leads/v1/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    salesLeadsPhoto: build.query<SalesLeadsPhotoApiResponse, SalesLeadsPhotoApiArg>({
      query: (queryArg) => ({
        url: `/sales/leads/v1/${encodeURIComponent(String(queryArg.id))}/photo`,
      }),
    }),
    salesLeadsMarkNotInterested: build.mutation<
      SalesLeadsMarkNotInterestedApiResponse,
      SalesLeadsMarkNotInterestedApiArg
    >({
      query: (queryArg) => ({
        url: `/sales/leads/v1/${encodeURIComponent(String(queryArg.id))}/not-interested`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesLeadsReopen: build.mutation<SalesLeadsReopenApiResponse, SalesLeadsReopenApiArg>({
      query: (queryArg) => ({
        url: `/sales/leads/v1/${encodeURIComponent(String(queryArg.id))}/reopen`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesLeadsRemapOne: build.mutation<SalesLeadsRemapOneApiResponse, SalesLeadsRemapOneApiArg>({
      query: (queryArg) => ({
        url: `/sales/leads/v1/${encodeURIComponent(String(queryArg.id))}/remap`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesJoinersList: build.query<SalesJoinersListApiResponse, SalesJoinersListApiArg>({
      query: (queryArg) => ({
        url: `/sales/joiners/v1/`,
        params: {
          ownerId: queryArg.ownerId,
          fromDate: queryArg.fromDate,
          toDate: queryArg.toDate,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    salesJoinersSearch: build.mutation<SalesJoinersSearchApiResponse, SalesJoinersSearchApiArg>({
      query: (queryArg) => ({
        url: `/sales/joiners/v1/search`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesJoinersDetail: build.query<SalesJoinersDetailApiResponse, SalesJoinersDetailApiArg>({
      query: (queryArg) => ({
        url: `/sales/joiners/v1/${encodeURIComponent(String(queryArg.agentId))}`,
      }),
    }),
    salesOverdueList: build.query<SalesOverdueListApiResponse, SalesOverdueListApiArg>({
      query: (queryArg) => ({
        url: `/sales/overdue/v1/`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          ownerId: queryArg.ownerId,
          minDpd: queryArg.minDpd,
          maxDpd: queryArg.maxDpd,
          disbursalMonth: queryArg.disbursalMonth,
          notContactedSince: queryArg.notContactedSince,
        },
      }),
    }),
    salesOverdueSearch: build.mutation<SalesOverdueSearchApiResponse, SalesOverdueSearchApiArg>({
      query: (queryArg) => ({
        url: `/sales/overdue/v1/search`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesOverdueOptions: build.query<SalesOverdueOptionsApiResponse, SalesOverdueOptionsApiArg>({
      query: () => ({ url: `/sales/overdue/v1/options` }),
    }),
    salesOverdueDetail: build.query<SalesOverdueDetailApiResponse, SalesOverdueDetailApiArg>({
      query: (queryArg) => ({
        url: `/sales/overdue/v1/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    salesOverdueHistory: build.query<SalesOverdueHistoryApiResponse, SalesOverdueHistoryApiArg>({
      query: (queryArg) => ({
        url: `/sales/overdue/v1/${encodeURIComponent(String(queryArg.id))}/history`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    salesOverduePhoto: build.query<SalesOverduePhotoApiResponse, SalesOverduePhotoApiArg>({
      query: (queryArg) => ({
        url: `/sales/overdue/v1/interactions/${encodeURIComponent(String(queryArg.id))}/photo/${encodeURIComponent(String(queryArg.kind))}`,
      }),
    }),
    salesVisitsOptions: build.query<SalesVisitsOptionsApiResponse, SalesVisitsOptionsApiArg>({
      query: () => ({ url: `/sales/visits/v1/options` }),
    }),
    salesVisitsList: build.query<SalesVisitsListApiResponse, SalesVisitsListApiArg>({
      query: (queryArg) => ({
        url: `/sales/visits/v1/`,
        params: {
          subjectType: queryArg.subjectType,
          subjectId: queryArg.subjectId,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    salesVisitsPhoto: build.query<SalesVisitsPhotoApiResponse, SalesVisitsPhotoApiArg>({
      query: (queryArg) => ({
        url: `/sales/visits/v1/${encodeURIComponent(String(queryArg.id))}/photo`,
      }),
    }),
    salesDsrList: build.query<SalesDsrListApiResponse, SalesDsrListApiArg>({
      query: (queryArg) => ({
        url: `/sales/dsr/v1/`,
        params: {
          fromDate: queryArg.fromDate,
          toDate: queryArg.toDate,
          employeeId: queryArg.employeeId,
          managerId: queryArg.managerId,
          limit: queryArg.limit,
          cursor: queryArg.cursor,
        },
      }),
    }),
    salesDsrDetail: build.query<SalesDsrDetailApiResponse, SalesDsrDetailApiArg>({
      query: (queryArg) => ({
        url: `/sales/dsr/v1/${encodeURIComponent(String(queryArg.employeeId))}`,
        params: {
          fromDate: queryArg.fromDate,
          toDate: queryArg.toDate,
        },
      }),
    }),
    salesDsrActivities: build.query<SalesDsrActivitiesApiResponse, SalesDsrActivitiesApiArg>({
      query: (queryArg) => ({
        url: `/sales/dsr/v1/${encodeURIComponent(String(queryArg.employeeId))}/activities`,
        params: {
          date: queryArg.date,
          limit: queryArg.limit,
          cursor: queryArg.cursor,
        },
      }),
    }),
    salesReportsList: build.query<SalesReportsListApiResponse, SalesReportsListApiArg>({
      query: () => ({ url: `/sales/reports/v1/` }),
    }),
    salesReportsDetail: build.query<SalesReportsDetailApiResponse, SalesReportsDetailApiArg>({
      query: (queryArg) => ({
        url: `/sales/reports/v1/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    salesReportsRun: build.mutation<SalesReportsRunApiResponse, SalesReportsRunApiArg>({
      query: (queryArg) => ({
        url: `/sales/reports/v1/${encodeURIComponent(String(queryArg.id))}/run`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesReportsLookup: build.mutation<SalesReportsLookupApiResponse, SalesReportsLookupApiArg>({
      query: (queryArg) => ({
        url: `/sales/reports/v1/${encodeURIComponent(String(queryArg.id))}/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesReportsDownload: build.mutation<
      SalesReportsDownloadApiResponse,
      SalesReportsDownloadApiArg
    >({
      query: (queryArg) => ({
        url: `/sales/reports/v1/${encodeURIComponent(String(queryArg.id))}/download`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesReportsExportCreate: build.mutation<
      SalesReportsExportCreateApiResponse,
      SalesReportsExportCreateApiArg
    >({
      query: (queryArg) => ({
        url: `/sales/reports/v1/${encodeURIComponent(String(queryArg.id))}/exports`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesReportsExportList: build.query<
      SalesReportsExportListApiResponse,
      SalesReportsExportListApiArg
    >({
      query: () => ({ url: `/sales/reports/v1/exports` }),
    }),
    salesReportsExportFile: build.query<
      SalesReportsExportFileApiResponse,
      SalesReportsExportFileApiArg
    >({
      query: (queryArg) => ({
        url: `/sales/reports/v1/exports/${encodeURIComponent(String(queryArg.id))}/file`,
      }),
    }),
    salesTeamList: build.query<SalesTeamListApiResponse, SalesTeamListApiArg>({
      query: (queryArg) => ({
        url: `/sales/team/v1/`,
        params: {
          search: queryArg.search,
          managerId: queryArg.managerId,
          status: queryArg.status,
          limit: queryArg.limit,
          offset: queryArg.offset,
        },
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as api };
export type SalesAuthCaptchaApiResponse = /** status 200 Default Response */ {
  id: string;
  image: string;
  length: number;
  expiresIn: number;
};
export type SalesAuthCaptchaApiArg = void;
export type SalesAuthLoginApiResponse = /** status 200 Default Response */ {
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
  challengeId: string;
  maskedMobile: string;
};
export type SalesAuthLoginApiArg = {
  body: {
    mobile: string;
    captcha: {
      id: string;
      answer: string;
    };
  };
};
export type SalesAuthOtpResendApiResponse = /** status 200 Default Response */ {
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
};
export type SalesAuthOtpResendApiArg = {
  challengeId: string;
};
export type SalesAuthOtpVerifyApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type SalesAuthOtpVerifyApiArg = {
  challengeId: string;
  body: {
    code: string;
  };
};
export type SalesAuthLogoutApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type SalesAuthLogoutApiArg = void;
export type SalesMeApiResponse = /** status 200 Default Response */ {
  employeeId: string;
  employeeCode: string;
  name: string;
  levelLabel: string;
  permissions: string[];
  maskedMobile: string;
};
export type SalesMeApiArg = void;
export type SalesAttendanceDayApiResponse = /** status 200 Default Response */ {
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  eventDate: string;
  punches: {
    eventId: string;
    eventType: "check_in" | "check_out";
    eventDate: string;
    geofenceStatus: "not_checked" | "inside" | "outside_flagged" | "outside_rejected";
    status: "recorded" | "corrected" | "voided";
    recordedAt: string;
  }[];
  open: boolean;
  message: string | null;
  serverTime: string;
  trackingEndsAt: string;
  shouldTrack: boolean;
  trackingIntervalMinutes: number;
  trackingEndTime: string;
};
export type SalesAttendanceDayApiArg = {
  employeeId?: string;
  date?: string;
};
export type SalesTrailDayApiResponse = /** status 200 Default Response */ {
  employeeId: string;
  eventDate: string;
  trackingIntervalMinutes: number;
  trackingEndTime: string;
  total: number;
  limit: number;
  offset: number;
  points: {
    id: string;
    deviceId: string;
    seq: number;
    lat: number;
    lon: number;
    accuracyM: number;
    fixTime: string;
    provider: string;
    isMock: boolean;
    address: string | null;
  }[];
  periods: {
    startedAt: string;
    endedAt: string;
    open: boolean;
  }[];
  gaps: {
    startedAt: string;
    endedAt: string;
    durationMinutes: number;
  }[];
};
export type SalesTrailDayApiArg = {
  employeeId?: string;
  date?: string;
  limit?: number;
  offset?: number;
};
export type SalesLeadsOptionsApiResponse = /** status 200 Default Response */ {
  businessTypes: {
    value: string;
    label: string;
    sort: number;
  }[];
  businessPotentials: {
    value: string;
    label: string;
    sort: number;
  }[];
  productsInterested: {
    value: string;
    label: string;
    sort: number;
  }[];
};
export type SalesLeadsOptionsApiArg = void;
export type SalesLeadsCreateApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      customerType: "agent" | "merchant";
      outcome: "prospect" | "onboarding" | "not_interested";
      status:
        | "new"
        | "onboarding_in_progress"
        | "kyc_submitted"
        | "approved"
        | "rejected"
        | "not_interested";
      customerName: string;
      shopName: string;
      rmnMasked: string;
      city: string;
      state: string;
      pincode: string;
      businessType: string;
      businessPotential: string;
      ownerEmployeeId: string;
      ownerName: string;
      ownerEmployeeCode: string;
      nextVisitAt: string | null;
      formSubmittedAt: string;
      kycSubmittedAt: string | null;
      version: number;
      createdAt: string;
      updatedAt: string;
      rmn: string;
      shopPhotoFileId: string;
      latitude: number;
      longitude: number;
      accuracyM: number;
      locationFixAt: string;
      shopAddress: string;
      district: string;
      remarks: string | null;
      email: string | null;
      alternateMobile: string | null;
      alternateMobileMasked: string | null;
      productsInterested: string[];
      competitor: string | null;
      createdByEmployeeId: string;
      applicationId: string | null;
      agentId: string | null;
    }
  | /** status 201 Default Response */ {
      id: string;
      customerType: "agent" | "merchant";
      outcome: "prospect" | "onboarding" | "not_interested";
      status:
        | "new"
        | "onboarding_in_progress"
        | "kyc_submitted"
        | "approved"
        | "rejected"
        | "not_interested";
      customerName: string;
      shopName: string;
      rmnMasked: string;
      city: string;
      state: string;
      pincode: string;
      businessType: string;
      businessPotential: string;
      ownerEmployeeId: string;
      ownerName: string;
      ownerEmployeeCode: string;
      nextVisitAt: string | null;
      formSubmittedAt: string;
      kycSubmittedAt: string | null;
      version: number;
      createdAt: string;
      updatedAt: string;
      rmn: string;
      shopPhotoFileId: string;
      latitude: number;
      longitude: number;
      accuracyM: number;
      locationFixAt: string;
      shopAddress: string;
      district: string;
      remarks: string | null;
      email: string | null;
      alternateMobile: string | null;
      alternateMobileMasked: string | null;
      productsInterested: string[];
      competitor: string | null;
      createdByEmployeeId: string;
      applicationId: string | null;
      agentId: string | null;
    };
export type SalesLeadsCreateApiArg = {
  "idempotency-key": string;
  body: {
    customerType: "agent" | "merchant";
    outcome: "prospect" | "onboarding" | "not_interested";
    customerName: string;
    shopName: string;
    rmn: string;
    shopPhotoFileId: string;
    shopAddress: string;
    pincode: string;
    city: string;
    district: string;
    state: string;
    businessType: string;
    businessPotential: string;
    remarks?: string | null;
    nextVisitAt?: string | null;
    email?: string | null;
    alternateMobile?: string | null;
    productsInterested?: string[];
    competitor?: string | null;
  };
};
export type SalesLeadsListApiResponse = /** status 200 Default Response */ {
  total: number;
  limit: number;
  offset: number;
  items: {
    id: string;
    customerType: "agent" | "merchant";
    outcome: "prospect" | "onboarding" | "not_interested";
    status:
      | "new"
      | "onboarding_in_progress"
      | "kyc_submitted"
      | "approved"
      | "rejected"
      | "not_interested";
    customerName: string;
    shopName: string;
    rmnMasked: string;
    city: string;
    state: string;
    pincode: string;
    businessType: string;
    businessPotential: string;
    ownerEmployeeId: string;
    ownerName: string;
    ownerEmployeeCode: string;
    nextVisitAt: string | null;
    formSubmittedAt: string;
    kycSubmittedAt: string | null;
    version: number;
    createdAt: string;
    updatedAt: string;
  }[];
};
export type SalesLeadsListApiArg = {
  status?:
    "new" | "onboarding_in_progress" | "kyc_submitted" | "approved" | "rejected" | "not_interested";
  fromDate?: string;
  toDate?: string;
  limit?: number;
  offset?: number;
};
export type SalesLeadsSearchApiResponse = /** status 200 Default Response */ {
  total: number;
  limit: number;
  offset: number;
  items: {
    id: string;
    customerType: "agent" | "merchant";
    outcome: "prospect" | "onboarding" | "not_interested";
    status:
      | "new"
      | "onboarding_in_progress"
      | "kyc_submitted"
      | "approved"
      | "rejected"
      | "not_interested";
    customerName: string;
    shopName: string;
    rmnMasked: string;
    city: string;
    state: string;
    pincode: string;
    businessType: string;
    businessPotential: string;
    ownerEmployeeId: string;
    ownerName: string;
    ownerEmployeeCode: string;
    nextVisitAt: string | null;
    formSubmittedAt: string;
    kycSubmittedAt: string | null;
    version: number;
    createdAt: string;
    updatedAt: string;
  }[];
};
export type SalesLeadsSearchApiArg = {
  body: {
    rmn?: string;
    submittedDate?: string;
    limit?: number;
    offset?: number;
  };
};
export type SalesLeadsRemapBulkApiResponse = /** status 200 Default Response */ {
  remappedCount: number;
  items: {
    id: string;
    customerType: "agent" | "merchant";
    outcome: "prospect" | "onboarding" | "not_interested";
    status:
      | "new"
      | "onboarding_in_progress"
      | "kyc_submitted"
      | "approved"
      | "rejected"
      | "not_interested";
    customerName: string;
    shopName: string;
    rmnMasked: string;
    city: string;
    state: string;
    pincode: string;
    businessType: string;
    businessPotential: string;
    ownerEmployeeId: string;
    ownerName: string;
    ownerEmployeeCode: string;
    nextVisitAt: string | null;
    formSubmittedAt: string;
    kycSubmittedAt: string | null;
    version: number;
    createdAt: string;
    updatedAt: string;
  }[];
};
export type SalesLeadsRemapBulkApiArg = {
  body: {
    leadIds: string[];
    newOwnerId: string;
    remark: string;
  };
};
export type SalesLeadsDetailApiResponse = /** status 200 Default Response */ {
  id: string;
  customerType: "agent" | "merchant";
  outcome: "prospect" | "onboarding" | "not_interested";
  status:
    "new" | "onboarding_in_progress" | "kyc_submitted" | "approved" | "rejected" | "not_interested";
  customerName: string;
  shopName: string;
  rmnMasked: string;
  city: string;
  state: string;
  pincode: string;
  businessType: string;
  businessPotential: string;
  ownerEmployeeId: string;
  ownerName: string;
  ownerEmployeeCode: string;
  nextVisitAt: string | null;
  formSubmittedAt: string;
  kycSubmittedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  rmn: string;
  shopPhotoFileId: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  locationFixAt: string;
  shopAddress: string;
  district: string;
  remarks: string | null;
  email: string | null;
  alternateMobile: string | null;
  alternateMobileMasked: string | null;
  productsInterested: string[];
  competitor: string | null;
  createdByEmployeeId: string;
  applicationId: string | null;
  agentId: string | null;
  businessTypeLabel: string;
  businessPotentialLabel: string;
  productsInterestedLabels: string[];
  canRecordVisit?: boolean;
  events: {
    id: string;
    eventType: string;
    actorType: string;
    actorEmployeeId: string | null;
    actorAdminId: string | null;
    fromStatus: string | null;
    toStatus: string | null;
    fromOwnerId: string | null;
    toOwnerId: string | null;
    changes: {
      [key: string]: any;
    };
    remark: string | null;
    createdAt: string;
  }[];
};
export type SalesLeadsDetailApiArg = {
  id: string;
};
export type SalesLeadsEditApiResponse = /** status 200 Default Response */ {
  id: string;
  customerType: "agent" | "merchant";
  outcome: "prospect" | "onboarding" | "not_interested";
  status:
    "new" | "onboarding_in_progress" | "kyc_submitted" | "approved" | "rejected" | "not_interested";
  customerName: string;
  shopName: string;
  rmnMasked: string;
  city: string;
  state: string;
  pincode: string;
  businessType: string;
  businessPotential: string;
  ownerEmployeeId: string;
  ownerName: string;
  ownerEmployeeCode: string;
  nextVisitAt: string | null;
  formSubmittedAt: string;
  kycSubmittedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  rmn: string;
  shopPhotoFileId: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  locationFixAt: string;
  shopAddress: string;
  district: string;
  remarks: string | null;
  email: string | null;
  alternateMobile: string | null;
  alternateMobileMasked: string | null;
  productsInterested: string[];
  competitor: string | null;
  createdByEmployeeId: string;
  applicationId: string | null;
  agentId: string | null;
};
export type SalesLeadsEditApiArg = {
  id: string;
  body: {
    expectedVersion: number;
    customerType?: "agent" | "merchant";
    outcome?: "prospect" | "onboarding" | "not_interested";
    customerName?: string;
    shopName?: string;
    rmn?: string;
    shopPhotoFileId?: string;
    shopAddress?: string;
    pincode?: string;
    city?: string;
    district?: string;
    state?: string;
    businessType?: string;
    businessPotential?: string;
    remarks?: string | null;
    nextVisitAt?: string | null;
    email?: string | null;
    alternateMobile?: string | null;
    productsInterested?: string[];
    competitor?: string | null;
  };
};
export type SalesLeadsPhotoApiResponse = /** status 200 Default Response */ any;
export type SalesLeadsPhotoApiArg = {
  id: string;
};
export type SalesLeadsMarkNotInterestedApiResponse = /** status 200 Default Response */ {
  id: string;
  customerType: "agent" | "merchant";
  outcome: "prospect" | "onboarding" | "not_interested";
  status:
    "new" | "onboarding_in_progress" | "kyc_submitted" | "approved" | "rejected" | "not_interested";
  customerName: string;
  shopName: string;
  rmnMasked: string;
  city: string;
  state: string;
  pincode: string;
  businessType: string;
  businessPotential: string;
  ownerEmployeeId: string;
  ownerName: string;
  ownerEmployeeCode: string;
  nextVisitAt: string | null;
  formSubmittedAt: string;
  kycSubmittedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  rmn: string;
  shopPhotoFileId: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  locationFixAt: string;
  shopAddress: string;
  district: string;
  remarks: string | null;
  email: string | null;
  alternateMobile: string | null;
  alternateMobileMasked: string | null;
  productsInterested: string[];
  competitor: string | null;
  createdByEmployeeId: string;
  applicationId: string | null;
  agentId: string | null;
};
export type SalesLeadsMarkNotInterestedApiArg = {
  id: string;
  body: {
    remark: string;
  };
};
export type SalesLeadsReopenApiResponse = /** status 200 Default Response */ {
  id: string;
  customerType: "agent" | "merchant";
  outcome: "prospect" | "onboarding" | "not_interested";
  status:
    "new" | "onboarding_in_progress" | "kyc_submitted" | "approved" | "rejected" | "not_interested";
  customerName: string;
  shopName: string;
  rmnMasked: string;
  city: string;
  state: string;
  pincode: string;
  businessType: string;
  businessPotential: string;
  ownerEmployeeId: string;
  ownerName: string;
  ownerEmployeeCode: string;
  nextVisitAt: string | null;
  formSubmittedAt: string;
  kycSubmittedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  rmn: string;
  shopPhotoFileId: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  locationFixAt: string;
  shopAddress: string;
  district: string;
  remarks: string | null;
  email: string | null;
  alternateMobile: string | null;
  alternateMobileMasked: string | null;
  productsInterested: string[];
  competitor: string | null;
  createdByEmployeeId: string;
  applicationId: string | null;
  agentId: string | null;
};
export type SalesLeadsReopenApiArg = {
  id: string;
  body: {
    outcome: "prospect" | "onboarding";
    nextVisitAt?: string | null;
    remark?: string;
  };
};
export type SalesLeadsRemapOneApiResponse = /** status 200 Default Response */ {
  id: string;
  customerType: "agent" | "merchant";
  outcome: "prospect" | "onboarding" | "not_interested";
  status:
    "new" | "onboarding_in_progress" | "kyc_submitted" | "approved" | "rejected" | "not_interested";
  customerName: string;
  shopName: string;
  rmnMasked: string;
  city: string;
  state: string;
  pincode: string;
  businessType: string;
  businessPotential: string;
  ownerEmployeeId: string;
  ownerName: string;
  ownerEmployeeCode: string;
  nextVisitAt: string | null;
  formSubmittedAt: string;
  kycSubmittedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type SalesLeadsRemapOneApiArg = {
  id: string;
  body: {
    newOwnerId: string;
    remark: string;
  };
};
export type SalesJoinersListApiResponse = /** status 200 Default Response */ {
  limit: number;
  nextCursor: string | null;
  items: {
    agentId: string;
    agentCode: string | null;
    leadId: string;
    customerName: string;
    shopName: string;
    rmnMasked: string;
    ownerEmployeeId: string;
    ownerName: string;
    ownerEmployeeCode: string;
    approvedAt: string;
    agentStatus: "active" | "blocked";
    lastVisitAt: string | null;
  }[];
};
export type SalesJoinersListApiArg = {
  ownerId?: string;
  fromDate?: string;
  toDate?: string;
  cursor?: string;
  limit?: number;
};
export type SalesJoinersSearchApiResponse = /** status 200 Default Response */ {
  limit: number;
  nextCursor: string | null;
  items: {
    agentId: string;
    agentCode: string | null;
    leadId: string;
    customerName: string;
    shopName: string;
    rmnMasked: string;
    ownerEmployeeId: string;
    ownerName: string;
    ownerEmployeeCode: string;
    approvedAt: string;
    agentStatus: "active" | "blocked";
    lastVisitAt: string | null;
  }[];
};
export type SalesJoinersSearchApiArg = {
  body: {
    query?: string;
    ownerId?: string;
    fromDate?: string;
    toDate?: string;
    cursor?: string;
    limit?: number;
  };
};
export type SalesJoinersDetailApiResponse = /** status 200 Default Response */ {
  agentId: string;
  agentCode: string | null;
  leadId: string;
  customerName: string;
  shopName: string;
  rmnMasked: string;
  ownerEmployeeId: string;
  ownerName: string;
  ownerEmployeeCode: string;
  approvedAt: string;
  agentStatus: "active" | "blocked";
  lastVisitAt: string | null;
  customerType: "agent" | "merchant";
  outcome: "prospect" | "onboarding" | "not_interested";
  status:
    "new" | "onboarding_in_progress" | "kyc_submitted" | "approved" | "rejected" | "not_interested";
  rmn: string;
  shopPhotoFileId: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  locationFixAt: string;
  shopAddress: string;
  pincode: string;
  city: string;
  district: string;
  state: string;
  businessType: string;
  businessTypeLabel: string;
  businessPotential: string;
  businessPotentialLabel: string;
  remarks: string | null;
  nextVisitAt: string | null;
  email: string | null;
  alternateMobile: string | null;
  alternateMobileMasked: string | null;
  productsInterested: string[];
  productsInterestedLabels: string[];
  competitor: string | null;
  createdByEmployeeId: string;
  applicationId: string | null;
  formSubmittedAt: string;
  kycSubmittedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  canRecordVisit?: boolean;
  events: {
    id: string;
    eventType: string;
    actorType: string;
    actorEmployeeId: string | null;
    actorAdminId: string | null;
    fromStatus: string | null;
    toStatus: string | null;
    fromOwnerId: string | null;
    toOwnerId: string | null;
    changes: {
      [key: string]: any;
    };
    remark: string | null;
    createdAt: string;
  }[];
};
export type SalesJoinersDetailApiArg = {
  agentId: string;
};
export type SalesOverdueListApiResponse = /** status 200 Default Response */ {
  limit: number;
  nextCursor: string | null;
  items: {
    asOfDate: string;
    overdueAmountPaise: number;
    dpd: number;
    listed: boolean;
    id: string;
    loanId: string;
    customerName: string;
    customerMobileMasked: string;
    customerType: "agent" | "merchant";
    shopName: string | null;
    ownerEmployeeId: string;
    ownerName: string;
    ownerEmployeeCode: string;
    ediPaise: number | null;
    disbursalDate: string | null;
  }[];
};
export type SalesOverdueListApiArg = {
  cursor?: string;
  limit?: number;
  ownerId?: string;
  minDpd?: number;
  maxDpd?: number;
  disbursalMonth?: string;
  notContactedSince?: string;
};
export type SalesOverdueSearchApiResponse = /** status 200 Default Response */ {
  limit: number;
  nextCursor: string | null;
  items: {
    asOfDate: string;
    overdueAmountPaise: number;
    dpd: number;
    listed: boolean;
    id: string;
    loanId: string;
    customerName: string;
    customerMobileMasked: string;
    customerType: "agent" | "merchant";
    shopName: string | null;
    ownerEmployeeId: string;
    ownerName: string;
    ownerEmployeeCode: string;
    ediPaise: number | null;
    disbursalDate: string | null;
  }[];
};
export type SalesOverdueSearchApiArg = {
  body: {
    cursor?: string;
    limit?: number;
    ownerId?: string;
    minDpd?: number;
    maxDpd?: number;
    disbursalMonth?: string;
    notContactedSince?: string;
    query: string;
  };
};
export type SalesOverdueOptionsApiResponse = /** status 200 Default Response */ {
  outcomes: {
    label: string;
    value: string;
    sort: number;
    requiresNextDate: boolean;
  }[];
  nonPaymentReasons: {
    label: string;
    value: string;
    sort: number;
    requiresNextDate: boolean;
  }[];
};
export type SalesOverdueOptionsApiArg = void;
export type SalesOverdueDetailApiResponse = /** status 200 Default Response */ {
  asOfDate: string;
  overdueAmountPaise: number;
  dpd: number;
  listed: boolean;
  id: string;
  loanId: string;
  customerName: string;
  customerMobileMasked: string;
  customerType: "agent" | "merchant";
  shopName: string | null;
  ownerEmployeeId: string;
  ownerName: string;
  ownerEmployeeCode: string;
  ediPaise: number | null;
  disbursalDate: string | null;
  latitude: number | null;
  longitude: number | null;
  canRecordVisit: boolean;
  customerMobile: string | null;
  alternateMobile: string | null;
  shopAddress: string;
  pincode: string;
  agentCode: string | null;
  lender: string | null;
  loanAmountPaise: number | null;
  lastPaymentDate: string | null;
};
export type SalesOverdueDetailApiArg = {
  id: string;
};
export type SalesOverdueHistoryApiResponse = /** status 200 Default Response */ {
  limit: number;
  nextCursor: string | null;
  items: {
    id: string;
    interactionType: "visit" | "call";
    employeeName: string;
    employeeCode: string;
    outcome: string;
    outcomeLabel: string;
    remarks: string | null;
    nextVisitAt: string | null;
    paymentMade: boolean | null;
    paymentAmountPaise: number | null;
    nonPaymentReason: string | null;
    nonPaymentReasonLabel: string | null;
    hasPaymentProof: boolean;
    hasShopPhoto: boolean;
    shopAddress: string | null;
    pincode: string | null;
    alternateMobile: string | null;
    latitude: number | null;
    longitude: number | null;
    accuracyM: number | null;
    locationFixAt: string | null;
    distanceM: number | null;
    createdAt: string;
  }[];
  figureHistory: {
    asOfDate: string;
    overdueAmountPaise: number;
    dpd: number;
    listed: boolean;
  }[];
};
export type SalesOverdueHistoryApiArg = {
  cursor?: string;
  limit?: number;
  id: string;
};
export type SalesOverduePhotoApiResponse = /** status 200 Default Response */ any;
export type SalesOverduePhotoApiArg = {
  id: string;
  kind: "proof" | "shop";
};
export type SalesVisitsOptionsApiResponse = /** status 200 Default Response */ {
  outcomes: {
    value: string;
    label: string;
    sort: number;
  }[];
};
export type SalesVisitsOptionsApiArg = void;
export type SalesVisitsListApiResponse = /** status 200 Default Response */ {
  limit: number;
  nextCursor: string | null;
  items: {
    id: string;
    subjectType: "lead" | "joiner";
    subjectId: string;
    interactionType: "visit" | "call";
    employeeId: string;
    employeeName: string;
    employeeCode: string;
    shopPhotoFileId: string;
    latitude: number;
    longitude: number;
    accuracyM: number;
    locationFixAt: string;
    distanceM: number | null;
    outcome: string;
    outcomeLabel: string;
    remarks: string | null;
    nextVisitAt: string | null;
    createdAt: string;
  }[];
};
export type SalesVisitsListApiArg = {
  subjectType: "lead" | "joiner";
  subjectId: string;
  cursor?: string;
  limit?: number;
};
export type SalesVisitsPhotoApiResponse = /** status 200 Default Response */ any;
export type SalesVisitsPhotoApiArg = {
  id: string;
};
export type SalesDsrListApiResponse = /** status 200 Default Response */ {
  fromDate: string;
  toDate: string;
  items: {
    employeeId: string;
    employeeCode: string;
    name: string;
    status: "active" | "inactive";
    totals: {
      daysPresent: number;
      firstInAt: string | null;
      lastOutAt: string | null;
      leadsCreated: number;
      leadsMovedToOnboarding: number;
      kycSubmitted: number;
      approved: number;
      rejected: number;
      leadVisits: number;
      agentVisits: number;
      overdueCalls: number;
      overdueVisits: number;
      customerReportedPaymentCount: number;
      customerReportedPaymentPaise: number;
    };
  }[];
  nextCursor: string | null;
};
export type SalesDsrListApiArg = {
  fromDate?: string;
  toDate?: string;
  employeeId?: string;
  managerId?: string;
  limit?: number;
  cursor?: string;
};
export type SalesDsrDetailApiResponse = /** status 200 Default Response */ {
  employeeId: string;
  employeeCode: string;
  name: string;
  status: "active" | "inactive";
  totals: {
    daysPresent: number;
    firstInAt: string | null;
    lastOutAt: string | null;
    leadsCreated: number;
    leadsMovedToOnboarding: number;
    kycSubmitted: number;
    approved: number;
    rejected: number;
    leadVisits: number;
    agentVisits: number;
    overdueCalls: number;
    overdueVisits: number;
    customerReportedPaymentCount: number;
    customerReportedPaymentPaise: number;
  };
  fromDate: string;
  toDate: string;
  days: {
    date: string;
    totals: {
      daysPresent: number;
      firstInAt: string | null;
      lastOutAt: string | null;
      leadsCreated: number;
      leadsMovedToOnboarding: number;
      kycSubmitted: number;
      approved: number;
      rejected: number;
      leadVisits: number;
      agentVisits: number;
      overdueCalls: number;
      overdueVisits: number;
      customerReportedPaymentCount: number;
      customerReportedPaymentPaise: number;
    };
  }[];
};
export type SalesDsrDetailApiArg = {
  fromDate?: string;
  toDate?: string;
  employeeId: string;
};
export type SalesDsrActivitiesApiResponse = /** status 200 Default Response */ {
  date: string;
  items: {
    time: string;
    kind:
      | "punch_in"
      | "punch_out"
      | "lead_created"
      | "lead_status_change"
      | "lead_visit"
      | "agent_visit"
      | "overdue_call"
      | "overdue_visit";
    label: string;
    outcomeLabel: string | null;
    subjectHidden: boolean;
    subjectId?: string;
    subjectName?: string;
    distanceM: number | null;
  }[];
  nextCursor: string | null;
};
export type SalesDsrActivitiesApiArg = {
  date?: string;
  limit?: number;
  cursor?: string;
  employeeId: string;
};
export type SalesReportsListApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    versionId: string;
    name: string;
    group: string;
  }[];
};
export type SalesReportsListApiArg = void;
export type SalesReportsDetailApiResponse = /** status 200 Default Response */ {
  id: string;
  versionId: string;
  name: string;
  group: string;
  levels: {
    columns: {
      label: string;
      type: "text" | "number" | "money" | "date" | "datetime";
    }[];
  }[];
  filters: {
    key: string;
    label: string;
    kind: "select" | "lookup" | "text" | "number";
    valueType: "text" | "number" | "money" | "date" | "datetime";
    required: boolean;
    options: {
      value: string;
      label: string;
    }[];
  }[];
  date: {
    label: string;
    mode: "range" | "month";
    required: boolean;
    maxDays: number;
    start: {
      from?: string;
      to?: string;
      month?: string;
    } | null;
  } | null;
  output: {
    table: boolean;
    download: boolean;
    background: boolean;
  };
};
export type SalesReportsDetailApiArg = {
  id: string;
};
export type SalesReportsRunApiResponse = /** status 200 Default Response */ {
  items: {
    cells: (string | null)[];
    key: string | null;
  }[];
  nextCursor: number | null;
  capped: boolean;
};
export type SalesReportsRunApiArg = {
  id: string;
  body: {
    versionId: string;
    filters?: {
      key: string;
      values?: string[];
      text?: string;
      min?: number;
      max?: number;
    }[];
    date?: {
      from?: string;
      to?: string;
      month?: string;
    };
    path?: string[];
    limit?: number;
    cursor?: number;
  };
};
export type SalesReportsLookupApiResponse = /** status 200 Default Response */ {
  items: {
    value: string;
    label: string;
  }[];
};
export type SalesReportsLookupApiArg = {
  id: string;
  body: {
    versionId: string;
    filter: string;
    search?: string;
  };
};
export type SalesReportsDownloadApiResponse = /** status 200 Default Response */ string;
export type SalesReportsDownloadApiArg = {
  id: string;
  body: {
    versionId: string;
    filters?: {
      key: string;
      values?: string[];
      text?: string;
      min?: number;
      max?: number;
    }[];
    date?: {
      from?: string;
      to?: string;
      month?: string;
    };
    path?: string[];
  };
};
export type SalesReportsExportCreateApiResponse = /** status 202 Default Response */ {
  id: string;
  reportId: string;
  name: string;
  status: "queued" | "running" | "ready" | "failed" | "expired";
  failure: ("too_large" | "not_allowed" | "error") | null;
  rowCount: number | null;
  capped: boolean;
  createdAt: string;
  expiresAt: string | null;
};
export type SalesReportsExportCreateApiArg = {
  id: string;
  body: {
    versionId: string;
    filters?: {
      key: string;
      values?: string[];
      text?: string;
      min?: number;
      max?: number;
    }[];
    date?: {
      from?: string;
      to?: string;
      month?: string;
    };
    path?: string[];
  };
};
export type SalesReportsExportListApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    reportId: string;
    name: string;
    status: "queued" | "running" | "ready" | "failed" | "expired";
    failure: ("too_large" | "not_allowed" | "error") | null;
    rowCount: number | null;
    capped: boolean;
    createdAt: string;
    expiresAt: string | null;
  }[];
};
export type SalesReportsExportListApiArg = void;
export type SalesReportsExportFileApiResponse = /** status 200 Default Response */ string;
export type SalesReportsExportFileApiArg = {
  id: string;
};
export type SalesTeamListApiResponse = /** status 200 Default Response */ {
  total: number;
  limit: number;
  offset: number;
  items: {
    employeeId: string;
    employeeCode: string;
    name: string;
    levelLabel: string;
    managerId: string | null;
    managerName: string | null;
    status: "active" | "inactive";
    relation: "self" | "own_line" | "tail";
    directReports: number;
    attendanceToday: {
      state: "none" | "in" | "out";
      firstInAt: string | null;
      lastOutAt: string | null;
    };
  }[];
};
export type SalesTeamListApiArg = {
  search?: string;
  managerId?: string;
  status?: "active" | "inactive" | "all";
  limit?: number;
  offset?: number;
};
export type FieldErrors = {
  [key: string]: string;
};
export type Problem = {
  type: string;
  title: string;
  status: number;
  code: string;
  reason?: string;
  detail: string;
  requestId: string;
  moneyBlockedUntil?: string;
  attemptsLeft?: number;
  required?: string[];
  fieldErrors?: FieldErrors;
};
