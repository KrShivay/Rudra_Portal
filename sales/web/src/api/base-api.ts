import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query";
import { formatGeoHeader, getGeoFix } from "../../../../packages/api-client/src/base-api";

export const emptyApi = createApi({
  reducerPath: "salesApi",
  keepUnusedDataFor: 0,
  baseQuery: async (args, api, options) => {
    const fix = getGeoFix();
    if (!fix || Date.now() - fix.fixAt >= 240000) return { error: { status: 428, data: null } };
    const query = fetchBaseQuery({
      baseUrl: api.extra as string,
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      headers: {
        "X-Requested-With": "sales",
        "X-Geo": formatGeoHeader(fix),
        "X-Request-ID": crypto.randomUUID(),
        "Accept-Language": document.documentElement.lang || "en",
      },
    });
    return query(args, api, options);
  },
  endpoints: () => ({}),
});
