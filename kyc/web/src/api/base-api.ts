import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query";

export const emptyApi = createApi({
  reducerPath: "kycApi",
  keepUnusedDataFor: 0,
  baseQuery: (args, api, options) => {
    const query = fetchBaseQuery({
      baseUrl: api.extra as string,
      credentials: "include",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      prepareHeaders: (headers) => {
        headers.set("X-Requested-With", "admin");
      },
    });
    const binary =
      api.endpoint === "postV1KycReportsExport" ||
      api.endpoint === "getV1KycReviewsByReviewIdDocumentsAndDocumentId" ||
      api.endpoint === "getV1KycProfileReviewsByReviewIdDocumentsAndDocumentId";
    return query(
      binary && typeof args !== "string"
        ? {
            ...args,
            responseHandler: (response) => (response.ok ? response.blob() : response.json()),
          }
        : args,
      api,
      options,
    );
  },
  endpoints: () => ({}),
});
