import { portalBaseQuery, readResponseHeaders, type ClientOptions } from "./base-api";
import type { DeleteSettlementAccountApiArg } from "./generated-api";

type QueryContext = Parameters<typeof portalBaseQuery>[1];

// Keep the TPIN out of Redux mutation actions and state, as with transaction creation.
export function deleteSettlementAccount({
  id,
  "idempotency-key": key,
  body,
}: DeleteSettlementAccountApiArg) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<void> => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      {
        url: `/portal/settlement/v1/accounts/${encodeURIComponent(id)}`,
        method: "DELETE",
        body,
        headers: { "Idempotency-Key": key },
      },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint: "deleteSettlementAccount",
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
