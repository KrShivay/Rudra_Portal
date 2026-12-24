import { portalBaseQuery, readResponseHeaders, type ClientOptions } from "./base-api";
import type { CreateTransactionApiArg, GetTransactionApiResponse } from "./generated-api";

export type TransactionView = GetTransactionApiResponse;
type TransactionBody = CreateTransactionApiArg["body"] & { tpin: string };
type QueryContext = Parameters<typeof portalBaseQuery>[1];

// Use the shared transport without putting the TPIN in Redux mutation actions or state.
export function createTransaction({
  body,
  idempotencyKey,
  onRequestId,
}: {
  body: TransactionBody;
  idempotencyKey: string;
  onRequestId?: (requestId: string | undefined) => void;
}) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<TransactionView> => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      {
        url: "/portal/transactions/v1/transactions",
        method: "POST",
        body,
        headers: { "Idempotency-Key": idempotencyKey },
      },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint: "createTransaction",
        type: "mutation",
      },
      {},
    );
    const response = result.meta?.response;
    if (result.error) {
      throw { ...result.error, ...(response && { headers: readResponseHeaders(response) }) };
    }
    onRequestId?.(response?.headers.get("X-Request-ID") ?? undefined);
    return result.data as TransactionView;
  };
}
