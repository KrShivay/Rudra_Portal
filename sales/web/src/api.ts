import { configureStore } from "@reduxjs/toolkit";
import { api, type Problem, type SalesAuthLoginApiArg } from "./api/generated-api";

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
      throw new SalesError(http, data?.code, data?.requestId);
    }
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
  };
}
export class SalesError extends Error {
  constructor(
    readonly status?: number,
    readonly code?: string,
    readonly requestId?: string,
  ) {
    super();
  }
}
export type Client = ReturnType<typeof createClient>;
