import { portalBaseQuery, readResponseHeaders, type ClientOptions } from "./base-api";

type QueryContext = Parameters<typeof portalBaseQuery>[1];

const types = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

// Read by a thunk so the document bytes never enter Redux. Pass `partnerId` for a managed agent.
export function downloadKycDocumentFile(
  documentId: string,
  controller: AbortController,
  partnerId?: string,
) {
  return async (
    dispatch: QueryContext["dispatch"],
    getState: QueryContext["getState"],
    extra: ClientOptions,
  ): Promise<Blob> => {
    const base = partnerId
      ? `/portal/kyc/v1/partners/${encodeURIComponent(partnerId)}`
      : "/portal/kyc/v1";
    const result = await portalBaseQuery(
      {
        url: `${base}/documents/${encodeURIComponent(documentId)}`,
        redirect: "error",
        responseHandler: (response) => (response.ok ? response.blob() : response.json()),
      },
      {
        dispatch,
        getState,
        extra,
        signal: controller.signal,
        abort: (reason) => controller.abort(reason),
        endpoint: partnerId ? "downloadPartnerKycDocument" : "downloadKycDocument",
        type: "query",
      },
      {},
    );
    if (result.error) {
      const response = result.meta?.response;
      throw { ...result.error, ...(response && { headers: readResponseHeaders(response) }) };
    }
    const blob = result.data as Blob;
    if (
      Object.prototype.toString.call(blob) !== "[object Blob]" ||
      !blob.size ||
      !types.includes(blob.type)
    )
      throw new Error("Invalid document response");
    return blob;
  };
}
