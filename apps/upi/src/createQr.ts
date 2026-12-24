import {
  api,
  portalBaseQuery,
  type ClientOptions,
  type CreateDynamicQrApiArg,
  type CreateUpiCollectionApiArg,
  type GetDynamicQrApiResponse,
  type GetUpiCollectionApiResponse,
} from "@rd/api-client";

type QueryContext = Parameters<typeof portalBaseQuery>[1];
type CreateRequest =
  | { kind: "withdraw"; body: CreateUpiCollectionApiArg["body"] }
  | { kind: "dynamic"; body: CreateDynamicQrApiArg["body"] };

// Submit credentials directly through the portal transport, outside Redux mutation state.
export const createQr =
  ({ kind, body }: CreateRequest, key: string) =>
  async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<GetUpiCollectionApiResponse> => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      {
        url: kind === "dynamic" ? "/portal/upi/v1/dynamic-qr" : "/portal/upi/v1/collections",
        method: "POST",
        body,
        headers: { "Idempotency-Key": key },
      },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint: kind === "dynamic" ? "createDynamicQr" : "createUpiCollection",
        type: "mutation",
      },
      {},
    );
    if (result.error) throw { ...result.error, meta: { response: result.meta?.response } };
    if (kind === "dynamic") {
      return { ...(result.data as GetDynamicQrApiResponse), customerMobile: "" };
    }
    dispatch(
      api.util.invalidateTags([
        { type: "Upi", id: "LIST" },
        { type: "Upi", id: "LIMITS" },
      ]),
    );
    return result.data as GetUpiCollectionApiResponse;
  };
