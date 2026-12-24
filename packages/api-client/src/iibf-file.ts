import { portalBaseQuery, readResponseHeaders, type ClientOptions } from "./base-api";

type QueryContext = Parameters<typeof portalBaseQuery>[1];

const types = ["application/pdf", "image/png", "image/jpeg"];

// Read by a thunk so the certificate bytes never enter Redux.
export function downloadIibfCertificate(controller: AbortController, expectedType?: string) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<Blob> => {
    const result = await portalBaseQuery(
      {
        url: "/portal/profile/v1/me/profile/iibf/file",
        redirect: "error",
        responseHandler: (response) => (response.ok ? response.blob() : response.json()),
      },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint: "downloadIibfCertificate",
        type: "query",
      },
      {},
    );
    if (result.error) {
      const response = result.meta?.response;
      throw { ...result.error, ...(response && { headers: readResponseHeaders(response) }) };
    }
    // The PDF viewer validates the bytes independently of the response MIME type.
    // Use the Blob tag to support responses from another realm.
    const blob = result.data as Blob;
    if (
      Object.prototype.toString.call(blob) !== "[object Blob]" ||
      (expectedType !== "application/pdf" && (!blob.size || !types.includes(blob.type)))
    )
      throw new Error("Invalid certificate response");
    return blob;
  };
}
