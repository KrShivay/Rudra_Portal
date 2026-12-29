import { useEffect, useMemo, type PropsWithChildren } from "react";
import { configureStore, isRejectedWithValue, type Middleware } from "@reduxjs/toolkit";
import { setupListeners } from "@reduxjs/toolkit/query";
import { Provider } from "react-redux";
import { readResponseHeaders, type ClientOptions } from "./base-api";
import { api as generatedApi } from "./generated-api";
import { apiErrorMiddleware } from "./api-errors";
import { sanitizeForDevTools } from "./sanitize";
export * from "./generated-api";
export { subscribeApiErrors, reportApiError } from "./api-errors";
export const api = generatedApi.enhanceEndpoints({
  addTagTypes: [
    "Transaction",
    "Credit",
    "Profile",
    "SubAgent",
    "Upi",
    "Pg",
    "Insurance",
    "Cms",
    "NetworkTransfer",
    "NetworkMembers",
    "NetworkConsent",
  ],
  endpoints: {
    listNetworkMembers: { keepUnusedDataFor: 0, providesTags: ["NetworkMembers"] },
    listNetworkTransfers: { providesTags: ["NetworkTransfer"] },
    createNetworkTransfer: {
      invalidatesTags: (result) =>
        result ? ["NetworkTransfer", "NetworkMembers", { type: "Transaction", id: "LIST" }] : [],
    },
    createNetworkReversal: {
      invalidatesTags: (result) =>
        result && "id" in result
          ? ["NetworkTransfer", "NetworkMembers", { type: "Transaction", id: "LIST" }]
          : [],
    },
    setNetworkReversalConsent: { invalidatesTags: (result) => (result ? ["NetworkConsent"] : []) },
    getNetworkConsent: { providesTags: ["NetworkConsent"] },
    setNetworkConsent: { invalidatesTags: (result) => (result ? ["NetworkConsent"] : []) },
    listCmsPayments: { providesTags: ["Cms"] },
    payCms: {
      invalidatesTags: (result) => (result ? ["Cms", { type: "Transaction", id: "LIST" }] : []),
    },
    // Captchas are single-use. Drop them once no screen shows them.
    issueCaptcha: { keepUnusedDataFor: 0 },
    listAepsBanks: { providesTags: [{ type: "Transaction", id: "LIST" }] },
    getAepsAuthentication: { keepUnusedDataFor: 0 },
    getTransaction: {
      providesTags: (_result, _error, { id }) => [{ type: "Transaction", id }],
      // A refetch started before an SSE update can return an older view.
      merge: (current, incoming) => {
        if (
          incoming.updatedAt === current.updatedAt &&
          incoming.state === "success" &&
          ((current.receipt && !incoming.receipt) ||
            (current.dmtReceipt && !incoming.dmtReceipt) ||
            (current.aepsReceipt && !incoming.aepsReceipt) ||
            (current.settlementReceipt && !incoming.settlementReceipt))
        )
          return;
        if (Date.parse(incoming.updatedAt) >= Date.parse(current.updatedAt)) return incoming;
      },
    },
    listTransactions: { providesTags: [{ type: "Transaction", id: "LIST" }] },
    listReport: {
      providesTags: [
        { type: "Transaction", id: "LIST" },
        { type: "Credit", id: "LIST" },
      ],
    },
    lookupRechargeNumber: { keepUnusedDataFor: 0 },
    getWalletStatement: { providesTags: [{ type: "Transaction", id: "LIST" }] },
    getWallet: { providesTags: [{ type: "Transaction", id: "LIST" }] },
    listCreditRequests: { providesTags: [{ type: "Credit", id: "LIST" }] },
    getCreditRequest: {
      providesTags: (_result, _error, { id }) => [{ type: "Credit", id }],
    },
    createCreditRequest: {
      invalidatesTags: (result) => (result ? [{ type: "Credit", id: "LIST" }] : []),
    },
    cancelCreditRequest: {
      invalidatesTags: (result) =>
        result
          ? [
              { type: "Credit", id: "LIST" },
              { type: "Credit", id: result.id },
            ]
          : [],
    },
    getIibfCertificate: { providesTags: [{ type: "Profile", id: "IIBF" }] },
    uploadIibfCertificate: { invalidatesTags: [{ type: "Profile", id: "IIBF" }] },
    getProfileTerms: { providesTags: [{ type: "Profile", id: "TERMS" }] },
    acceptProfileTerms: { invalidatesTags: [{ type: "Profile", id: "TERMS" }] },
    listDeviceBookings: { providesTags: [{ type: "Transaction", id: "LIST" }] },
    getDeviceBooking: { providesTags: [{ type: "Transaction", id: "LIST" }] },
    listSubAgents: { providesTags: [{ type: "SubAgent", id: "LIST" }] },
    getSubAgent: {
      providesTags: (_result, _error, { id }) => [{ type: "SubAgent", id }],
    },
    listLicPayments: { providesTags: ["Insurance"] },
    payLicPremium: {
      invalidatesTags: (result) =>
        result ? ["Insurance", { type: "Transaction", id: "LIST" }] : [],
    },
    listPgPayments: { providesTags: [{ type: "Pg", id: "PAYMENTS" }] },
    createPgSession: {
      invalidatesTags: (result) => (result ? [{ type: "Pg", id: "PAYMENTS" }] : []),
    },
    listPgAccounts: { providesTags: [{ type: "Pg", id: "ACCOUNTS" }] },
    addPgAccount: { invalidatesTags: (result) => (result ? [{ type: "Pg", id: "ACCOUNTS" }] : []) },
    verifyPgAccount: {
      invalidatesTags: (result) => (result ? [{ type: "Pg", id: "ACCOUNTS" }] : []),
    },
    setPgAccountStatus: {
      invalidatesTags: (result) => (result ? [{ type: "Pg", id: "ACCOUNTS" }] : []),
    },
    getUpiLimits: { providesTags: [{ type: "Upi", id: "LIMITS" }] },
    listUpiCollections: { providesTags: [{ type: "Upi", id: "LIST" }] },
    getUpiCollection: {
      providesTags: (_result, _error, { id }) => [{ type: "Upi", id }],
    },
    createUpiCollection: {
      invalidatesTags: (result) =>
        result
          ? [
              { type: "Upi", id: "LIST" },
              { type: "Upi", id: "LIMITS" },
            ]
          : [],
    },
    cancelUpiCollection: {
      invalidatesTags: (result) =>
        result
          ? [
              { type: "Upi", id: "LIST" },
              { type: "Upi", id: "LIMITS" },
              { type: "Upi", id: result.id },
            ]
          : [],
    },
    getHome: { providesTags: [{ type: "Transaction", id: "LIST" }] },
    getDashboardSummary: { providesTags: [{ type: "Transaction", id: "LIST" }] },
  },
});
export { createTransaction, type TransactionView } from "./transactions";
export { deleteSettlementAccount } from "./settlement";
export { createDeviceBooking, type DeviceBooking } from "./devices";
export {
  createSubAgent,
  setSubAgentStatus,
  updateSubAgentServices,
  type SubAgent,
} from "./subagents";
export { submitRegistrationStep } from "./registration";
export { downloadFile, downloadTypes } from "./downloads";
export { downloadIibfCertificate } from "./iibf-file";
export { downloadKycDocumentFile } from "./kyc-document";
export { changeCredential } from "./credential-changes";
export {
  formatGeoHeader,
  getGeoFix,
  portalBaseQuery,
  setGeoFix,
  setGeoCheck,
  subscribeGeoFix,
  type ClientOptions,
  type GeoFix,
} from "./base-api";
const goToLogin = () => window.location.assign("/login");
const attachErrorHeaders: Middleware = () => (next) => (action) => {
  if (isRejectedWithValue(action)) {
    const meta = action.meta as typeof action.meta & { baseQueryMeta?: { response?: Response } };
    const response = meta.baseQueryMeta?.response;
    if (response && action.payload && typeof action.payload === "object") {
      action.payload = {
        ...action.payload,
        headers: readResponseHeaders(response),
      };
    }
  }
  return next(action);
};
export function createApiStore(options: ClientOptions) {
  return configureStore({
    reducer: { [api.reducerPath]: api.reducer },
    // Mutation args sit in actions and state; keep secrets out of DevTools history.
    devTools: {
      actionSanitizer: (action) => sanitizeForDevTools(action),
      stateSanitizer: (state) => sanitizeForDevTools(state),
    },
    middleware: (getDefault) =>
      getDefault({ thunk: { extraArgument: options } }).concat(
        attachErrorHeaders,
        apiErrorMiddleware,
        api.middleware,
      ),
  });
}
export function ApiClientProvider({
  apiUrl,
  onUnauthorized = goToLogin,
  children,
}: PropsWithChildren<{ apiUrl: string; onUnauthorized?: () => void | boolean }>) {
  const store = useMemo(() => createApiStore({ apiUrl, onUnauthorized }), [apiUrl, onUnauthorized]);
  useEffect(() => setupListeners(store.dispatch), [store]);
  return <Provider store={store}>{children}</Provider>;
}

export { downloadReportFile } from "./report-export";
export { clearUnauthorizedReason, getUnauthorizedReason } from "./base-api";
