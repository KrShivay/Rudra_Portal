import { configureStore } from "@reduxjs/toolkit";
import { formatGeoHeader, getGeoFix } from "../../../packages/api-client/src/base-api";
import {
  api,
  type Problem,
  type SalesAttendanceDayApiArg,
  type SalesAuthLoginApiArg,
  type SalesReportsDownloadApiArg,
  type SalesReportsExportCreateApiArg,
  type SalesReportsRunApiArg,
  type SalesReportsLookupApiArg,
  type SalesDsrActivitiesApiArg,
  type SalesDsrDetailApiArg,
  type SalesDsrListApiArg,
  type SalesOverdueListApiArg,
  type SalesOverdueSearchApiArg,
  type SalesJoinersListApiArg,
  type SalesJoinersSearchApiArg,
  type SalesVisitsListApiArg,
  type SalesLeadsListApiArg,
  type SalesLeadsRemapBulkApiArg,
  type SalesLeadsRemapOneApiArg,
  type SalesLeadsReopenApiArg,
  type SalesLeadsSearchApiArg,
  type SalesTeamListApiArg,
  type SalesTrailDayApiArg,
} from "./api/generated-api";

export function createClient(
  origin: string,
  onEnd: (notice?: "replaced" | "expired") => void,
  onLocation: () => void,
) {
  const { dispatch } = configureStore({
    reducer: { [api.reducerPath]: api.reducer },
    middleware: (d) => d({ thunk: { extraArgument: origin } }).concat(api.middleware),
    devTools: false,
  });
  const e = api.endpoints;
  const fresh = { subscribe: false, forceRefetch: true };
  const post = { track: false };
  let generation = 0;

  function handleHttpError(
    http: number | undefined,
    data: Partial<Problem> | undefined,
    current: number,
  ): never {
    if (http === 428) onLocation();
    if (http === 401 && current === generation) {
      generation++;
      dispatch(api.util.resetApiState());
      onEnd(
        data?.code === "SESSION_REPLACED"
          ? "replaced"
          : data?.code === "SESSION_EXPIRED" && data.reason !== "SALES_COOKIE_MISSING"
            ? "expired"
            : undefined,
      );
    }
    throw new SalesError(http, data?.code, data?.requestId, data?.fieldErrors, data?.detail);
  }

  async function read<T>(request: { unwrap: () => Promise<T> }) {
    const current = generation;
    try {
      return await request.unwrap();
    } catch (error) {
      const { status, originalStatus, data } = error as {
        status?: number;
        originalStatus?: number;
        data?: Partial<Problem>;
      };
      const http = originalStatus ?? status;
      return handleHttpError(http, data, current);
    }
  }

  async function fetchBlob(
    path: string,
    init?: { method?: string; body?: unknown; accept?: string },
  ): Promise<Blob> {
    const current = generation;
    const fix = getGeoFix();
    if (!fix || Date.now() - fix.fixAt >= 240000) {
      return handleHttpError(428, undefined, current);
    }
    const headers: Record<string, string> = {
      "X-Requested-With": "sales",
      "X-Geo": formatGeoHeader(fix),
      "X-Request-ID": crypto.randomUUID(),
      "Accept-Language": document.documentElement.lang || "en",
    };
    if (init?.accept) headers.Accept = init.accept;
    if (init?.body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(origin + path, {
      method: init?.method ?? "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers,
      ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
    if (!response.ok) {
      let data: Partial<Problem> | undefined;
      try {
        data = (await response.json()) as Partial<Problem>;
      } catch {
        data = undefined;
      }
      return handleHttpError(response.status, data, current);
    }
    return response.blob();
  }

  return {
    me: () => read(dispatch(e.salesMe.initiate(undefined, fresh))),
    captcha: () => read(dispatch(e.salesAuthCaptcha.initiate(undefined, fresh))),
    login: (body: SalesAuthLoginApiArg["body"]) =>
      read(dispatch(e.salesAuthLogin.initiate({ body }, post))),
    resend: (challengeId: string) =>
      read(dispatch(e.salesAuthOtpResend.initiate({ challengeId }, post))),
    verify: async (challengeId: string, code: string) => {
      await read(dispatch(e.salesAuthOtpVerify.initiate({ challengeId, body: { code } }, post)));
      generation++;
    },
    logout: async () => {
      await read(dispatch(e.salesAuthLogout.initiate(undefined, post)));
      dispatch(api.util.resetApiState());
      onEnd();
    },
    teamList: (args: SalesTeamListApiArg) => read(dispatch(e.salesTeamList.initiate(args, fresh))),
    attendanceDay: (args: SalesAttendanceDayApiArg) =>
      read(dispatch(e.salesAttendanceDay.initiate(args, fresh))),
    trailDay: (args: SalesTrailDayApiArg) => read(dispatch(e.salesTrailDay.initiate(args, fresh))),
    leadsList: (args: SalesLeadsListApiArg) =>
      read(dispatch(e.salesLeadsList.initiate(args, fresh))),
    leadsSearch: (body: SalesLeadsSearchApiArg["body"]) =>
      read(dispatch(e.salesLeadsSearch.initiate({ body }, post))),
    leadDetail: (id: string) => read(dispatch(e.salesLeadsDetail.initiate({ id }, fresh))),
    leadPhoto: (id: string) => fetchBlob(`/sales/leads/v1/${encodeURIComponent(id)}/photo`),
    visitPhoto: (id: string) => fetchBlob(`/sales/visits/v1/${encodeURIComponent(id)}/photo`),
    reportsList: () => read(dispatch(e.salesReportsList.initiate(undefined, fresh))),
    reportDetail: (id: string) => read(dispatch(e.salesReportsDetail.initiate({ id }, fresh))),
    reportRun: (args: SalesReportsRunApiArg) =>
      read(dispatch(e.salesReportsRun.initiate(args, post))),
    reportLookup: (args: SalesReportsLookupApiArg) =>
      read(dispatch(e.salesReportsLookup.initiate(args, post))),
    reportDownload: (args: SalesReportsDownloadApiArg) =>
      fetchBlob(`/sales/reports/v1/${encodeURIComponent(args.id)}/download`, {
        method: "POST",
        accept: "text/csv",
        body: args.body,
      }),
    reportExportCreate: (args: SalesReportsExportCreateApiArg) =>
      read(dispatch(e.salesReportsExportCreate.initiate(args, post))),
    reportExportsList: () => read(dispatch(e.salesReportsExportList.initiate(undefined, fresh))),
    reportExportFile: (id: string) =>
      fetchBlob(`/sales/reports/v1/exports/${encodeURIComponent(id)}/file`, {
        accept: "text/csv",
      }),
    dsrList: (args: SalesDsrListApiArg) => read(dispatch(e.salesDsrList.initiate(args, fresh))),
    dsrDetail: (args: SalesDsrDetailApiArg) =>
      read(dispatch(e.salesDsrDetail.initiate(args, fresh))),
    dsrActivities: (args: SalesDsrActivitiesApiArg) =>
      read(dispatch(e.salesDsrActivities.initiate(args, fresh))),
    overdueList: (args: SalesOverdueListApiArg) =>
      read(dispatch(e.salesOverdueList.initiate(args, fresh))),
    overdueSearch: (body: SalesOverdueSearchApiArg["body"]) =>
      read(dispatch(e.salesOverdueSearch.initiate({ body }, post))),
    overdueDetail: (id: string) => read(dispatch(e.salesOverdueDetail.initiate({ id }, fresh))),
    overdueHistory: (id: string, cursor?: string) =>
      read(dispatch(e.salesOverdueHistory.initiate({ id, cursor }, fresh))),
    overdueProof: (id: string) =>
      fetchBlob(`/sales/overdue/v1/interactions/${encodeURIComponent(id)}/photo/proof`),
    overdueShop: (id: string) =>
      fetchBlob(`/sales/overdue/v1/interactions/${encodeURIComponent(id)}/photo/shop`),
    joinersList: (args: SalesJoinersListApiArg) =>
      read(dispatch(e.salesJoinersList.initiate(args, fresh))),
    joinersSearch: (body: SalesJoinersSearchApiArg["body"]) =>
      read(dispatch(e.salesJoinersSearch.initiate({ body }, post))),
    joinerDetail: (agentId: string) =>
      read(dispatch(e.salesJoinersDetail.initiate({ agentId }, fresh))),
    visitsList: (args: SalesVisitsListApiArg) =>
      read(dispatch(e.salesVisitsList.initiate(args, fresh))),
    markLeadNotInterested: (id: string, remark: string) =>
      read(dispatch(e.salesLeadsMarkNotInterested.initiate({ id, body: { remark } }, post))),
    reopenLead: (id: string, body: SalesLeadsReopenApiArg["body"]) =>
      read(dispatch(e.salesLeadsReopen.initiate({ id, body }, post))),
    remapLeadOne: (id: string, body: SalesLeadsRemapOneApiArg["body"]) =>
      read(dispatch(e.salesLeadsRemapOne.initiate({ id, body }, post))),
    remapLeadsBulk: (body: SalesLeadsRemapBulkApiArg["body"]) =>
      read(dispatch(e.salesLeadsRemapBulk.initiate({ body }, post))),
  };
}

export class SalesError extends Error {
  constructor(
    readonly status?: number,
    readonly code?: string,
    readonly requestId?: string,
    readonly fieldErrors?: Record<string, string>,
    readonly detail?: string,
  ) {
    super();
  }
}

export type Client = ReturnType<typeof createClient>;
