// Generated from contracts/admin-api/openapi.json. Do not edit.
import { emptyApi as api } from "./base-api";
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    postV1KycCrmAgents: build.mutation<PostV1KycCrmAgentsApiResponse, PostV1KycCrmAgentsApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/crm/agents`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1KycDashboard: build.query<GetV1KycDashboardApiResponse, GetV1KycDashboardApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/dashboard`,
        params: {
          submittedFrom: queryArg.submittedFrom,
          submittedTo: queryArg.submittedTo,
          dateBasis: queryArg.dateBasis,
        },
      }),
    }),
    getV1KycOfficers: build.query<GetV1KycOfficersApiResponse, GetV1KycOfficersApiArg>({
      query: () => ({ url: `/v1/kyc/officers` }),
    }),
    getV1KycOpen: build.query<GetV1KycOpenApiResponse, GetV1KycOpenApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/open`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          sort: queryArg.sort,
          officerId: queryArg.officerId,
          unassigned: queryArg.unassigned,
        },
      }),
    }),
    patchV1KycProfile: build.mutation<PatchV1KycProfileApiResponse, PatchV1KycProfileApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/profile`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    postV1KycProfileLookup: build.mutation<
      PostV1KycProfileLookupApiResponse,
      PostV1KycProfileLookupApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/profile/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1KycProfileQuickUpload: build.mutation<
      PostV1KycProfileQuickUploadApiResponse,
      PostV1KycProfileQuickUploadApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/profile/quick-upload`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1KycProfileReviewsByReviewIdDocumentsAndDocumentId: build.query<
      GetV1KycProfileReviewsByReviewIdDocumentsAndDocumentIdApiResponse,
      GetV1KycProfileReviewsByReviewIdDocumentsAndDocumentIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/profile/reviews/${encodeURIComponent(String(queryArg.reviewId))}/documents/${encodeURIComponent(String(queryArg.documentId))}`,
      }),
    }),
    getV1KycQueue: build.query<GetV1KycQueueApiResponse, GetV1KycQueueApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/queue`,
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
    getV1KycQueueCounts: build.query<GetV1KycQueueCountsApiResponse, GetV1KycQueueCountsApiArg>({
      query: () => ({ url: `/v1/kyc/queue/counts` }),
    }),
    getV1KycReasons: build.query<GetV1KycReasonsApiResponse, GetV1KycReasonsApiArg>({
      query: () => ({ url: `/v1/kyc/reasons` }),
    }),
    postV1KycReports: build.mutation<PostV1KycReportsApiResponse, PostV1KycReportsApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/reports`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1KycReportsExport: build.mutation<
      PostV1KycReportsExportApiResponse,
      PostV1KycReportsExportApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/reports/export`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1KycReviewsByReviewId: build.query<
      GetV1KycReviewsByReviewIdApiResponse,
      GetV1KycReviewsByReviewIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/reviews/${encodeURIComponent(String(queryArg.reviewId))}`,
      }),
    }),
    postV1KycReviewsByReviewIdDecision: build.mutation<
      PostV1KycReviewsByReviewIdDecisionApiResponse,
      PostV1KycReviewsByReviewIdDecisionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/reviews/${encodeURIComponent(String(queryArg.reviewId))}/decision`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1KycReviewsByReviewIdDocumentsAndDocumentId: build.query<
      GetV1KycReviewsByReviewIdDocumentsAndDocumentIdApiResponse,
      GetV1KycReviewsByReviewIdDocumentsAndDocumentIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/reviews/${encodeURIComponent(String(queryArg.reviewId))}/documents/${encodeURIComponent(String(queryArg.documentId))}`,
      }),
    }),
    putV1KycReviewsByReviewIdDocumentsAndDocumentIdType: build.mutation<
      PutV1KycReviewsByReviewIdDocumentsAndDocumentIdTypeApiResponse,
      PutV1KycReviewsByReviewIdDocumentsAndDocumentIdTypeApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/reviews/${encodeURIComponent(String(queryArg.reviewId))}/documents/${encodeURIComponent(String(queryArg.documentId))}/type`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    postV1KycReviewsByReviewIdReassign: build.mutation<
      PostV1KycReviewsByReviewIdReassignApiResponse,
      PostV1KycReviewsByReviewIdReassignApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/reviews/${encodeURIComponent(String(queryArg.reviewId))}/reassign`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1Login: build.mutation<PostV1LoginApiResponse, PostV1LoginApiArg>({
      query: (queryArg) => ({
        url: `/v1/login`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1Logout: build.mutation<PostV1LogoutApiResponse, PostV1LogoutApiArg>({
      query: () => ({ url: `/v1/logout`, method: "POST" }),
    }),
    getV1Me: build.query<GetV1MeApiResponse, GetV1MeApiArg>({
      query: () => ({ url: `/v1/me` }),
    }),
    postV1PasswordChange: build.mutation<
      PostV1PasswordChangeApiResponse,
      PostV1PasswordChangeApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/password/change`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as api };
export type PostV1KycCrmAgentsApiResponse = /** status 200 Default Response */ {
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
export type PostV1KycCrmAgentsApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
  };
};
export type GetV1KycDashboardApiResponse = /** status 200 Default Response */ {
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
export type GetV1KycDashboardApiArg = {
  /** Inclusive calendar date in dateBasis, applied to submission time */
  submittedFrom: string;
  /** Inclusive calendar date in dateBasis, applied to submission time */
  submittedTo: string;
  /** Calendar date basis; defaults to UTC */
  dateBasis?: "UTC" | "IST";
};
export type GetV1KycOfficersApiResponse = /** status 200 Default Response */ {
  id: string;
  name: string;
}[];
export type GetV1KycOfficersApiArg = void;
export type GetV1KycOpenApiResponse = /** status 200 Default Response */ {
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
export type GetV1KycOpenApiArg = {
  cursor?: string;
  limit?: number;
  sort?: "submitted_desc" | "submitted_asc" | "status_asc" | "status_desc";
  /** Filter by assigned KYC officer */
  officerId?: string;
  /** true lists unassigned open cases only */
  unassigned?: "true" | "false";
};
export type PatchV1KycProfileApiResponse = /** status 200 Default Response */ {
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
export type PatchV1KycProfileApiArg = {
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
export type PostV1KycProfileLookupApiResponse = /** status 200 Default Response */ {
  agentMobile: string;
  agentName: string;
  documents: {
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    field?: string | null;
    label: string;
    reasonCode:
      | (
          | "DOCUMENT_UNREADABLE"
          | "KYC_DOCUMENT_MISMATCH"
          | "DOCUMENT_EXPIRED"
          | "INFORMATION_MISMATCH"
          | "OTHER"
        )
      | null;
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
    code:
      | "DOCUMENT_UNREADABLE"
      | "KYC_DOCUMENT_MISMATCH"
      | "DOCUMENT_EXPIRED"
      | "INFORMATION_MISMATCH"
      | "OTHER";
    label: string;
  }[];
  reviewId: string;
  status: "pending" | "approved" | "rejected";
  version: number;
};
export type PostV1KycProfileLookupApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
  };
};
export type PostV1KycProfileQuickUploadApiResponse = /** status 200 Default Response */ {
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
export type PostV1KycProfileQuickUploadApiArg = {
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
export type GetV1KycProfileReviewsByReviewIdDocumentsAndDocumentIdApiResponse =
  /** status 200 Default Response */ Blob;
export type GetV1KycProfileReviewsByReviewIdDocumentsAndDocumentIdApiArg = {
  reviewId: string;
  documentId: string;
};
export type GetV1KycQueueApiResponse = /** status 200 Default Response */ {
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
export type GetV1KycQueueApiArg = {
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
export type GetV1KycQueueCountsApiResponse = /** status 200 Default Response */ {
  counts: {
    APPROVED: number;
    ASSIGNED: number;
    PENDING: number;
    REJECTED: number;
  };
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type GetV1KycQueueCountsApiArg = void;
export type GetV1KycReasonsApiResponse = /** status 200 Default Response */ {
  items: {
    code:
      | "DOCUMENT_UNREADABLE"
      | "KYC_DOCUMENT_MISMATCH"
      | "DOCUMENT_EXPIRED"
      | "INFORMATION_MISMATCH"
      | "OTHER";
    label: string;
  }[];
};
export type GetV1KycReasonsApiArg = void;
export type PostV1KycReportsApiResponse = /** status 200 Default Response */ {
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
export type PostV1KycReportsApiArg = {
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
export type PostV1KycReportsExportApiResponse = /** status 200 Default Response */ Blob;
export type PostV1KycReportsExportApiArg = {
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
export type GetV1KycReviewsByReviewIdApiResponse = /** status 200 Default Response */ {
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
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
        }
    )[];
    field?: string | null;
    outcome: "approved" | "rejected";
    reasonCode:
      | (
          | "DOCUMENT_UNREADABLE"
          | "KYC_DOCUMENT_MISMATCH"
          | "DOCUMENT_EXPIRED"
          | "INFORMATION_MISMATCH"
          | "OTHER"
        )
      | null;
    remark: string;
    version: number;
  }[];
  documentCount: number;
  documents: {
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    field?: string | null;
    label: string;
    reasonCode:
      | (
          | "DOCUMENT_UNREADABLE"
          | "KYC_DOCUMENT_MISMATCH"
          | "DOCUMENT_EXPIRED"
          | "INFORMATION_MISMATCH"
          | "OTHER"
        )
      | null;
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
export type GetV1KycReviewsByReviewIdApiArg = {
  reviewId: string;
};
export type PostV1KycReviewsByReviewIdDecisionApiResponse = /** status 200 Default Response */ {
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
export type PostV1KycReviewsByReviewIdDecisionApiArg = {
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
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
        }
    )[];
    expectedVersion: number;
    field?: string;
    outcome: "approved" | "rejected";
    reasonCode?:
      | "DOCUMENT_UNREADABLE"
      | "KYC_DOCUMENT_MISMATCH"
      | "DOCUMENT_EXPIRED"
      | "INFORMATION_MISMATCH"
      | "OTHER";
    remark: string;
  };
};
export type GetV1KycReviewsByReviewIdDocumentsAndDocumentIdApiResponse =
  /** status 200 Default Response */ Blob;
export type GetV1KycReviewsByReviewIdDocumentsAndDocumentIdApiArg = {
  reviewId: string;
  documentId: string;
};
export type PutV1KycReviewsByReviewIdDocumentsAndDocumentIdTypeApiResponse =
  /** status 200 Default Response */ {
    document: {
      contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      documentId: string;
      field?: string | null;
      label: string;
      reasonCode:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
      sizeBytes: number;
      status: "pending" | "approved" | "rejected";
      type: string;
      uploadedAt: string;
    };
    version: number;
  };
export type PutV1KycReviewsByReviewIdDocumentsAndDocumentIdTypeApiArg = {
  reviewId: string;
  documentId: string;
  body: {
    clientRef: string;
    expectedVersion: number;
    type: string;
  };
};
export type PostV1KycReviewsByReviewIdReassignApiResponse = /** status 200 Default Response */ {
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
export type PostV1KycReviewsByReviewIdReassignApiArg = {
  reviewId: string;
  body: {
    officerId: string;
    reason: string;
  };
};
export type PostV1LoginApiResponse = /** status 200 Default Response */ {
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
export type PostV1LoginApiArg = {
  body: {
    email: string;
    password: string;
  };
};
export type PostV1LogoutApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostV1LogoutApiArg = void;
export type GetV1MeApiResponse = /** status 200 Default Response */ {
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
export type GetV1MeApiArg = void;
export type PostV1PasswordChangeApiResponse = /** status 200 Default Response */ {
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
export type PostV1PasswordChangeApiArg = {
  body: {
    currentPassword: string;
    newPassword: string;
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
};
