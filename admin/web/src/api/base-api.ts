import { createAction } from "@reduxjs/toolkit";
import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import pkg from "../../package.json";

const clientHeader = `admin-web@${pkg.version}`;

export const sessionEnded = createAction("session/ended");
export const passwordRequired = createAction("session/passwordRequired");
export const emptyApi = createApi({
  reducerPath: "adminApi",
  baseQuery: async (args, api, options) => {
    const query = fetchBaseQuery({
      baseUrl: api.extra as string,
      credentials: "include",
      prepareHeaders: (headers) => {
        headers.set("X-Request-ID", crypto.randomUUID());
        headers.set("X-Requested-With", "admin");
        headers.set("X-Client", clientHeader);
        return headers;
      },
    });
    const result = await query(args, api, options);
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
    return {
      ...result,
      error: { ...result.error, retryAfter: result.meta?.response?.headers.get("Retry-After") },
    };
  },
  endpoints: () => ({}),
});
