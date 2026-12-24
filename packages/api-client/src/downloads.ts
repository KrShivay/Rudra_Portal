import { portalBaseQuery, readResponseHeaders, type ClientOptions } from "./base-api";

type QueryContext = Parameters<typeof portalBaseQuery>[1];

export const downloadTypes = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "application/zip": "ZIP",
} as const;

export function downloadFile(id: string, controller: AbortController) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<Blob> => {
    const result = await portalBaseQuery(
      {
        url: `/portal/downloads/v1/${encodeURIComponent(id)}/file`,
        method: "POST",
        redirect: "error",
        responseHandler: (response) => (response.ok ? response.blob() : response.json()),
      },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint: "downloadFile",
        type: "mutation",
      },
      {},
    );
    if (result.error) {
      const response = result.meta?.response;
      throw { ...result.error, ...(response && { headers: readResponseHeaders(response) }) };
    }
    // Duck-check rather than instanceof so a Blob from another realm (jsdom) passes.
    const blob = result.data as Blob;
    if (
      Object.prototype.toString.call(blob) !== "[object Blob]" ||
      !blob.size ||
      !Object.hasOwn(downloadTypes, blob.type)
    )
      throw new Error("Invalid download response");
    return blob;
  };
}
