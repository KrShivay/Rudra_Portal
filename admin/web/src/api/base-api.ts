import { createAction } from "@reduxjs/toolkit";
import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import pkg from "../../package.json";
import { notifyApiError, setLastRequestId } from "../outcome";

const clientHeader = `admin-web@${pkg.version}`;

export const sessionEnded = createAction("session/ended");
export const passwordRequired = createAction("session/passwordRequired");
export const emptyApi = createApi({
  reducerPath: "adminApi",
  baseQuery: async (args, api, options) => {
    const requestId = crypto.randomUUID();
    setLastRequestId(requestId);
    const query = fetchBaseQuery({
      baseUrl: api.extra as string,
      credentials: "include",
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
    const result = await query(args, api, options);
    const responseRequestId = result.meta?.response?.headers.get("X-Request-ID");
    if (responseRequestId) setLastRequestId(responseRequestId);
    if (!result.error) return result;
    const status = result.meta?.response?.status;
    if (status === 401) api.dispatch(sessionEnded());
    const data = "data" in result.error ? result.error.data : undefined;
    if (
      status === 403 &&
      data &&
      typeof data === "object" &&
      "code" in data &&
      data.code === "PASSWORD_CHANGE_REQUIRED"
    )
      api.dispatch(passwordRequired());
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
    // Import screens own their outcomes, including an uncertain commit and safe row messages.
    if (
      ![
        "downloadAdminEmployeeImportTemplate",
        "previewAdminEmployeeImport",
        "commitAdminEmployeeImport",
        "downloadAdminOverdueImportTemplate",
        "previewAdminOverdueImport",
        "commitAdminOverdueImport",
        "listAdminOverdueBatches",
        "getAdminOverdueBatch",
      ].includes(api.endpoint)
    ) {
      notifyApiError(error);
    }
    return {
      ...result,
      error,
    };
  },
  endpoints: () => ({}),
});
