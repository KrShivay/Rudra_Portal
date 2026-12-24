import { portalBaseQuery, readResponseHeaders, type ClientOptions } from "./base-api";
import type { ChangePasswordApiArg, ChangePinApiArg, ChangeTpinApiArg } from "./generated-api";

type Bodies = {
  changePin: ChangePinApiArg["body"];
  changeTpin: ChangeTpinApiArg["body"];
  changePassword: ChangePasswordApiArg["body"];
};
const urls = {
  changePin: "/portal/auth/v1/pin/change",
  changeTpin: "/portal/auth/v1/tpin/change",
  changePassword: "/portal/auth/v1/password/change",
} satisfies Record<keyof Bodies, string>;
type QueryContext = Parameters<typeof portalBaseQuery>[1];

// A thunk keeps credentials out of the plain Redux actions and mutation cache.
export function changeCredential<K extends keyof Bodies>(endpoint: K, body: Bodies[K]) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<void> => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      { url: urls[endpoint], method: "POST", body },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint,
        type: "mutation",
      },
      {},
    );
    if (result.error) {
      const response = result.meta?.response;
      throw { ...result.error, ...(response && { headers: readResponseHeaders(response) }) };
    }
  };
}
