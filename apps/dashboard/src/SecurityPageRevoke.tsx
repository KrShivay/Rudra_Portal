import { portalBaseQuery, type ClientOptions, type RevokeSessionsApiArg } from "@rd/api-client";

type QueryContext = Parameters<typeof portalBaseQuery>[1];

// Keep the TPIN out of Redux action payloads and the mutation cache.
export function revokeSessions(body: RevokeSessionsApiArg["body"]) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<void> => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      { url: "/portal/auth/v1/me/sessions/revoke", method: "POST", body },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint: "revokeSessions",
        type: "mutation",
      },
      {},
    );
    if (result.error)
      throw {
        ...result.error,
        headers: { retryAfter: result.meta?.response?.headers.get("Retry-After") },
      };
  };
}
