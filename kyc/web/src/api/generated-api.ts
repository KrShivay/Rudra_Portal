// Generated from contracts/admin-api/openapi.json. Do not edit.
import { emptyApi as api } from "./base-api";
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    postAdminAuthV1Login: build.mutation<
      PostAdminAuthV1LoginApiResponse,
      PostAdminAuthV1LoginApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/auth/v1/login`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postAdminAuthV1Logout: build.mutation<
      PostAdminAuthV1LogoutApiResponse,
      PostAdminAuthV1LogoutApiArg
    >({
      query: () => ({ url: `/admin/auth/v1/logout`, method: "POST" }),
    }),
    getAdminAuthV1Me: build.query<GetAdminAuthV1MeApiResponse, GetAdminAuthV1MeApiArg>({
      query: () => ({ url: `/admin/auth/v1/me` }),
    }),
    postAdminAuthV1PasswordChange: build.mutation<
      PostAdminAuthV1PasswordChangeApiResponse,
      PostAdminAuthV1PasswordChangeApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/auth/v1/password/change`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postKycCasesV1CrmAgents: build.mutation<
      PostKycCasesV1CrmAgentsApiResponse,
      PostKycCasesV1CrmAgentsApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/crm/agents`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getKycCasesV1Dashboard: build.query<
      GetKycCasesV1DashboardApiResponse,
      GetKycCasesV1DashboardApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/dashboard`,
        params: {
          submittedFrom: queryArg.submittedFrom,
          submittedTo: queryArg.submittedTo,
          dateBasis: queryArg.dateBasis,
        },
      }),
    }),
    getKycCasesV1Officers: build.query<
      GetKycCasesV1OfficersApiResponse,
      GetKycCasesV1OfficersApiArg
    >({
      query: () => ({ url: `/kyc/cases/v1/officers` }),
    }),
    getKycCasesV1Open: build.query<GetKycCasesV1OpenApiResponse, GetKycCasesV1OpenApiArg>({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/open`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          sort: queryArg.sort,
          officerId: queryArg.officerId,
          unassigned: queryArg.unassigned,
        },
      }),
    }),
    patchKycCasesV1Profile: build.mutation<
      PatchKycCasesV1ProfileApiResponse,
      PatchKycCasesV1ProfileApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/profile`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    postKycCasesV1ProfileLookup: build.mutation<
      PostKycCasesV1ProfileLookupApiResponse,
      PostKycCasesV1ProfileLookupApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/profile/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postKycCasesV1ProfileQuickUpload: build.mutation<
      PostKycCasesV1ProfileQuickUploadApiResponse,
      PostKycCasesV1ProfileQuickUploadApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/profile/quick-upload`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentId: build.query<
      GetKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentIdApiResponse,
      GetKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentIdApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/profile/reviews/${encodeURIComponent(String(queryArg.reviewId))}/documents/${encodeURIComponent(String(queryArg.documentId))}`,
      }),
    }),
    getKycCasesV1Queue: build.query<GetKycCasesV1QueueApiResponse, GetKycCasesV1QueueApiArg>({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/queue`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          sort: queryArg.sort,
          reference: queryArg.reference,
          agentMobile: queryArg.agentMobile,
          agentPan: queryArg.agentPan,
          agentCode: queryArg.agentCode,
          actionable: queryArg.actionable,
        },
      }),
    }),
    getKycCasesV1QueueCounts: build.query<
      GetKycCasesV1QueueCountsApiResponse,
      GetKycCasesV1QueueCountsApiArg
    >({
      query: () => ({ url: `/kyc/cases/v1/queue/counts` }),
    }),
    getKycCasesV1Reasons: build.query<GetKycCasesV1ReasonsApiResponse, GetKycCasesV1ReasonsApiArg>({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reasons`,
        params: {
          includeRetired: queryArg.includeRetired,
        },
      }),
    }),
    createKycReviewReason: build.mutation<
      CreateKycReviewReasonApiResponse,
      CreateKycReviewReasonApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reasons`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    updateKycReviewReason: build.mutation<
      UpdateKycReviewReasonApiResponse,
      UpdateKycReviewReasonApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reasons/${encodeURIComponent(String(queryArg.code))}`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    restoreKycReviewReason: build.mutation<
      RestoreKycReviewReasonApiResponse,
      RestoreKycReviewReasonApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reasons/${encodeURIComponent(String(queryArg.code))}/restore`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    retireKycReviewReason: build.mutation<
      RetireKycReviewReasonApiResponse,
      RetireKycReviewReasonApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reasons/${encodeURIComponent(String(queryArg.code))}/retire`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postKycCasesV1Reports: build.mutation<
      PostKycCasesV1ReportsApiResponse,
      PostKycCasesV1ReportsApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reports`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postKycCasesV1ReportsExport: build.mutation<
      PostKycCasesV1ReportsExportApiResponse,
      PostKycCasesV1ReportsExportApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reports/export`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getKycCasesV1ReviewsByReviewId: build.query<
      GetKycCasesV1ReviewsByReviewIdApiResponse,
      GetKycCasesV1ReviewsByReviewIdApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reviews/${encodeURIComponent(String(queryArg.reviewId))}`,
      }),
    }),
    postKycCasesV1ReviewsByReviewIdDecision: build.mutation<
      PostKycCasesV1ReviewsByReviewIdDecisionApiResponse,
      PostKycCasesV1ReviewsByReviewIdDecisionApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reviews/${encodeURIComponent(String(queryArg.reviewId))}/decision`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getKycCasesV1ReviewsByReviewIdDocumentsAndDocumentId: build.query<
      GetKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdApiResponse,
      GetKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reviews/${encodeURIComponent(String(queryArg.reviewId))}/documents/${encodeURIComponent(String(queryArg.documentId))}`,
      }),
    }),
    putKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdType: build.mutation<
      PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiResponse,
      PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reviews/${encodeURIComponent(String(queryArg.reviewId))}/documents/${encodeURIComponent(String(queryArg.documentId))}/type`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    postKycCasesV1ReviewsByReviewIdReassign: build.mutation<
      PostKycCasesV1ReviewsByReviewIdReassignApiResponse,
      PostKycCasesV1ReviewsByReviewIdReassignApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reviews/${encodeURIComponent(String(queryArg.reviewId))}/reassign`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as api };
export type PostAdminAuthV1LoginApiResponse = /** status 200 Default Response */ {
  email: string;
  grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
  id: string;
  mustChange: boolean;
  name: string;
  permissions?: {
    permission: string;
    scopes: string[] | null;
  }[];
  role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
};
export type PostAdminAuthV1LoginApiArg = {
  body: {
    email: string;
    password: string;
  };
};
export type PostAdminAuthV1LogoutApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostAdminAuthV1LogoutApiArg = void;
export type GetAdminAuthV1MeApiResponse = /** status 200 Default Response */ {
  email: string;
  grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
  id: string;
  mustChange: boolean;
  name: string;
  permissions?: {
    permission: string;
    scopes: string[] | null;
  }[];
  role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
};
export type GetAdminAuthV1MeApiArg = void;
export type PostAdminAuthV1PasswordChangeApiResponse = /** status 200 Default Response */ {
  email: string;
  grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
  id: string;
  mustChange: boolean;
  name: string;
  permissions?: {
    permission: string;
    scopes: string[] | null;
  }[];
  role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
};
export type PostAdminAuthV1PasswordChangeApiArg = {
  body: {
    currentPassword: string;
    newPassword: string;
  };
};
export type PostKycCasesV1CrmAgentsApiResponse = /** status 200 Default Response */ {
  agentCode: string;
  business: {
    district: string;
    name: string;
    pinCode: string;
    postOffice: string;
    state: string;
  } | null;
  id: string;
  mobile: string;
  name: string;
  role: string;
  status: string;
};
export type PostKycCasesV1CrmAgentsApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
  };
};
export type GetKycCasesV1DashboardApiResponse = /** status 200 Default Response */ {
  counts: {
    APPROVED: number;
    ASSIGNED: number;
    PENDING: number;
    REJECTED: number;
  };
  officers: {
    counts: {
      APPROVED: number;
      ASSIGNED: number;
      PENDING: number;
      REJECTED: number;
    };
    id: string;
    name: string;
  }[];
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type GetKycCasesV1DashboardApiArg = {
  /** Inclusive calendar date in dateBasis, applied to submission time */
  submittedFrom: string;
  /** Inclusive calendar date in dateBasis, applied to submission time */
  submittedTo: string;
  /** Calendar date basis; defaults to UTC */
  dateBasis?: "UTC" | "IST";
};
export type GetKycCasesV1OfficersApiResponse = /** status 200 Default Response */ {
  id: string;
  name: string;
}[];
export type GetKycCasesV1OfficersApiArg = void;
export type GetKycCasesV1OpenApiResponse = /** status 200 Default Response */ {
  /** True when an exact reference search matched a case assigned to another officer */
  assignedElsewhere?: boolean;
  items: {
    agentId: string;
    agentMobile: string;
    agentName: string;
    agentPanMasked?: string | null;
    decidedAt: string | null;
    documentCount: number;
    officer: {
      id: string;
      name: string;
    } | null;
    reasonCodes: string[];
    reviewId: string;
    status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    submittedAt: string;
    version: number;
  }[];
  nextCursor: string | null;
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type GetKycCasesV1OpenApiArg = {
  cursor?: string;
  limit?: number;
  sort?: "submitted_desc" | "submitted_asc" | "status_asc" | "status_desc";
  /** Filter by assigned KYC officer */
  officerId?: string;
  /** true lists unassigned open cases only */
  unassigned?: "true" | "false";
};
export type PatchKycCasesV1ProfileApiResponse = /** status 200 Default Response */ {
  agentId: string;
  agentMobile: string;
  agentName: string;
  agentPanMasked?: string | null;
  decidedAt: string | null;
  documentCount: number;
  reviewId: string;
  status: "pending";
  submittedAt: string;
  version: number;
};
export type PatchKycCasesV1ProfileApiArg = {
  body: {
    agentMobile: string;
    clientRef: string;
    expectedVersion: number;
    fields: {
      dob?: string;
      email?: string;
      name?: string;
      poaAddress?: string;
      shopAddress?: string;
      shopName?: string;
    };
    reason: string;
    reasonCode: string;
    replacements?: {
      contentBase64: string;
      contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      documentId: string;
      filename: string;
      sizeBytes: number;
    }[];
    reviewId: string;
  };
};
export type PostKycCasesV1ProfileLookupApiResponse = /** status 200 Default Response */ {
  agentMobile: string;
  agentName: string;
  documents: {
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    field?: string | null;
    label: string;
    reasonCode: string | null;
    reasonLabel?: {
      en: string;
      hi: string;
    } | null;
    remark?: string | null;
    sizeBytes: number;
    status: "pending" | "approved" | "rejected";
    type: string;
    uploadedAt: string;
  }[];
  fields: {
    dob: string;
    email: string;
    name: string;
    poaAddress: string;
    shopAddress: string;
    shopName: string;
  };
  reasons: {
    code: string;
    label: string;
    labelEn: string;
    labelHi: string;
    scope: "document" | "case" | "both";
    status: "active" | "retired";
    version: number;
  }[];
  reviewId: string;
  status: "pending" | "approved" | "rejected";
  version: number;
};
export type PostKycCasesV1ProfileLookupApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
  };
};
export type PostKycCasesV1ProfileQuickUploadApiResponse = /** status 200 Default Response */ {
  agentId: string;
  agentMobile: string;
  agentName: string;
  agentPanMasked?: string | null;
  decidedAt: string | null;
  documentCount: number;
  imageType: "employee_photo_with_owner" | "bank_proof" | "pan_card";
  replacedDocumentId: string;
  reviewId: string;
  status: "pending";
  submittedAt: string;
  version: number;
};
export type PostKycCasesV1ProfileQuickUploadApiArg = {
  body: {
    agentMobile: string;
    clientRef: string;
    file: {
      contentBase64: string;
      contentType: "image/jpeg" | "image/png" | "image/webp";
      filename: string;
      sizeBytes: number;
    };
    imageType: "employee_photo_with_owner" | "bank_proof" | "pan_card";
    remarks: string;
  };
};
export type GetKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentIdApiResponse =
  /** status 200 Default Response */ Blob;
export type GetKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentIdApiArg = {
  reviewId: string;
  documentId: string;
};
export type GetKycCasesV1QueueApiResponse = /** status 200 Default Response */ {
  /** True when an exact reference search matched a case assigned to another officer */
  assignedElsewhere?: boolean;
  items: {
    agentId: string;
    agentMobile: string;
    agentName: string;
    agentPanMasked?: string | null;
    decidedAt: string | null;
    documentCount: number;
    officer: {
      id: string;
      name: string;
    } | null;
    reasonCodes: string[];
    reviewId: string;
    status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    submittedAt: string;
    version: number;
  }[];
  nextCursor: string | null;
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type GetKycCasesV1QueueApiArg = {
  cursor?: string;
  limit?: number;
  sort?: "submitted_desc" | "submitted_asc" | "status_asc" | "status_desc";
  /** Case reference, exact or prefix */
  reference?: string;
  /** Exact 10-digit agent mobile number or 10-character PAN */
  agentMobile?: string;
  /** Exact 10-character agent PAN */
  agentPan?: string;
  /** Exact 8-digit agent code (SMID) */
  agentCode?: string;
  /** true lists open cases only; false also lists the officer's decided cases */
  actionable?: "true" | "false";
};
export type GetKycCasesV1QueueCountsApiResponse = /** status 200 Default Response */ {
  counts: {
    APPROVED: number;
    ASSIGNED: number;
    PENDING: number;
    REJECTED: number;
  };
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type GetKycCasesV1QueueCountsApiArg = void;
export type GetKycCasesV1ReasonsApiResponse = /** status 200 Default Response */ {
  items: {
    code: string;
    label: string;
    labelEn: string;
    labelHi: string;
    scope: "document" | "case" | "both";
    status: "active" | "retired";
    version: number;
  }[];
};
export type GetKycCasesV1ReasonsApiArg = {
  includeRetired?: "true" | "false";
};
export type CreateKycReviewReasonApiResponse = /** status 200 Default Response */ {
  code: string;
  label: string;
  labelEn: string;
  labelHi: string;
  scope: "document" | "case" | "both";
  status: "active" | "retired";
  version: number;
};
export type CreateKycReviewReasonApiArg = {
  body: {
    clientRef: string;
    code: string;
    labelEn: string;
    labelHi: string;
    reason: string;
    scope?: "document" | "case" | "both";
  };
};
export type UpdateKycReviewReasonApiResponse = /** status 200 Default Response */ {
  code: string;
  label: string;
  labelEn: string;
  labelHi: string;
  scope: "document" | "case" | "both";
  status: "active" | "retired";
  version: number;
};
export type UpdateKycReviewReasonApiArg = {
  code: string;
  body: {
    clientRef: string;
    expectedVersion: number;
    labelEn: string;
    labelHi: string;
    reason: string;
    scope?: "document" | "case" | "both";
  };
};
export type RestoreKycReviewReasonApiResponse = /** status 200 Default Response */ {
  code: string;
  label: string;
  labelEn: string;
  labelHi: string;
  scope: "document" | "case" | "both";
  status: "active" | "retired";
  version: number;
};
export type RestoreKycReviewReasonApiArg = {
  code: string;
  body: {
    clientRef: string;
    expectedVersion: number;
    reason: string;
  };
};
export type RetireKycReviewReasonApiResponse = /** status 200 Default Response */ {
  code: string;
  label: string;
  labelEn: string;
  labelHi: string;
  scope: "document" | "case" | "both";
  status: "active" | "retired";
  version: number;
};
export type RetireKycReviewReasonApiArg = {
  code: string;
  body: {
    clientRef: string;
    expectedVersion: number;
    reason: string;
  };
};
export type PostKycCasesV1ReportsApiResponse = /** status 200 Default Response */ {
  /** True when an exact reference search matched a case assigned to another officer */
  assignedElsewhere?: boolean;
  items: {
    agentId: string;
    agentMobile: string;
    agentName: string;
    agentPanMasked?: string | null;
    decidedAt: string | null;
    documentCount: number;
    officer: {
      id: string;
      name: string;
    } | null;
    reasonCodes: string[];
    reviewId: string;
    status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    submittedAt: string;
    version: number;
  }[];
  nextCursor: string | null;
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type PostKycCasesV1ReportsApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
    cursor?: string;
    /** Inclusive start instant (ISO 8601 with offset), applied to submission time */
    from: string;
    limit?: number;
    officerId?: string;
    status?: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    /** Exclusive end instant (ISO 8601 with offset), applied to submission time */
    until: string;
  };
};
export type PostKycCasesV1ReportsExportApiResponse = /** status 200 Default Response */ Blob;
export type PostKycCasesV1ReportsExportApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
    /** Inclusive start instant (ISO 8601 with offset), applied to submission time */
    from: string;
    officerId?: string;
    status?: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    /** Exclusive end instant (ISO 8601 with offset), applied to submission time */
    until: string;
  };
};
export type GetKycCasesV1ReviewsByReviewIdApiResponse = /** status 200 Default Response */ {
  addressEntryMode?: "lookup" | "manual";
  agentId: string;
  agentMobile: string;
  agentName: string;
  agentPanMasked?: string | null;
  assignments: {
    actorId: string | null;
    at: string;
    officerId: string;
    previousOfficerId: string | null;
    reason: string;
  }[];
  assistedBy?:
    | {
        earlierHelpers: {
          employeeCode: string;
          employeeName: string;
          employeeStatus: string;
          managerName: string | null;
        }[];
        employeeCode: string;
        employeeName: string;
        employeeStatus: string;
        leadCreatedAt: string;
        leadId: string;
        managerName: string | null;
        status: "resolved";
      }
    | {
        status: "unknown";
      };
  assistedByRef?: string;
  captureContext?: {
    device: {
      appVersion: string | null;
      installId: string | null;
      manufacturer: string | null;
      model: string | null;
      os: string | null;
    };
    geo: {
      accuracyM: number;
      fixAt: string;
      latitude: number;
      longitude: number;
      mock: boolean;
      precision: "precise" | "approximate";
    } | null;
    geocode: {
      country: string | null;
      district: string | null;
      line: string | null;
      locality: string | null;
      pincode: string | null;
      state: string | null;
      subLocality: string | null;
    } | null;
    serverIp: string;
  };
  captured: {
    fields: {
      key: string;
      label: string;
      masked: boolean;
      value: string;
    }[];
    key: string;
    title: string;
  }[];
  changes?: {
    documents: {
      change: "added" | "replaced" | "unchanged";
      documentId: string;
      previousDecision?:
        | {
            outcome: "approved";
          }
        | {
            field?: string;
            outcome: "rejected";
            reasonCode: string;
            reasonLabel?: {
              en: string;
              hi: string;
            };
            remark?: string;
          };
      type: string;
    }[];
    fields: string[];
    previousField?: string;
    removedDocumentTypes: string[];
    sourceReviewId: string;
  };
  correction?: {
    actorRef: string;
    reason: string;
    reasonCode: string;
    sourceReviewId: string;
  };
  decidedAt: string | null;
  decisionHistory: {
    actorRef: string;
    decidedAt: string;
    documents: (
      | {
          documentId: string;
          outcome: "approved";
        }
      | {
          documentId: string;
          field?: string;
          outcome: "rejected";
          reasonCode: string;
          reasonLabel?: {
            en: string;
            hi: string;
          };
          remark?: string;
        }
    )[];
    field?: string | null;
    outcome: "approved" | "rejected";
    reasonCode: string | null;
    reasonLabel?: {
      en: string;
      hi: string;
    } | null;
    remark: string;
    version: number;
  }[];
  documentCount: number;
  documents: {
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    field?: string | null;
    label: string;
    reasonCode: string | null;
    reasonLabel?: {
      en: string;
      hi: string;
    } | null;
    remark?: string | null;
    sizeBytes: number;
    status: "pending" | "approved" | "rejected";
    type: string;
    uploadedAt: string;
  }[];
  officer: {
    id: string;
    name: string;
  } | null;
  reviewId: string;
  status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
  submittedAt: string;
  version: number;
};
export type GetKycCasesV1ReviewsByReviewIdApiArg = {
  reviewId: string;
};
export type PostKycCasesV1ReviewsByReviewIdDecisionApiResponse =
  /** status 200 Default Response */ {
    agentId: string;
    agentMobile: string;
    agentName: string;
    agentPanMasked?: string | null;
    decidedAt: string | null;
    documentCount: number;
    reviewId: string;
    status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    submittedAt: string;
    version: number;
  };
export type PostKycCasesV1ReviewsByReviewIdDecisionApiArg = {
  reviewId: string;
  body: {
    clientRef: string;
    documents: (
      | {
          documentId: string;
          outcome: "approved";
        }
      | {
          documentId: string;
          field?: string;
          outcome: "rejected";
          reasonCode: string;
          remark?: string;
        }
    )[];
    expectedVersion: number;
    field?: string;
    outcome: "approved" | "rejected";
    reasonCode?: string;
    remark: string;
  };
};
export type GetKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdApiResponse =
  /** status 200 Default Response */ Blob;
export type GetKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdApiArg = {
  reviewId: string;
  documentId: string;
};
export type PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiResponse =
  /** status 200 Default Response */ {
    document: {
      contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      documentId: string;
      field?: string | null;
      label: string;
      reasonCode: string | null;
      reasonLabel?: {
        en: string;
        hi: string;
      } | null;
      remark?: string | null;
      sizeBytes: number;
      status: "pending" | "approved" | "rejected";
      type: string;
      uploadedAt: string;
    };
    version: number;
  };
export type PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiArg = {
  reviewId: string;
  documentId: string;
  body: {
    clientRef: string;
    expectedVersion: number;
    type: string;
  };
};
export type PostKycCasesV1ReviewsByReviewIdReassignApiResponse =
  /** status 200 Default Response */ {
    assignment: {
      actorId: string | null;
      at: string;
      officerId: string;
      previousOfficerId: string | null;
      reason: string;
    };
    officer: {
      id: string;
      name: string;
    };
  };
export type PostKycCasesV1ReviewsByReviewIdReassignApiArg = {
  reviewId: string;
  body: {
    officerId: string;
    reason: string;
  };
};
export type AdminFieldErrors = {
  [key: string]: string;
};
export type AdminProblem = {
  code: string;
  detail: string;
  fieldErrors?: AdminFieldErrors;
  invalidFields?: string[];
  reason?: string;
  requestId: string;
  status: number;
  title: string;
  type: string;
  unknownIds?: string[];
};
