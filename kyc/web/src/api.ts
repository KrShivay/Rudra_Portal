import { configureStore } from "@reduxjs/toolkit";
import { api } from "./api/generated-api";
import type {
  GetKycCasesV1DashboardApiResponse,
  GetKycCasesV1QueueApiResponse,
  GetKycCasesV1QueueApiArg,
  GetKycCasesV1ReasonsApiResponse,
  GetKycCasesV1ReviewsByReviewIdApiResponse,
  GetAdminAuthV1MeApiResponse,
  PatchKycCasesV1ProfileApiArg,
  PostKycCasesV1ProfileLookupApiResponse,
  PostKycCasesV1ProfileQuickUploadApiArg,
  PostKycCasesV1ReportsApiArg,
  PostKycCasesV1ReportsExportApiArg,
  PostKycCasesV1ReviewsByReviewIdDecisionApiArg,
} from "./api/generated-api";
import { messages as m } from "./messages";
import { quietUrls } from "./outcome";

export type Profile = PostKycCasesV1ProfileLookupApiResponse;
export type Correction = PatchKycCasesV1ProfileApiArg["body"];
export type QuickUploadInput = PostKycCasesV1ProfileQuickUploadApiArg["body"];
export type Staff = GetAdminAuthV1MeApiResponse;
export type KycGrant = NonNullable<Staff["grants"]>[number];
type Dashboard = GetKycCasesV1DashboardApiResponse;
export type OfficerActivity = Dashboard["officers"][number];
export type CaseSummary = GetKycCasesV1QueueApiResponse["items"][number];
export type CaseStatus = CaseSummary["status"];
export type CaseDetail = GetKycCasesV1ReviewsByReviewIdApiResponse;
export type CaseDocument = CaseDetail["documents"][number];
export type Reason = GetKycCasesV1ReasonsApiResponse["items"][number];
export type DecisionInput = PostKycCasesV1ReviewsByReviewIdDecisionApiArg["body"];
export type DocumentDecision = DecisionInput["documents"][number];
export type Outcome = DecisionInput["outcome"];
export type ReportFilters = PostKycCasesV1ReportsExportApiArg["body"];
export type ReportRequest = PostKycCasesV1ReportsApiArg["body"];

export const kycPath = "/kyc/cases/v1";
export const isOpen = (status: CaseStatus) => status === "PENDING" || status === "ASSIGNED";
const dayMs = 86_400_000;

const panPattern = /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/;
const agentCodePattern = /^[0-9]{8}$/;
const agentIdentifierPattern = /^(?:[6-9][0-9]{9}|[0-9]{8}|[A-Za-z]{5}[0-9]{4}[A-Za-z])$/;
export const agentIdentifierInputPattern = "(?:[6-9][0-9]{9}|[0-9]{8}|[A-Za-z]{5}[0-9]{4}[A-Za-z])";
export const agentIdentifierHint =
  "Enter a 10-digit mobile number, 8-digit agent code, or 10-character PAN.";
export const agentIdentifierError =
  "Enter a 10-digit mobile starting with 6–9, an 8-digit agent code, or a 10-character PAN.";

export function isAgentIdentifier(value: string): boolean {
  return agentIdentifierPattern.test(value.trim());
}

function normalizeMobileOrPan(value: string): string {
  const trimmed = value.trim();
  return panPattern.test(trimmed) ? trimmed.toUpperCase() : trimmed;
}

export function normalizeAgentIdentifier(value: string): string {
  return normalizeMobileOrPan(value);
}

function agentIdentifierParams(raw?: string): {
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

export type QueueSort = NonNullable<GetKycCasesV1QueueApiArg["sort"]>;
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
      ? e.getKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentId
      : e.getKycCasesV1ReviewsByReviewIdDocumentsAndDocumentId;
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
      read(dispatch(e.getAdminAuthV1Me.initiate(undefined, fresh)), signal, false),
    login: (email: string, password: string) =>
      read(
        dispatch(e.postAdminAuthV1Login.initiate({ body: { email, password } }, untracked)),
        undefined,
        false,
      ),
    changePassword: (currentPassword: string, newPassword: string) =>
      read(
        dispatch(
          e.postAdminAuthV1PasswordChange.initiate(
            { body: { currentPassword, newPassword } },
            untracked,
          ),
        ),
      ),
    logout: () => read(dispatch(e.postAdminAuthV1Logout.initiate(undefined, untracked))),
    queue: (
      { cursor, reference, agentMobile, actionable, sort }: QueueFilter,
      signal: AbortSignal,
    ) =>
      read(
        dispatch(
          e.getKycCasesV1Queue.initiate(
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
          e.getKycCasesV1Open.initiate(
            { cursor, officerId, sort, unassigned: unassigned ? "true" : "false" },
            fresh,
          ),
        ),
        signal,
      ),
    queueCounts: (signal: AbortSignal) =>
      read(dispatch(e.getKycCasesV1QueueCounts.initiate(undefined, fresh)), signal),
    detail: (reviewId: string, signal: AbortSignal) =>
      read(dispatch(e.getKycCasesV1ReviewsByReviewId.initiate({ reviewId }, fresh)), signal),
    /** The review a resubmission came from; it may belong to another officer. */
    async sourceDetail(reviewId: string, signal: AbortSignal) {
      const url = `${kycPath}/reviews/${encodeURIComponent(reviewId)}`;
      quietUrls.add(url);
      try {
        return await read(
          dispatch(e.getKycCasesV1ReviewsByReviewId.initiate({ reviewId }, fresh)),
          signal,
        );
      } finally {
        quietUrls.delete(url);
      }
    },
    reasons: (signal: AbortSignal) =>
      read(dispatch(e.getKycCasesV1Reasons.initiate({}, fresh)), signal),
    decide: (reviewId: string, body: DecisionInput) =>
      read(
        dispatch(e.postKycCasesV1ReviewsByReviewIdDecision.initiate({ reviewId, body }, untracked)),
      ),
    reassign: (reviewId: string, body: { officerId: string; reason: string }) =>
      read(
        dispatch(e.postKycCasesV1ReviewsByReviewIdReassign.initiate({ reviewId, body }, untracked)),
      ),
    classify: (
      args: Parameters<
        typeof e.putKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdType.initiate
      >[0],
    ) =>
      read(
        dispatch(
          e.putKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdType.initiate(args, untracked),
        ),
      ),
    dashboard: (signal: AbortSignal, range?: { submittedFrom?: string; submittedTo?: string }) =>
      read(
        dispatch(
          e.getKycCasesV1Dashboard.initiate(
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
      read(dispatch(e.getKycCasesV1Officers.initiate(undefined, fresh)), signal),
    report: ({ agentMobile, agentPan, agentCode, ...rest }: ReportRequest, signal?: AbortSignal) =>
      read(
        dispatch(
          e.postKycCasesV1Reports.initiate(
            { body: { ...rest, ...agentIdentifierParams(agentPan ?? agentCode ?? agentMobile) } },
            untracked,
          ),
        ),
        signal,
      ),
    async csv({ agentMobile, agentPan, agentCode, ...rest }: ReportFilters) {
      const blob = await read(
        dispatch(
          e.postKycCasesV1ReportsExport.initiate(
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
          e.postKycCasesV1CrmAgents.initiate(
            { body: agentIdentifierParams(identifier) },
            untracked,
          ),
        ),
      ),
    profile: (identifier: string) =>
      read(
        dispatch(
          e.postKycCasesV1ProfileLookup.initiate(
            { body: agentIdentifierParams(identifier) },
            untracked,
          ),
        ),
      ),
    correctProfile: (body: Correction) =>
      read(dispatch(e.patchKycCasesV1Profile.initiate({ body }, untracked))),
    quickUpload: (body: QuickUploadInput) =>
      read(dispatch(e.postKycCasesV1ProfileQuickUpload.initiate({ body }, untracked))),
  };
}

export type KycApi = ReturnType<typeof createApi>;
