import {
  portalBaseQuery,
  type ClientOptions,
  type DispatchDevicesApiArg,
  type DispatchDevicesApiResponse,
} from "@rd/api-client";

type QueryContext = Parameters<typeof portalBaseQuery>[1];

const readHeaders = (response: Response) => ({
  retryAfter: response.headers.get("Retry-After"),
  requestId: response.headers.get("X-Request-ID"),
});

// Keep the TPIN out of Redux mutation actions and state, matching createDeviceBooking.
export function dispatchDevices({ "idempotency-key": key, body }: DispatchDevicesApiArg) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<DispatchDevicesApiResponse> => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      {
        url: "/portal/devices/v1/dispatches",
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
        endpoint: "dispatchDevices",
        type: "mutation",
      },
      {},
    );
    if (result.error) {
      const response = result.meta?.response;
      throw { ...result.error, ...(response && { headers: readHeaders(response) }) };
    }
    return result.data as DispatchDevicesApiResponse;
  };
}
