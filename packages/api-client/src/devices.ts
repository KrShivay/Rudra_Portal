import { portalBaseQuery, readResponseHeaders, type ClientOptions } from "./base-api";
import type { CreateDeviceBookingApiArg, CreateDeviceBookingApiResponse } from "./generated-api";

type QueryContext = Parameters<typeof portalBaseQuery>[1];
export type DeviceBooking = CreateDeviceBookingApiResponse;

// Keep the TPIN out of Redux mutation actions and state, as with transaction creation.
export function createDeviceBooking({ "idempotency-key": key, body }: CreateDeviceBookingApiArg) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<DeviceBooking> => {
    const controller = new AbortController();
    const result = await portalBaseQuery(
      {
        url: "/portal/devices/v1/bookings",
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
        endpoint: "createDeviceBooking",
        type: "mutation",
      },
      {},
    );
    if (result.error) {
      const response = result.meta?.response;
      throw { ...result.error, ...(response && { headers: readResponseHeaders(response) }) };
    }
    return result.data as DeviceBooking;
  };
}
