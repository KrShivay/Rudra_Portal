import { configureStore } from "@reduxjs/toolkit";
import { api } from "./api/generated-api";
import type {
  GetV1KycDashboardApiResponse,
  GetV1KycQueueApiResponse,
  GetV1KycQueueApiArg,
  GetV1KycReasonsApiResponse,
  GetV1KycReviewsByReviewIdApiResponse,
  GetV1MeApiResponse,
  PatchV1KycProfileApiArg,
  PostV1KycProfileLookupApiResponse,
  PostV1KycProfileQuickUploadApiArg,
  PostV1KycReportsApiArg,
  PostV1KycReportsExportApiArg,
  PostV1KycReviewsByReviewIdDecisionApiArg,
} from "./api/generated-api";
import { messages as m } from "./messages";

export type Profile = PostV1KycProfileLookupApiResponse;
export type Correction = PatchV1KycProfileApiArg["body"];
export type QuickUploadInput = PostV1KycProfileQuickUploadApiArg["body"];
export type Staff = GetV1MeApiResponse;
export type KycGrant = NonNullable<Staff["grants"]>[number];
type Dashboard = GetV1KycDashboardApiResponse;
export type OfficerActivity = Dashboard["officers"][number];
export type CaseSummary = GetV1KycQueueApiResponse["items"][number];
export type CaseStatus = CaseSummary["status"];
export type CaseDetail = GetV1KycReviewsByReviewIdApiResponse;
export type CaseDocument = CaseDetail["documents"][number];
export type Reason = GetV1KycReasonsApiResponse["items"][number];
export type DecisionInput = PostV1KycReviewsByReviewIdDecisionApiArg["body"];
export type DocumentDecision = DecisionInput["documents"][number];
export type Outcome = DecisionInput["outcome"];
export type ReportFilters = PostV1KycReportsExportApiArg["body"];
export type ReportRequest = PostV1KycReportsApiArg["body"];

export const kycPath = "/v1/kyc";
export const isOpen = (status: CaseStatus) => status === "PENDING" || status === "ASSIGNED";
const dayMs = 86_400_000;

const panPattern = /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/;
const agentCodePattern = /^[0-9]{8}$/;
const mobileOrPanPattern = /^(?:[6-9][0-9]{9}|[A-Za-z]{5}[0-9]{4}[A-Za-z])$/;
const agentIdentifierPattern = /^(?:[6-9][0-9]{9}|[0-9]{8}|[A-Za-z]{5}[0-9]{4}[A-Za-z])$/;
export const mobileOrPanInputPattern = "(?:[6-9][0-9]{9}|[A-Za-z]{5}[0-9]{4}[A-Za-z])";
export const agentIdentifierInputPattern = "(?:[6-9][0-9]{9}|[0-9]{8}|[A-Za-z]{5}[0-9]{4}[A-Za-z])";
export const mobileOrPanHint =
  "Enter a 10-digit mobile number or 10-character PAN (e.g. ABCDE1234F).";
export const agentIdentifierHint =
  "Enter a 10-digit mobile number, 8-digit agent code, or 10-character PAN.";
export const mobileOrPanError =
  "Enter a 10-digit mobile starting with 6, 7, 8 or 9, or a 10-character PAN (e.g. ABCDE1234F).";
export const agentIdentifierError =
  "Enter a 10-digit mobile starting with 6–9, an 8-digit agent code, or a 10-character PAN.";

export function isMobileOrPan(value: string): boolean {
  return mobileOrPanPattern.test(value.trim());
}

export function isAgentIdentifier(value: string): boolean {
  return agentIdentifierPattern.test(value.trim());
}

export function normalizeMobileOrPan(value: string): string {
  const trimmed = value.trim();
  return panPattern.test(trimmed) ? trimmed.toUpperCase() : trimmed;
}

export function normalizeAgentIdentifier(value: string): string {
  return normalizeMobileOrPan(value);
}

export function agentIdentifierParams(raw?: string): {
  agentMobile?: string;
  agentPan?: string;
  agentCode?: string;
} {
  const normalized = raw ? normalizeAgentIdentifier(raw) : "";
  if (!normalized) return {};
  if (panPattern.test(normalized)) return { agentPan: normalized };
  if (agentCodePattern.test(normalized)) return { agentCode: normalized };
  return { agentMobile: normalized };
}

// Staff reports use IST calendar days; the API takes exact instants.
export const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
export const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);
export const istBounds = (from: string, to: string) => ({
  from: `${from}T00:00:00+05:30`,
  until: `${addDays(to, 1)}T00:00:00+05:30`,
});
export const recentIstBounds = (days: number) =>
  istBounds(addDays(istToday(), 1 - days), istToday());

export type QueueSort = NonNullable<GetV1KycQueueApiArg["sort"]>;
export type QueueFilter = {
  cursor?: string;
  reference?: string;
  agentMobile?: string;
  actionable: boolean;
  sort?: QueueSort;
};
export type OpenCasesFilter = {
  cursor?: string;
  officerId?: string;
  unassigned?: boolean;
  sort?: QueueSort;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(
      status === 403
        ? m.forbidden
        : status === 404
          ? m.missing
          : status === 409
            ? m.conflict
            : code === "KYC_SYNC_PENDING"
              ? m.syncPending
              : code === "KYC_EXPORT_LIMIT"
                ? "Narrow the filters to export at most 10,000 reviews."
                : m.unavailable,
    );
  }
}

export function createApi(origin: string, onExpired: () => void, onPasswordRequired: () => void) {
  const { dispatch } = configureStore({
    reducer: { [api.reducerPath]: api.reducer },
    middleware: (defaults) =>
      defaults({ thunk: { extraArgument: origin }, serializableCheck: false }).concat(
        api.middleware,
      ),
    devTools: false,
  });
  const e = api.endpoints;
  const fresh = { subscribe: false, forceRefetch: true } as const;
  const untracked = { track: false } as const;

  async function read<T>(
    request: { abort(): void; unwrap(): Promise<T> },
    signal?: AbortSignal,
    auth = true,
  ) {
    const abort = () => request.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
    try {
      return await request.unwrap();
    } catch (error) {
      if (signal?.aborted) throw error;
      if (!error || typeof error !== "object" || !("status" in error)) throw error;
      const status =
        typeof error.status === "number"
          ? error.status
          : "originalStatus" in error && typeof error.originalStatus === "number"
            ? error.originalStatus
            : 0;
      const data = "data" in error ? error.data : undefined;
      const code =
        data && typeof data === "object" && "code" in data && typeof data.code === "string"
          ? data.code
          : undefined;
      const rawFields =
        data &&
        typeof data === "object" &&
        "fieldErrors" in data &&
        data.fieldErrors &&
        typeof data.fieldErrors === "object"
          ? data.fieldErrors
          : undefined;
      const fieldErrors = rawFields
        ? Object.fromEntries(
            Object.entries(rawFields).filter(
              (entry): entry is [string, string] => typeof entry[1] === "string",
            ),
          )
        : undefined;
      if (status === 401 && auth) onExpired();
      if (status === 403 && code === "PASSWORD_CHANGE_REQUIRED") onPasswordRequired();
      throw new ApiError(status, code, fieldErrors);
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  }

  function document(reviewId: string, file: CaseDocument, signal: AbortSignal, profile = false) {
    const endpoint = profile
      ? e.getV1KycProfileReviewsByReviewIdDocumentsAndDocumentId
      : e.getV1KycReviewsByReviewIdDocumentsAndDocumentId;
    return read(
      dispatch(endpoint.initiate({ reviewId, documentId: file.documentId }, fresh)),
      signal,
    ).then((blob) => {
      if (blob.type !== file.contentType || blob.size !== file.sizeBytes)
        throw new Error(m.badDocument);
      return blob;
    });
  }

  return {
    me: (signal: AbortSignal) =>
      read(dispatch(e.getV1Me.initiate(undefined, fresh)), signal, false),
    login: (email: string, password: string) =>
      read(
        dispatch(e.postV1Login.initiate({ body: { email, password } }, untracked)),
        undefined,
        false,
      ),
    changePassword: (currentPassword: string, newPassword: string) =>
      read(
        dispatch(
          e.postV1PasswordChange.initiate({ body: { currentPassword, newPassword } }, untracked),
        ),
      ),
    logout: () => read(dispatch(e.postV1Logout.initiate(undefined, untracked))),
    queue: (
      { cursor, reference, agentMobile, actionable, sort }: QueueFilter,
      signal: AbortSignal,
    ) =>
      read(
        dispatch(
          e.getV1KycQueue.initiate(
            {
              cursor,
              reference,
              ...agentIdentifierParams(agentMobile),
              sort,
              actionable: actionable ? "true" : "false",
            },
            fresh,
          ),
        ),
        signal,
      ),
    openCases: ({ cursor, officerId, unassigned, sort }: OpenCasesFilter, signal: AbortSignal) =>
      read(
        dispatch(
          e.getV1KycOpen.initiate(
            { cursor, officerId, sort, unassigned: unassigned ? "true" : "false" },
            fresh,
          ),
        ),
        signal,
      ),
    queueCounts: (signal: AbortSignal) =>
      read(dispatch(e.getV1KycQueueCounts.initiate(undefined, fresh)), signal),
    detail: (reviewId: string, signal: AbortSignal) =>
      read(dispatch(e.getV1KycReviewsByReviewId.initiate({ reviewId }, fresh)), signal),
    reasons: (signal: AbortSignal) =>
      read(dispatch(e.getV1KycReasons.initiate(undefined, fresh)), signal),
    decide: (reviewId: string, body: DecisionInput) =>
      read(dispatch(e.postV1KycReviewsByReviewIdDecision.initiate({ reviewId, body }, untracked))),
    reassign: (reviewId: string, body: { officerId: string; reason: string }) =>
      read(dispatch(e.postV1KycReviewsByReviewIdReassign.initiate({ reviewId, body }, untracked))),
    classify: (
      args: Parameters<typeof e.putV1KycReviewsByReviewIdDocumentsAndDocumentIdType.initiate>[0],
    ) =>
      read(
        dispatch(e.putV1KycReviewsByReviewIdDocumentsAndDocumentIdType.initiate(args, untracked)),
      ),
    dashboard: (signal: AbortSignal, range?: { submittedFrom?: string; submittedTo?: string }) =>
      read(
        dispatch(
          e.getV1KycDashboard.initiate(
            {
              submittedFrom: range?.submittedFrom ?? addDays(istToday(), -6),
              submittedTo: range?.submittedTo ?? istToday(),
              dateBasis: "IST",
            },
            fresh,
          ),
        ),
        signal,
      ),
    officers: (signal: AbortSignal) =>
      read(dispatch(e.getV1KycOfficers.initiate(undefined, fresh)), signal),
    report: ({ agentMobile, agentPan, agentCode, ...rest }: ReportRequest, signal?: AbortSignal) =>
      read(
        dispatch(
          e.postV1KycReports.initiate(
            { body: { ...rest, ...agentIdentifierParams(agentPan ?? agentCode ?? agentMobile) } },
            untracked,
          ),
        ),
        signal,
      ),
    async csv({ agentMobile, agentPan, agentCode, ...rest }: ReportFilters) {
      const blob = await read(
        dispatch(
          e.postV1KycReportsExport.initiate(
            { body: { ...rest, ...agentIdentifierParams(agentPan ?? agentCode ?? agentMobile) } },
            untracked,
          ),
        ),
      );
      if (blob.type.split(";")[0] !== "text/csv") throw new Error(m.unavailable);
      return blob;
    },
    document,
    agent: (identifier: string) =>
      read(
        dispatch(
          e.postV1KycCrmAgents.initiate({ body: agentIdentifierParams(identifier) }, untracked),
        ),
      ),
    profile: (identifier: string) =>
      read(
        dispatch(
          e.postV1KycProfileLookup.initiate({ body: agentIdentifierParams(identifier) }, untracked),
        ),
      ),
    correctProfile: (body: Correction) =>
      read(dispatch(e.patchV1KycProfile.initiate({ body }, untracked))),
    quickUpload: (body: QuickUploadInput) =>
      read(dispatch(e.postV1KycProfileQuickUpload.initiate({ body }, untracked))),
  };
}

export type KycApi = ReturnType<typeof createApi>;
