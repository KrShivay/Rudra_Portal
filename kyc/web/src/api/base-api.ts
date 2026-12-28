import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query";
import pkg from "../../package.json";
import { notifyApiError, quietUrls, setLastRequestId } from "../outcome";

const clientHeader = `kyc-web@${pkg.version}`;

export const emptyApi = createApi({
  reducerPath: "kycApi",
  keepUnusedDataFor: 0,
  baseQuery: async (args, api, options) => {
    const requestId = crypto.randomUUID();
    setLastRequestId(requestId);
    const query = fetchBaseQuery({
      baseUrl: api.extra as string,
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      prepareHeaders: (headers) => {
        headers.set("X-Request-ID", requestId);
        headers.set("X-Requested-With", "admin");
        headers.set("X-Client", clientHeader);
        if (typeof document !== "undefined") {
          const base = document.documentElement.dataset.rdBaseLanguage;
          headers.set("Accept-Language", base === "hi" ? "hi" : "en");
        }
        return headers;
      },
    });
    const binary =
      api.endpoint === "postKycCasesV1ReportsExport" ||
      api.endpoint === "getKycCasesV1ReviewsByReviewIdDocumentsAndDocumentId" ||
      api.endpoint === "getKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentId";
    const result = await query(
      binary && typeof args !== "string"
        ? {
            ...args,
            responseHandler: (response) => (response.ok ? response.blob() : response.json()),
          }
        : args,
      api,
      options,
    );
    const responseRequestId = result.meta?.response?.headers.get("X-Request-ID");
    if (responseRequestId) setLastRequestId(responseRequestId);
    if (!result.error) return result;
    const data = "data" in result.error ? result.error.data : undefined;
    const error = {
      ...result.error,
      retryAfter: result.meta?.response?.headers.get("Retry-After"),
      requestId:
        responseRequestId ??
        (data &&
        typeof data === "object" &&
        "requestId" in data &&
        typeof data.requestId === "string"
          ? data.requestId
          : undefined) ??
        requestId,
    };
    if (
      !quietUrls.has(typeof args === "string" ? args : args.url) &&
      !api.signal?.aborted &&
      !(
        result.error.status === "FETCH_ERROR" &&
        "error" in result.error &&
        /AbortError/i.test(String(result.error.error))
      )
    ) {
      notifyApiError(error, api.endpoint);
    }
    return {
      ...result,
      error,
    };
  },
  endpoints: () => ({}),
});
