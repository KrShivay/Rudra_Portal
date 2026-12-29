import { configureStore } from "@reduxjs/toolkit";
import { formatGeoHeader, getGeoFix } from "../../../packages/api-client/src/base-api";
import {
  api,
  type Problem,
  type SalesAttendanceDayApiArg,
  type SalesAuthLoginApiArg,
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

  async function fetchPhoto(path: string): Promise<Blob> {
    const current = generation;
    const fix = getGeoFix();
    if (!fix || Date.now() - fix.fixAt >= 240000) {
      return handleHttpError(428, undefined, current);
    }
    const response = await fetch(origin + path, {
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: {
        "X-Requested-With": "sales",
        "X-Geo": formatGeoHeader(fix),
        "X-Request-ID": crypto.randomUUID(),
        "Accept-Language": document.documentElement.lang || "en",
      },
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
    leadPhoto: (id: string) => fetchPhoto(`/sales/leads/v1/${encodeURIComponent(id)}/photo`),
    visitPhoto: (id: string) => fetchPhoto(`/sales/visits/v1/${encodeURIComponent(id)}/photo`),
    overdueList: (args: SalesOverdueListApiArg) =>
      read(dispatch(e.salesOverdueList.initiate(args, fresh))),
    overdueSearch: (body: SalesOverdueSearchApiArg["body"]) =>
      read(dispatch(e.salesOverdueSearch.initiate({ body }, post))),
    overdueDetail: (id: string) => read(dispatch(e.salesOverdueDetail.initiate({ id }, fresh))),
    overdueHistory: (id: string, cursor?: string) =>
      read(dispatch(e.salesOverdueHistory.initiate({ id, cursor }, fresh))),
    overdueProof: (id: string) =>
      fetchPhoto(`/sales/overdue/v1/interactions/${encodeURIComponent(id)}/photo/proof`),
    overdueShop: (id: string) =>
      fetchPhoto(`/sales/overdue/v1/interactions/${encodeURIComponent(id)}/photo/shop`),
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
