import { portalBaseQuery, readResponseHeaders, type ClientOptions } from "./base-api";
import type { ListReportApiArg } from "./generated-api";

type QueryContext = Parameters<typeof portalBaseQuery>[1];

export function downloadReportFile(
  params: Omit<ListReportApiArg, "cursor" | "limit">,
  controller: AbortController,
) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<Blob> => {
    const result = await portalBaseQuery(
      {
        url: "/portal/reports/v1/reports/export",
        params,
        redirect: "error",
        responseHandler: (response) => (response.ok ? response.blob() : response.json()),
      },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint: "exportReport",
        type: "query",
      },
      {},
    );
    if (result.error) {
      const response = result.meta?.response;
      throw { ...result.error, ...(response && { headers: readResponseHeaders(response) }) };
    }
    return result.data as Blob;
  };
}
