// Generated from contracts/bff-api/openapi.json. Do not edit.
import { emptyApi as api } from "./base-api";
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    getHealthz: build.query<GetHealthzApiResponse, GetHealthzApiArg>({
      query: () => ({ url: `/healthz` }),
    }),
    getReadyz: build.query<GetReadyzApiResponse, GetReadyzApiArg>({
      query: () => ({ url: `/readyz` }),
    }),
    issueCaptcha: build.query<IssueCaptchaApiResponse, IssueCaptchaApiArg>({
      query: () => ({ url: `/v1/captcha` }),
    }),
    login: build.mutation<LoginApiResponse, LoginApiArg>({
      query: (queryArg) => ({
        url: `/v1/login`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getMe: build.query<GetMeApiResponse, GetMeApiArg>({
      query: () => ({ url: `/v1/me` }),
    }),
    logout: build.mutation<LogoutApiResponse, LogoutApiArg>({
      query: (queryArg) => ({
        url: `/v1/logout`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getPendingFactor: build.query<
      GetPendingFactorApiResponse,
      GetPendingFactorApiArg
    >({
      query: () => ({ url: `/v1/2fa` }),
    }),
    issueFactorOtp: build.mutation<
      IssueFactorOtpApiResponse,
      IssueFactorOtpApiArg
    >({
      query: () => ({ url: `/v1/2fa/otp`, method: "POST" }),
    }),
    verifyFactorOtp: build.mutation<
      VerifyFactorOtpApiResponse,
      VerifyFactorOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/2fa/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyFactorPin: build.mutation<
      VerifyFactorPinApiResponse,
      VerifyFactorPinApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/2fa/pin/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    setupPin: build.mutation<SetupPinApiResponse, SetupPinApiArg>({
      query: (queryArg) => ({
        url: `/v1/pin/setup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    setupTpin: build.mutation<SetupTpinApiResponse, SetupTpinApiArg>({
      query: (queryArg) => ({
        url: `/v1/tpin/setup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    changePassword: build.mutation<
      ChangePasswordApiResponse,
      ChangePasswordApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/password/change`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    changePin: build.mutation<ChangePinApiResponse, ChangePinApiArg>({
      query: (queryArg) => ({
        url: `/v1/pin/change`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    issueTpinChangeOtp: build.mutation<
      IssueTpinChangeOtpApiResponse,
      IssueTpinChangeOtpApiArg
    >({
      query: () => ({ url: `/v1/tpin/change/otp`, method: "POST" }),
    }),
    changeTpin: build.mutation<ChangeTpinApiResponse, ChangeTpinApiArg>({
      query: (queryArg) => ({
        url: `/v1/tpin/change`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    recoverPassword: build.mutation<
      RecoverPasswordApiResponse,
      RecoverPasswordApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/recovery/password`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyRecoveryPassword: build.mutation<
      VerifyRecoveryPasswordApiResponse,
      VerifyRecoveryPasswordApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/recovery/password/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    resetPassword: build.mutation<
      ResetPasswordApiResponse,
      ResetPasswordApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/recovery/password/reset`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    recoverPin: build.mutation<RecoverPinApiResponse, RecoverPinApiArg>({
      query: () => ({ url: `/v1/recovery/pin`, method: "POST" }),
    }),
    verifyRecoveryPin: build.mutation<
      VerifyRecoveryPinApiResponse,
      VerifyRecoveryPinApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/recovery/pin/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    resetPin: build.mutation<ResetPinApiResponse, ResetPinApiArg>({
      query: (queryArg) => ({
        url: `/v1/recovery/pin/reset`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listLoginHistory: build.query<
      ListLoginHistoryApiResponse,
      ListLoginHistoryApiArg
    >({
      query: () => ({ url: `/v1/me/login-history` }),
    }),
    listActiveSessions: build.query<
      ListActiveSessionsApiResponse,
      ListActiveSessionsApiArg
    >({
      query: () => ({ url: `/v1/me/sessions` }),
    }),
    revokeSessions: build.mutation<
      RevokeSessionsApiResponse,
      RevokeSessionsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/me/sessions/revoke`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    registerPushToken: build.mutation<
      RegisterPushTokenApiResponse,
      RegisterPushTokenApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/push-tokens`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deletePushToken: build.mutation<
      DeletePushTokenApiResponse,
      DeletePushTokenApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/push-tokens`,
        method: "DELETE",
        body: queryArg.body,
      }),
    }),
    listSupportTickets: build.query<
      ListSupportTicketsApiResponse,
      ListSupportTicketsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/support/tickets`,
        params: {
          page: queryArg.page,
        },
      }),
    }),
    createSupportTicket: build.mutation<
      CreateSupportTicketApiResponse,
      CreateSupportTicketApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/support/tickets`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    createTransaction: build.mutation<
      CreateTransactionApiResponse,
      CreateTransactionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/transactions`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    listTransactions: build.query<
      ListTransactionsApiResponse,
      ListTransactionsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/transactions`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          cursor: queryArg.cursor,
          service: queryArg.service,
          state: queryArg.state,
        },
      }),
    }),
    streamTransactions: build.query<
      StreamTransactionsApiResponse,
      StreamTransactionsApiArg
    >({
      query: () => ({ url: `/v1/transactions/events` }),
    }),
    getTransaction: build.query<
      GetTransactionApiResponse,
      GetTransactionApiArg
    >({
      query: (queryArg) => ({ url: `/v1/transactions/${queryArg.id}` }),
    }),
    listReport: build.query<ListReportApiResponse, ListReportApiArg>({
      query: (queryArg) => ({
        url: `/v1/reports`,
        params: {
          service: queryArg.service,
          from: queryArg["from"],
          to: queryArg.to,
          state: queryArg.state,
          kind: queryArg.kind,
          category: queryArg.category,
          mode: queryArg.mode,
          transferDirection: queryArg.transferDirection,
          cardType: queryArg.cardType,
          cardNetwork: queryArg.cardNetwork,
          search: queryArg.search,
          sort: queryArg.sort,
          direction: queryArg.direction,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    listRefunds: build.query<ListRefundsApiResponse, ListRefundsApiArg>({
      query: (queryArg) => ({
        url: `/v1/refunds`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          status: queryArg.status,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          service: queryArg.service,
        },
      }),
    }),
    getRefund: build.query<GetRefundApiResponse, GetRefundApiArg>({
      query: (queryArg) => ({ url: `/v1/refunds/${queryArg.id}` }),
    }),
    getCommissionPlan: build.query<
      GetCommissionPlanApiResponse,
      GetCommissionPlanApiArg
    >({
      query: () => ({ url: `/v1/commission/plan` }),
    }),
    getCommissionEarnings: build.query<
      GetCommissionEarningsApiResponse,
      GetCommissionEarningsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/commission/earnings`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
        },
      }),
    }),
    getWallet: build.query<GetWalletApiResponse, GetWalletApiArg>({
      query: () => ({ url: `/v1/wallet` }),
    }),
    getWalletStatement: build.query<
      GetWalletStatementApiResponse,
      GetWalletStatementApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/wallet/statement`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          sort: queryArg.sort,
          direction: queryArg.direction,
        },
      }),
    }),
    listRechargeOperators: build.query<
      ListRechargeOperatorsApiResponse,
      ListRechargeOperatorsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/recharge/operators`,
        params: {
          kind: queryArg.kind,
        },
      }),
    }),
    listRechargeCircles: build.query<
      ListRechargeCirclesApiResponse,
      ListRechargeCirclesApiArg
    >({
      query: () => ({ url: `/v1/recharge/circles` }),
    }),
    lookupRechargeNumber: build.query<
      LookupRechargeNumberApiResponse,
      LookupRechargeNumberApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/recharge/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listRechargePlans: build.query<
      ListRechargePlansApiResponse,
      ListRechargePlansApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/recharge/plans`,
        params: {
          operatorCode: queryArg.operatorCode,
          circleCode: queryArg.circleCode,
        },
      }),
    }),
    listBbpsCategories: build.query<
      ListBbpsCategoriesApiResponse,
      ListBbpsCategoriesApiArg
    >({
      query: () => ({ url: `/v1/bbps/categories` }),
    }),
    listBbpsBillers: build.query<
      ListBbpsBillersApiResponse,
      ListBbpsBillersApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/bbps/billers`,
        params: {
          category: queryArg.category,
          q: queryArg.q,
          cursor: queryArg.cursor,
        },
      }),
    }),
    fetchBbpsBill: build.mutation<
      FetchBbpsBillApiResponse,
      FetchBbpsBillApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/bbps/bills/fetch`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getDmtSender: build.query<GetDmtSenderApiResponse, GetDmtSenderApiArg>({
      query: (queryArg) => ({
        url: `/v1/dmt/senders/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    registerDmtSender: build.mutation<
      RegisterDmtSenderApiResponse,
      RegisterDmtSenderApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/dmt/senders`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyDmtSender: build.mutation<
      VerifyDmtSenderApiResponse,
      VerifyDmtSenderApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/dmt/senders/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    startDmtKycOtp: build.mutation<
      StartDmtKycOtpApiResponse,
      StartDmtKycOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/dmt/senders/kyc/otp`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyDmtKycOtp: build.mutation<
      VerifyDmtKycOtpApiResponse,
      VerifyDmtKycOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/dmt/senders/kyc/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    submitDmtKycBiometric: build.mutation<
      SubmitDmtKycBiometricApiResponse,
      SubmitDmtKycBiometricApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/dmt/senders/kyc/biometric`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listDmtBeneficiaries: build.query<
      ListDmtBeneficiariesApiResponse,
      ListDmtBeneficiariesApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/dmt/senders/beneficiaries/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    addDmtBeneficiary: build.mutation<
      AddDmtBeneficiaryApiResponse,
      AddDmtBeneficiaryApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/dmt/senders/beneficiaries`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deleteDmtBeneficiary: build.mutation<
      DeleteDmtBeneficiaryApiResponse,
      DeleteDmtBeneficiaryApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/dmt/beneficiaries/${queryArg.id}`,
        method: "DELETE",
      }),
    }),
    lookupDmtIfsc: build.query<LookupDmtIfscApiResponse, LookupDmtIfscApiArg>({
      query: (queryArg) => ({ url: `/v1/dmt/ifsc/${queryArg.ifsc}` }),
    }),
    quoteDmt: build.mutation<QuoteDmtApiResponse, QuoteDmtApiArg>({
      query: (queryArg) => ({
        url: `/v1/dmt/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listSettlementAccounts: build.query<
      ListSettlementAccountsApiResponse,
      ListSettlementAccountsApiArg
    >({
      query: () => ({ url: `/v1/settlement/accounts` }),
    }),
    addSettlementAccount: build.mutation<
      AddSettlementAccountApiResponse,
      AddSettlementAccountApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/settlement/accounts`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deleteSettlementAccount: build.mutation<
      DeleteSettlementAccountApiResponse,
      DeleteSettlementAccountApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/settlement/accounts/${queryArg.id}`,
        method: "DELETE",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    quoteSettlement: build.mutation<
      QuoteSettlementApiResponse,
      QuoteSettlementApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/settlement/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    lookupSettlementIfsc: build.query<
      LookupSettlementIfscApiResponse,
      LookupSettlementIfscApiArg
    >({
      query: (queryArg) => ({ url: `/v1/settlement/ifsc/${queryArg.ifsc}` }),
    }),
    listAepsBanks: build.query<ListAepsBanksApiResponse, ListAepsBanksApiArg>({
      query: () => ({ url: `/v1/aeps/banks` }),
    }),
    getAepsAuthentication: build.query<
      GetAepsAuthenticationApiResponse,
      GetAepsAuthenticationApiArg
    >({
      query: () => ({ url: `/v1/aeps/authentication` }),
    }),
    authenticateAepsAgent: build.mutation<
      AuthenticateAepsAgentApiResponse,
      AuthenticateAepsAgentApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/aeps/authenticate`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listDeviceCatalogue: build.query<
      ListDeviceCatalogueApiResponse,
      ListDeviceCatalogueApiArg
    >({
      query: () => ({ url: `/v1/devices/catalogue` }),
    }),
    listDeviceBookings: build.query<
      ListDeviceBookingsApiResponse,
      ListDeviceBookingsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/devices/bookings`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    createDeviceBooking: build.mutation<
      CreateDeviceBookingApiResponse,
      CreateDeviceBookingApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/devices/bookings`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    getDeviceBooking: build.query<
      GetDeviceBookingApiResponse,
      GetDeviceBookingApiArg
    >({
      query: (queryArg) => ({ url: `/v1/devices/bookings/${queryArg.id}` }),
    }),
    getAgentKyc: build.query<GetAgentKycApiResponse, GetAgentKycApiArg>({
      query: () => ({ url: `/v1/kyc` }),
    }),
    startAgentKycOtp: build.mutation<
      StartAgentKycOtpApiResponse,
      StartAgentKycOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/otp`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    resendAgentKycOtp: build.mutation<
      ResendAgentKycOtpApiResponse,
      ResendAgentKycOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/otp/resend`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyAgentKycOtp: build.mutation<
      VerifyAgentKycOtpApiResponse,
      VerifyAgentKycOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    submitAgentKycBiometric: build.mutation<
      SubmitAgentKycBiometricApiResponse,
      SubmitAgentKycBiometricApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/biometric`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listPartnerKyc: build.query<
      ListPartnerKycApiResponse,
      ListPartnerKycApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/partners`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    getAgentKycRecord: build.query<
      GetAgentKycRecordApiResponse,
      GetAgentKycRecordApiArg
    >({
      query: () => ({ url: `/v1/kyc/record` }),
    }),
    downloadKycDocument: build.query<
      DownloadKycDocumentApiResponse,
      DownloadKycDocumentApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/documents/${queryArg.documentId}`,
      }),
    }),
    getPartnerKycRecord: build.query<
      GetPartnerKycRecordApiResponse,
      GetPartnerKycRecordApiArg
    >({
      query: (queryArg) => ({ url: `/v1/kyc/partners/${queryArg.id}/record` }),
    }),
    downloadPartnerKycDocument: build.query<
      DownloadPartnerKycDocumentApiResponse,
      DownloadPartnerKycDocumentApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/partners/${queryArg.id}/documents/${queryArg.documentId}`,
      }),
    }),
    listSubAgentStates: build.query<
      ListSubAgentStatesApiResponse,
      ListSubAgentStatesApiArg
    >({
      query: () => ({ url: `/v1/subagents/states` }),
    }),
    listSubAgents: build.query<ListSubAgentsApiResponse, ListSubAgentsApiArg>({
      query: (queryArg) => ({
        url: `/v1/subagents/`,
        params: {
          search: queryArg.search,
          status: queryArg.status,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    createSubAgent: build.mutation<
      CreateSubAgentApiResponse,
      CreateSubAgentApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/subagents/`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    getSubAgent: build.query<GetSubAgentApiResponse, GetSubAgentApiArg>({
      query: (queryArg) => ({ url: `/v1/subagents/${queryArg.id}` }),
    }),
    setSubAgentStatus: build.mutation<
      SetSubAgentStatusApiResponse,
      SetSubAgentStatusApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/subagents/${queryArg.id}/status`,
        method: "PUT",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    updateSubAgentServices: build.mutation<
      UpdateSubAgentServicesApiResponse,
      UpdateSubAgentServicesApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/subagents/${queryArg.id}/services`,
        method: "PUT",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    getUpiLimits: build.query<GetUpiLimitsApiResponse, GetUpiLimitsApiArg>({
      query: () => ({ url: `/v1/upi/limits` }),
    }),
    quoteUpi: build.mutation<QuoteUpiApiResponse, QuoteUpiApiArg>({
      query: (queryArg) => ({
        url: `/v1/upi/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listUpiCollections: build.query<
      ListUpiCollectionsApiResponse,
      ListUpiCollectionsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/upi/collections`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          status: queryArg.status,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    createUpiCollection: build.mutation<
      CreateUpiCollectionApiResponse,
      CreateUpiCollectionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/upi/collections`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    getUpiCollection: build.query<
      GetUpiCollectionApiResponse,
      GetUpiCollectionApiArg
    >({
      query: (queryArg) => ({ url: `/v1/upi/collections/${queryArg.id}` }),
    }),
    cancelUpiCollection: build.mutation<
      CancelUpiCollectionApiResponse,
      CancelUpiCollectionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/upi/collections/${queryArg.id}/cancel`,
        method: "POST",
      }),
    }),
    getPgConfig: build.query<GetPgConfigApiResponse, GetPgConfigApiArg>({
      query: () => ({ url: `/v1/pg/config` }),
    }),
    lookupPgBin: build.mutation<LookupPgBinApiResponse, LookupPgBinApiArg>({
      query: (queryArg) => ({
        url: `/v1/pg/bin`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    quotePg: build.mutation<QuotePgApiResponse, QuotePgApiArg>({
      query: (queryArg) => ({
        url: `/v1/pg/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listPgPayments: build.query<
      ListPgPaymentsApiResponse,
      ListPgPaymentsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/pg/payments`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          status: queryArg.status,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    getPgPayment: build.query<GetPgPaymentApiResponse, GetPgPaymentApiArg>({
      query: (queryArg) => ({ url: `/v1/pg/payments/${queryArg.id}` }),
    }),
    listPgAccounts: build.query<
      ListPgAccountsApiResponse,
      ListPgAccountsApiArg
    >({
      query: () => ({ url: `/v1/pg/accounts` }),
    }),
    addPgAccount: build.mutation<AddPgAccountApiResponse, AddPgAccountApiArg>({
      query: (queryArg) => ({
        url: `/v1/pg/accounts`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyPgAccount: build.mutation<
      VerifyPgAccountApiResponse,
      VerifyPgAccountApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/pg/accounts/${queryArg.id}/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    setPgAccountStatus: build.mutation<
      SetPgAccountStatusApiResponse,
      SetPgAccountStatusApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/pg/accounts/${queryArg.id}/status`,
        method: "PUT",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    createPgSession: build.mutation<
      CreatePgSessionApiResponse,
      CreatePgSessionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/pg/sessions`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    listCmsBillers: build.query<
      ListCmsBillersApiResponse,
      ListCmsBillersApiArg
    >({
      query: () => ({ url: `/v1/cms/billers` }),
    }),
    fetchCmsReference: build.mutation<
      FetchCmsReferenceApiResponse,
      FetchCmsReferenceApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/cms/fetch`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    quoteCmsPayment: build.mutation<
      QuoteCmsPaymentApiResponse,
      QuoteCmsPaymentApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/cms/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listCmsPayments: build.query<
      ListCmsPaymentsApiResponse,
      ListCmsPaymentsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/cms/payments`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          status: queryArg.status,
        },
      }),
    }),
    payCms: build.mutation<PayCmsApiResponse, PayCmsApiArg>({
      query: (queryArg) => ({
        url: `/v1/cms/payments`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getCmsPayment: build.query<GetCmsPaymentApiResponse, GetCmsPaymentApiArg>({
      query: (queryArg) => ({ url: `/v1/cms/payments/${queryArg.id}` }),
    }),
    listNetworkMembers: build.query<
      ListNetworkMembersApiResponse,
      ListNetworkMembersApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/network/members/search`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    lookupNetworkRecipient: build.mutation<
      LookupNetworkRecipientApiResponse,
      LookupNetworkRecipientApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/network/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    quoteNetworkTransfer: build.mutation<
      QuoteNetworkTransferApiResponse,
      QuoteNetworkTransferApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/network/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listNetworkTransfers: build.query<
      ListNetworkTransfersApiResponse,
      ListNetworkTransfersApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/network/transfers`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          kind: queryArg.kind,
          direction: queryArg.direction,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    createNetworkTransfer: build.mutation<
      CreateNetworkTransferApiResponse,
      CreateNetworkTransferApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/network/transfers`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getNetworkTransfer: build.query<
      GetNetworkTransferApiResponse,
      GetNetworkTransferApiArg
    >({
      query: (queryArg) => ({ url: `/v1/network/transfers/${queryArg.id}` }),
    }),
    getNetworkConsent: build.query<
      GetNetworkConsentApiResponse,
      GetNetworkConsentApiArg
    >({
      query: () => ({ url: `/v1/network/consent` }),
    }),
    setNetworkConsent: build.mutation<
      SetNetworkConsentApiResponse,
      SetNetworkConsentApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/network/consent`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    listInsuranceRenewals: build.query<
      ListInsuranceRenewalsApiResponse,
      ListInsuranceRenewalsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/insurance/renewals/search`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    fetchLicPolicy: build.mutation<
      FetchLicPolicyApiResponse,
      FetchLicPolicyApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/insurance/lic/fetch`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    quoteLicPremium: build.mutation<
      QuoteLicPremiumApiResponse,
      QuoteLicPremiumApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/insurance/lic/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listLicPayments: build.query<
      ListLicPaymentsApiResponse,
      ListLicPaymentsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/insurance/lic/payments`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          status: queryArg.status,
        },
      }),
    }),
    payLicPremium: build.mutation<
      PayLicPremiumApiResponse,
      PayLicPremiumApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/insurance/lic/payments`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getLicPayment: build.query<GetLicPaymentApiResponse, GetLicPaymentApiArg>({
      query: (queryArg) => ({
        url: `/v1/insurance/lic/payments/${queryArg.id}`,
      }),
    }),
    startOnboardingSession: build.mutation<
      StartOnboardingSessionApiResponse,
      StartOnboardingSessionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/sessions`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    startRekycSession: build.mutation<
      StartRekycSessionApiResponse,
      StartRekycSessionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/rekyc-sessions`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    resendOnboardingOtp: build.mutation<
      ResendOnboardingOtpApiResponse,
      ResendOnboardingOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/sessions/${queryArg.id}/otp/resend`,
        method: "POST",
      }),
    }),
    verifyOnboardingOtp: build.mutation<
      VerifyOnboardingOtpApiResponse,
      VerifyOnboardingOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/sessions/${queryArg.id}/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    logoutOnboardingApplicant: build.mutation<
      LogoutOnboardingApplicantApiResponse,
      LogoutOnboardingApplicantApiArg
    >({
      query: () => ({ url: `/v1/onboarding/logout`, method: "POST" }),
    }),
    getOnboardingApplication: build.query<
      GetOnboardingApplicationApiResponse,
      GetOnboardingApplicationApiArg
    >({
      query: () => ({ url: `/v1/onboarding/application` }),
    }),
    getOnboardingStatus: build.query<
      GetOnboardingStatusApiResponse,
      GetOnboardingStatusApiArg
    >({
      query: () => ({ url: `/v1/onboarding/application/status` }),
    }),
    saveOnboardingSection: build.mutation<
      SaveOnboardingSectionApiResponse,
      SaveOnboardingSectionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/sections/${queryArg.section}`,
        method: "PUT",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    startOnboardingEmailOtp: build.mutation<
      StartOnboardingEmailOtpApiResponse,
      StartOnboardingEmailOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/email-otp`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyOnboardingEmailOtp: build.mutation<
      VerifyOnboardingEmailOtpApiResponse,
      VerifyOnboardingEmailOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/email-otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    lookupOnboardingPincode: build.query<
      LookupOnboardingPincodeApiResponse,
      LookupOnboardingPincodeApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/lookups/pincodes/${queryArg.pincode}`,
      }),
    }),
    lookupOnboardingIfsc: build.query<
      LookupOnboardingIfscApiResponse,
      LookupOnboardingIfscApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/lookups/ifsc/${queryArg.ifsc}`,
      }),
    }),
    checkOnboardingPan: build.mutation<
      CheckOnboardingPanApiResponse,
      CheckOnboardingPanApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/pan-check`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    declareOnboardingPanName: build.mutation<
      DeclareOnboardingPanNameApiResponse,
      DeclareOnboardingPanNameApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/pan-declaration`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    startOnboardingAadhaarOtp: build.mutation<
      StartOnboardingAadhaarOtpApiResponse,
      StartOnboardingAadhaarOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/aadhaar-otp`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    resendOnboardingAadhaarOtp: build.mutation<
      ResendOnboardingAadhaarOtpApiResponse,
      ResendOnboardingAadhaarOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/aadhaar-otp/resend`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    verifyOnboardingAadhaarOtp: build.mutation<
      VerifyOnboardingAadhaarOtpApiResponse,
      VerifyOnboardingAadhaarOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/aadhaar-otp/verify`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    startOnboardingWallet: build.mutation<
      StartOnboardingWalletApiResponse,
      StartOnboardingWalletApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/wallet`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getOnboardingWallet: build.query<
      GetOnboardingWalletApiResponse,
      GetOnboardingWalletApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/wallet/${queryArg.attemptId}`,
      }),
    }),
    checkOnboardingGstin: build.mutation<
      CheckOnboardingGstinApiResponse,
      CheckOnboardingGstinApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/gstin-check`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    startOnboardingBankCheck: build.mutation<
      StartOnboardingBankCheckApiResponse,
      StartOnboardingBankCheckApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/bank-checks`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getOnboardingBankCheck: build.query<
      GetOnboardingBankCheckApiResponse,
      GetOnboardingBankCheckApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/bank-checks/${queryArg.attemptId}`,
      }),
    }),
    acceptOnboardingBankMismatch: build.mutation<
      AcceptOnboardingBankMismatchApiResponse,
      AcceptOnboardingBankMismatchApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/bank-mismatch-consent`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    runOnboardingBankOcr: build.mutation<
      RunOnboardingBankOcrApiResponse,
      RunOnboardingBankOcrApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/bank-ocr`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    consentOnboardingAgreement: build.mutation<
      ConsentOnboardingAgreementApiResponse,
      ConsentOnboardingAgreementApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/agreement-consent`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    generateOnboardingAgreement: build.mutation<
      GenerateOnboardingAgreementApiResponse,
      GenerateOnboardingAgreementApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/agreement`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    downloadOnboardingAgreement: build.query<
      DownloadOnboardingAgreementApiResponse,
      DownloadOnboardingAgreementApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/agreement/${queryArg.documentId}`,
      }),
    }),
    startOnboardingEsign: build.mutation<
      StartOnboardingEsignApiResponse,
      StartOnboardingEsignApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/esign`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getOnboardingEsign: build.query<
      GetOnboardingEsignApiResponse,
      GetOnboardingEsignApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/esign/${queryArg.attemptId}`,
      }),
    }),
    uploadOnboardingDocument: build.mutation<
      UploadOnboardingDocumentApiResponse,
      UploadOnboardingDocumentApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/documents`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
        params: {
          type: queryArg["type"],
          expectedVersion: queryArg.expectedVersion,
        },
      }),
    }),
    downloadOnboardingDocument: build.query<
      DownloadOnboardingDocumentApiResponse,
      DownloadOnboardingDocumentApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/documents/${queryArg.documentId}`,
      }),
    }),
    submitOnboardingApplication: build.mutation<
      SubmitOnboardingApplicationApiResponse,
      SubmitOnboardingApplicationApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding/application/submit`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getCreditAccounts: build.query<
      GetCreditAccountsApiResponse,
      GetCreditAccountsApiArg
    >({
      query: () => ({ url: `/v1/credit/accounts` }),
    }),
    listCreditDepositBanks: build.query<
      ListCreditDepositBanksApiResponse,
      ListCreditDepositBanksApiArg
    >({
      query: () => ({ url: `/v1/credit/deposit-banks` }),
    }),
    listCreditDepositBranches: build.query<
      ListCreditDepositBranchesApiResponse,
      ListCreditDepositBranchesApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/credit/deposit-banks/${queryArg.id}/branches`,
        params: {
          search: queryArg.search,
          offset: queryArg.offset,
        },
      }),
    }),
    uploadCreditSlip: build.mutation<
      UploadCreditSlipApiResponse,
      UploadCreditSlipApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/credit/slips`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    createCreditRequest: build.mutation<
      CreateCreditRequestApiResponse,
      CreateCreditRequestApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/credit/requests`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    listCreditRequests: build.query<
      ListCreditRequestsApiResponse,
      ListCreditRequestsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/credit/requests`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          state: queryArg.state,
          cursor: queryArg.cursor,
        },
      }),
    }),
    getCreditRequest: build.query<
      GetCreditRequestApiResponse,
      GetCreditRequestApiArg
    >({
      query: (queryArg) => ({ url: `/v1/credit/requests/${queryArg.id}` }),
    }),
    cancelCreditRequest: build.mutation<
      CancelCreditRequestApiResponse,
      CancelCreditRequestApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/credit/requests/${queryArg.id}/cancel`,
        method: "POST",
      }),
    }),
    getHome: build.query<GetHomeApiResponse, GetHomeApiArg>({
      query: () => ({ url: `/v1/home` }),
    }),
    getDashboardSummary: build.query<
      GetDashboardSummaryApiResponse,
      GetDashboardSummaryApiArg
    >({
      query: () => ({ url: `/v1/dashboard/summary` }),
    }),
    getProfile: build.query<GetProfileApiResponse, GetProfileApiArg>({
      query: () => ({ url: `/v1/profile` }),
    }),
    listDownloads: build.query<ListDownloadsApiResponse, ListDownloadsApiArg>({
      query: () => ({ url: `/v1/downloads` }),
    }),
    getProfileDetails: build.query<
      GetProfileDetailsApiResponse,
      GetProfileDetailsApiArg
    >({
      query: () => ({ url: `/v1/me/profile/details` }),
    }),
    updateProfileDetails: build.mutation<
      UpdateProfileDetailsApiResponse,
      UpdateProfileDetailsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/me/profile/details`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    lookupPostalCode: build.query<
      LookupPostalCodeApiResponse,
      LookupPostalCodeApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/me/profile/postal/${queryArg.pinCode}`,
      }),
    }),
    getIibfCertificate: build.query<
      GetIibfCertificateApiResponse,
      GetIibfCertificateApiArg
    >({
      query: () => ({ url: `/v1/me/profile/iibf` }),
    }),
    uploadIibfCertificate: build.mutation<
      UploadIibfCertificateApiResponse,
      UploadIibfCertificateApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/me/profile/iibf`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getProfileReferrals: build.query<
      GetProfileReferralsApiResponse,
      GetProfileReferralsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/me/profile/referrals`,
        params: {
          page: queryArg.page,
        },
      }),
    }),
    getProfileTerms: build.query<
      GetProfileTermsApiResponse,
      GetProfileTermsApiArg
    >({
      query: () => ({ url: `/v1/me/profile/terms` }),
    }),
    acceptProfileTerms: build.mutation<
      AcceptProfileTermsApiResponse,
      AcceptProfileTermsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/me/profile/terms`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as api };
export type GetHealthzApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type GetHealthzApiArg = void;
export type GetReadyzApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type GetReadyzApiArg = void;
export type IssueCaptchaApiResponse = /** status 200 Default Response */ {
  id: string;
  challenge: string;
  expiresIn: number;
};
export type IssueCaptchaApiArg = void;
export type LoginApiResponse = /** status 200 Default Response */ {
  state: "active";
};
export type LoginApiArg = {
  body: {
    mobile: string;
    password: string;
    captcha: {
      id: string;
      answer: string;
    };
    deviceId?: string;
  };
};
export type GetMeApiResponse = /** status 200 Default Response */ {
  id: string;
  mobile: string;
  name: string;
  role: string;
  entitlements: {
    serviceCode: string;
    enabled: boolean;
  }[];
  required: ("password_change" | "pin_setup" | "tpin_setup")[];
  moneyBlockedUntil: string | null;
};
export type GetMeApiArg = void;
export type LogoutApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type LogoutApiArg = {
  body: {
    deviceId?: string;
  } | null;
};
export type GetPendingFactorApiResponse = /** status 200 Default Response */ {
  methods: ("otp" | "pin")[];
};
export type GetPendingFactorApiArg = void;
export type IssueFactorOtpApiResponse = /** status 200 Default Response */ {
  id: string;
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
};
export type IssueFactorOtpApiArg = void;
export type VerifyFactorOtpApiResponse = /** status 200 Default Response */ {
  state: "active";
};
export type VerifyFactorOtpApiArg = {
  body: {
    code: string;
    id: string;
  };
};
export type VerifyFactorPinApiResponse = /** status 200 Default Response */ {
  state: "active";
};
export type VerifyFactorPinApiArg = {
  body: {
    code: string;
  };
};
export type SetupPinApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type SetupPinApiArg = {
  body: {
    pin: string;
  };
};
export type SetupTpinApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type SetupTpinApiArg = {
  body: {
    tpin: string;
  };
};
export type ChangePasswordApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type ChangePasswordApiArg = {
  body: {
    currentPassword: string;
    newPassword: string;
  };
};
export type ChangePinApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type ChangePinApiArg = {
  body: {
    currentPin: string;
    newPin: string;
  };
};
export type IssueTpinChangeOtpApiResponse = /** status 200 Default Response */ {
  id: string;
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
};
export type IssueTpinChangeOtpApiArg = void;
export type ChangeTpinApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type ChangeTpinApiArg = {
  body: {
    id: string;
    code: string;
    newTpin: string;
  };
};
export type RecoverPasswordApiResponse = /** status 200 Default Response */ {
  id: string;
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
};
export type RecoverPasswordApiArg = {
  body: {
    mobile: string;
    captcha: {
      id: string;
      answer: string;
    };
  };
};
export type VerifyRecoveryPasswordApiResponse =
  /** status 200 Default Response */ {
    resetToken: string;
    expiresIn: number;
  };
export type VerifyRecoveryPasswordApiArg = {
  body: {
    mobile: string;
    id: string;
    code: string;
  };
};
export type ResetPasswordApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type ResetPasswordApiArg = {
  body: {
    resetToken: string;
    currentPin: string;
    proof:
      | {
          type: "pan";
          value: string;
        }
      | {
          type: "dob";
          value: string;
        };
    newPassword: string;
  };
};
export type RecoverPinApiResponse = /** status 200 Default Response */ {
  id: string;
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
};
export type RecoverPinApiArg = void;
export type VerifyRecoveryPinApiResponse = /** status 200 Default Response */ {
  resetToken: string;
  expiresIn: number;
};
export type VerifyRecoveryPinApiArg = {
  body: {
    id: string;
    code: string;
  };
};
export type ResetPinApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type ResetPinApiArg = {
  body: {
    resetToken: string;
    proof:
      | {
          type: "tpin";
          value: string;
        }
      | {
          type: "pan";
          value: string;
        }
      | {
          type: "dob";
          value: string;
        };
    newPin: string;
  };
};
export type ListLoginHistoryApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    at: string;
    device: string;
    ipMasked: string | null;
    result:
      | "success"
      | "wrong_password"
      | "locked"
      | "two_factor_failed"
      | "signed_out"
      | "other_sessions_revoked"
      | "all_sessions_revoked";
    current: boolean;
  }[];
};
export type ListLoginHistoryApiArg = void;
export type ListActiveSessionsApiResponse = /** status 200 Default Response */ {
  items: {
    createdAt: string;
    lastSeen: string;
    device: string;
    current: boolean;
  }[];
};
export type ListActiveSessionsApiArg = void;
export type RevokeSessionsApiResponse = /** status 200 Default Response */ {
  revoked: number;
};
export type RevokeSessionsApiArg = {
  body: {
    scope: "others" | "all";
    tpin: string;
  };
};
export type RegisterPushTokenApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type RegisterPushTokenApiArg = {
  body: {
    deviceId: string;
    token: string;
    platform: "web" | "android" | "ios";
  };
};
export type DeletePushTokenApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type DeletePushTokenApiArg = {
  body: {
    deviceId: string;
  };
};
export type ListSupportTicketsApiResponse = /** status 200 Default Response */ {
  items: {
    reference: string;
    subject: string;
    status: "open" | "in_review" | "resolved";
    reply: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  hasMore: boolean;
};
export type ListSupportTicketsApiArg = {
  page?: number;
};
export type CreateSupportTicketApiResponse =
  /** status 201 Default Response */ {
    reference: string;
    subject: string;
    status: "open" | "in_review" | "resolved";
    reply: string | null;
    createdAt: string;
    updatedAt: string;
  };
export type CreateSupportTicketApiArg = {
  body: {
    subject: string;
    description: string;
  };
};
export type CreateTransactionApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
      amount: number;
      state: "pending" | "success" | "failed" | "reversed";
      reason: {
        code:
          | "INSUFFICIENT_BALANCE"
          | "LIMIT_EXCEEDED"
          | "PARTNER_DECLINED"
          | "PARTNER_TIMEOUT"
          | "PARTNER_REVERSED"
          | "DEADLINE_EXCEEDED"
          | "UTR_NOT_FOUND"
          | "AMOUNT_MISMATCH"
          | "DUPLICATE_UTR"
          | "CANCELLED"
          | "CORE_REJECTED"
          | "CORE_UNAVAILABLE";
      } | null;
      partnerRef: string | null;
      createdAt: string;
      updatedAt: string;
      completedAt: string | null;
      reversedAt: string | null;
    }
  | /** status 201 Default Response */ {
      id: string;
      service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
      amount: number;
      state: "pending" | "success" | "failed" | "reversed";
      reason: {
        code:
          | "INSUFFICIENT_BALANCE"
          | "LIMIT_EXCEEDED"
          | "PARTNER_DECLINED"
          | "PARTNER_TIMEOUT"
          | "PARTNER_REVERSED"
          | "DEADLINE_EXCEEDED"
          | "UTR_NOT_FOUND"
          | "AMOUNT_MISMATCH"
          | "DUPLICATE_UTR"
          | "CANCELLED"
          | "CORE_REJECTED"
          | "CORE_UNAVAILABLE";
      } | null;
      partnerRef: string | null;
      createdAt: string;
      updatedAt: string;
      completedAt: string | null;
      reversedAt: string | null;
    };
export type CreateTransactionApiArg = {
  "idempotency-key": string;
  traceparent?: string;
  body: {
    service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
    /** Positive paise, or zero for AePS enquiries. Maximum 100,000,000 paise except settlement payouts, which include quoted fees and GST. */
    amount: number;
    details: {
      [key: string]: any;
    };
    tpin?: string;
  };
};
export type ListTransactionsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
    amount: number;
    state: "pending" | "success" | "failed" | "reversed";
    reason: {
      code:
        | "INSUFFICIENT_BALANCE"
        | "LIMIT_EXCEEDED"
        | "PARTNER_DECLINED"
        | "PARTNER_TIMEOUT"
        | "PARTNER_REVERSED"
        | "DEADLINE_EXCEEDED"
        | "UTR_NOT_FOUND"
        | "AMOUNT_MISMATCH"
        | "DUPLICATE_UTR"
        | "CANCELLED"
        | "CORE_REJECTED"
        | "CORE_UNAVAILABLE";
    } | null;
    partnerRef: string | null;
    createdAt: string;
    updatedAt: string;
    completedAt: string | null;
    reversedAt: string | null;
  }[];
  nextCursor: string | null;
};
export type ListTransactionsApiArg = {
  from: string;
  to: string;
  cursor?: string;
  service?: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
  state?: "pending" | "success" | "failed" | "reversed";
};
export type StreamTransactionsApiResponse = unknown;
export type StreamTransactionsApiArg = void;
export type GetTransactionApiResponse = /** status 200 Default Response */ {
  id: string;
  service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
  amount: number;
  state: "pending" | "success" | "failed" | "reversed";
  reason: {
    code:
      | "INSUFFICIENT_BALANCE"
      | "LIMIT_EXCEEDED"
      | "PARTNER_DECLINED"
      | "PARTNER_TIMEOUT"
      | "PARTNER_REVERSED"
      | "DEADLINE_EXCEEDED"
      | "UTR_NOT_FOUND"
      | "AMOUNT_MISMATCH"
      | "DUPLICATE_UTR"
      | "CANCELLED"
      | "CORE_REJECTED"
      | "CORE_UNAVAILABLE";
  } | null;
  partnerRef: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  reversedAt: string | null;
  receipt?: {
    kind: "prepaid" | "postpaid" | "dth";
    operatorName: string;
    circleName?: string;
    number: string;
    amount: number;
    operatorRef: string;
    completedAt: string;
  };
  bbpsReceipt?: {
    bbpsRef: string;
    approvalRef?: string;
    billerName: string;
    category: string;
    params: {
      [key: string]: string;
    };
    customerName?: string;
    billNumber?: string;
    amount: number;
    completedAt: string;
  };
  dmtReceipt?: {
    bankRef: string;
    utr?: string;
    verificationRef?: string;
    kind: "verify" | "transfer";
    senderMobile: string;
    beneficiaryName: string;
    bankName: string;
    accountNumber: string;
    ifsc: string;
    mode?: "imps" | "neft";
    amount: number;
    fee: number;
    completedAt: string;
  };
  aepsReceipt?: {
    rrn: string;
    bankName: string;
    aadhaarMasked: string;
    balance?: number;
    miniStatement?: {
      date: string;
      narration: string;
      direction: "credit" | "debit";
      amount: number;
    }[];
    kind: "withdrawal" | "aadhaar_pay" | "balance" | "mini_statement";
    customerMobile: string;
    amount: number;
    completedAt: string;
  };
  settlementReceipt?: {
    amount: number;
    fee: number;
    gst: number;
    total: number;
    kind: "verify" | "payout";
    accountId?: string;
    accountNumber: string;
    ifsc: string;
    bankName: string;
    holderName: string;
    mode?: "imps" | "neft";
    bankRef: string;
    utr?: string;
    verifiedName?: string;
    verificationRef?: string;
    completedAt: string;
  };
  relatedRefundId?: string | null;
  relatedRefundReference?: string | null;
};
export type GetTransactionApiArg = {
  id: string;
};
export type ListReportApiResponse = /** status 200 Default Response */ {
  service:
    | "recharge"
    | "bbps"
    | "bc"
    | "settlement"
    | "aeps"
    | "upi"
    | "pg"
    | "insurance"
    | "cms"
    | "network"
    | "credit";
  items: {
    id: string;
    service:
      | "recharge"
      | "bbps"
      | "bc"
      | "settlement"
      | "aeps"
      | "upi"
      | "pg"
      | "insurance"
      | "cms"
      | "network"
      | "credit";
    /** Stored recharge, money transfer, AePS, PG or network kind */
    kind?:
      | (
          | "prepaid"
          | "postpaid"
          | "dth"
          | "transfer"
          | "verify"
          | "payout"
          | "withdrawal"
          | "aadhaar_pay"
          | "balance"
          | "mini_statement"
          | "card"
          | "net_banking"
          | "credit"
          | "inter_network"
        )
      | null;
    createdAt: string;
    completedAt: string | null;
    /** Amount in paise, excluding the fee for money transfers */
    amount: number;
    /** Transaction, gateway or transfer fee in paise */
    fee?: number | null;
    /** Settlement GST in paise */
    gst?: number | null;
    /** Total in paise, including any fee */
    total: number;
    /** PG net settlement amount in paise */
    settlementAmount?: number | null;
    /** UPI cash withdrawal commission in paise */
    commission?: number | null;
    /** UPI wallet credit in paise */
    walletCredit?: number | null;
    state: "pending" | "success" | "failed" | "reversed";
    reasonCode: string | null;
    /** Partner, bank, gateway, provider or operator reference. Null for credit and network. */
    reference: string | null;
    /** Recharge operator */
    operator?: string | null;
    /** Recharge circle */
    circle?: string | null;
    /** Full recharge number. Older receipts without a stored full number show only the last four characters. */
    number?: string | null;
    /** BBPS or CMS biller */
    biller?: string | null;
    /** BBPS biller category */
    category?: string | null;
    /** BBPS customer name */
    customerName?: string | null;
    /** BBPS bill number */
    billNumber?: string | null;
    /** Insurance LIC policy number */
    policyNumber?: string | null;
    /** First full BBPS biller parameter or CMS customer reference. Older BBPS receipts without full parameters show the first masked value. */
    account?: string | null;
    /** Full money transfer sender mobile number */
    senderMobile?: string | null;
    /** Money transfer sender name, if captured */
    senderName?: string | null;
    /** Money transfer beneficiary name */
    beneficiaryName?: string | null;
    /** Settlement account holder name */
    holderName?: string | null;
    /** Money transfer or AePS bank */
    bankName?: string | null;
    /** Full beneficiary account number or masked PG destination */
    accountNumber?: string | null;
    /** Beneficiary bank IFSC */
    ifsc?: string | null;
    /** Money transfer or credit deposit mode */
    mode?: ("neft" | "rtgs" | "imps" | "cash") | null;
    /** AePS bank IIN */
    iin?: string | null;
    /** Full AePS or UPI customer mobile number */
    customerMobile?: string | null;
    /** Credit account bank name and last four digits */
    companyAccount?: string | null;
    /** Full credit deposit, settlement payout or UPI reference (UTR) */
    utr?: string | null;
    depositDate?: string | null;
    decidedAt?: string | null;
    /** PG card type */
    cardType?: ("debit" | "credit") | null;
    /** PG card network */
    cardNetwork?: string | null;
    /** Network transfer direction */
    transferDirection?: ("sent" | "received") | null;
    /** Network transfer counterparty ID */
    counterpartyId?: string | null;
    /** Network transfer counterparty name */
    counterpartyName?: string | null;
    /** Full network transfer counterparty mobile number */
    counterpartyMobile?: string | null;
    /** Network transfer remarks */
    remarks?: string | null;
  }[];
  nextCursor: string | null;
  counts: {
    pending: number;
    success: number;
    failed: number;
    reversed: number;
  };
  filters?: {
    key:
      | "kind"
      | "category"
      | "mode"
      | "transferDirection"
      | "cardType"
      | "cardNetwork";
    label: string;
    options: {
      value: string;
      label: string;
    }[];
  }[];
};
export type ListReportApiArg = {
  service:
    | "recharge"
    | "bbps"
    | "bc"
    | "settlement"
    | "aeps"
    | "upi"
    | "pg"
    | "insurance"
    | "cms"
    | "network"
    | "credit";
  /** First IST day, inclusive */
  from: string;
  /** Last IST day, inclusive. Up to 31 days including both endpoints. */
  to: string;
  state?: "pending" | "success" | "failed" | "reversed";
  kind?:
    | "prepaid"
    | "postpaid"
    | "dth"
    | "transfer"
    | "verify"
    | "payout"
    | "withdrawal"
    | "aadhaar_pay"
    | "balance"
    | "mini_statement"
    | "card"
    | "net_banking"
    | "credit"
    | "inter_network";
  category?: string;
  mode?: "neft" | "rtgs" | "imps" | "cash";
  transferDirection?: "sent" | "received";
  cardType?: "debit" | "credit";
  cardNetwork?: string;
  /** Case-insensitive transaction ID, partner reference, bill number or UTR search. Sealed verification references with a lookup hash require an exact match. */
  search?: string;
  sort?: "date" | "amount" | "status";
  direction?: "asc" | "desc";
  /** Opaque cursor from the previous page */
  cursor?: string;
  limit?: 10 | 25 | 50;
};
export type ListRefundsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
    status: "pending" | "refunded" | "reversed" | "released";
    amount: number;
    requestedAt: string;
  }[];
  nextCursor: string | null;
};
export type ListRefundsApiArg = {
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
  status?: "pending" | "refunded" | "reversed" | "released";
  cursor?: string;
  limit?: number;
  service?: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
};
export type GetRefundApiResponse = /** status 200 Default Response */ {
  id: string;
  service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
  status: "pending" | "refunded" | "reversed" | "released";
  amount: number;
  requestedAt: string;
  originalTransaction: {
    id: string;
    amount: number;
    state: "pending" | "success" | "failed" | "reversed";
    createdAt: string;
  };
  reason: string;
  refundReference: string | null;
  creditedAt: string | null;
};
export type GetRefundApiArg = {
  id: string;
};
export type GetCommissionPlanApiResponse = /** status 200 Default Response */ {
  items: {
    service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
    label: string;
    slabs: {
      minAmount: number;
      maxAmount: number | null;
      kind: "commission" | "charge";
      rate:
        | {
            type: "flat";
            amount: number;
          }
        | {
            type: "percent";
            basisPoints: number;
            baseAmount?: number;
            maxAmount?: number;
          };
      gstNote: string | null;
      tdsNote: string | null;
    }[];
  }[];
};
export type GetCommissionPlanApiArg = void;
export type GetCommissionEarningsApiResponse =
  /** status 200 Default Response */ {
    /** Calendar date in Asia/Kolkata (IST) */
    from: string;
    /** Calendar date in Asia/Kolkata (IST) */
    to: string;
    earned: number;
    items: {
      service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
      earned: number;
      transactionCount: number;
    }[];
  };
export type GetCommissionEarningsApiArg = {
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
};
export type GetWalletApiResponse = /** status 200 Default Response */ {
  currency: "INR";
  balance: number;
  held: number;
  available: number;
  asOf: string;
};
export type GetWalletApiArg = void;
export type GetWalletStatementApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    direction: "credit" | "debit";
    amount: number;
    balanceAfter: number;
    narration: string;
    at: string;
    transactionReference: string | null;
    service: ("recharge" | "bbps" | "bc" | "settlement" | "aeps") | null;
  }[];
  nextCursor: string | null;
};
export type GetWalletStatementApiArg = {
  from: string;
  to: string;
  cursor?: string;
  limit?: number;
  sort?: "date" | "amount";
  direction?: "asc" | "desc";
};
export type ListRechargeOperatorsApiResponse =
  /** status 200 Default Response */ {
    items: {
      code: string;
      name: string;
      kind: "prepaid" | "postpaid" | "dth";
    }[];
  };
export type ListRechargeOperatorsApiArg = {
  kind: "prepaid" | "postpaid" | "dth";
};
export type ListRechargeCirclesApiResponse =
  /** status 200 Default Response */ {
    items: {
      code: string;
      name: string;
    }[];
  };
export type ListRechargeCirclesApiArg = void;
export type LookupRechargeNumberApiResponse =
  /** status 200 Default Response */ {
    operatorCode: string;
    circleCode: string;
  };
export type LookupRechargeNumberApiArg = {
  body: {
    number: string;
  };
};
export type ListRechargePlansApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    category: string;
    amount: number;
    validity: string;
    description: string;
  }[];
  version: string;
};
export type ListRechargePlansApiArg = {
  operatorCode: string;
  circleCode: string;
};
export type ListBbpsCategoriesApiResponse = /** status 200 Default Response */ {
  items: {
    code: string;
    name: string;
  }[];
};
export type ListBbpsCategoriesApiArg = void;
export type ListBbpsBillersApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    name: string;
    category: string;
    fetchRequired: boolean;
    amountRule: "exact" | "partial" | "any";
    params: {
      name: string;
      label: string;
      regex: string;
      required: boolean;
      maxLength: number;
    }[];
  }[];
  nextCursor: string | null;
};
export type ListBbpsBillersApiArg = {
  category?: string;
  q?: string;
  cursor?: string;
};
export type FetchBbpsBillApiResponse = /** status 200 Default Response */ {
  fetchRef: string;
  customerName?: string;
  billNumber?: string;
  billDate?: string;
  dueDate?: string;
  amount: number;
  minAmount?: number;
  maxAmount?: number;
  expiresAt: string;
};
export type FetchBbpsBillApiArg = {
  body: {
    billerId: string;
    params: {
      [key: string]: string;
    };
  };
};
export type GetDmtSenderApiResponse = /** status 200 Default Response */ {
  mobile: string;
  name: string;
  status: "otp_pending" | "active";
  kyc: "none" | "verified";
  aadhaarMasked: string | null;
  limits: {
    monthly: number;
    used: number;
    available: number;
  };
};
export type GetDmtSenderApiArg = {
  body: {
    mobile: string;
  };
};
export type RegisterDmtSenderApiResponse = /** status 201 Default Response */ {
  otpRef: string;
};
export type RegisterDmtSenderApiArg = {
  body: {
    mobile: string;
    name: string;
  };
};
export type VerifyDmtSenderApiResponse = /** status 200 Default Response */ {
  mobile: string;
  name: string;
  status: "otp_pending" | "active";
  kyc: "none" | "verified";
  aadhaarMasked: string | null;
  limits: {
    monthly: number;
    used: number;
    available: number;
  };
};
export type VerifyDmtSenderApiArg = {
  body: {
    otpRef: string;
    otp: string;
    mobile: string;
  };
};
export type StartDmtKycOtpApiResponse = /** status 200 Default Response */ {
  kycRef: string;
};
export type StartDmtKycOtpApiArg = {
  body: {
    aadhaar: string;
    consent: true;
    mobile: string;
  };
};
export type VerifyDmtKycOtpApiResponse = /** status 200 Default Response */ {
  mobile: string;
  name: string;
  status: "otp_pending" | "active";
  kyc: "none" | "verified";
  aadhaarMasked: string | null;
  limits: {
    monthly: number;
    used: number;
    available: number;
  };
};
export type VerifyDmtKycOtpApiArg = {
  body: {
    kycRef: string;
    otp: string;
    mobile: string;
  };
};
export type SubmitDmtKycBiometricApiResponse =
  /** status 200 Default Response */ {
    mobile: string;
    name: string;
    status: "otp_pending" | "active";
    kyc: "none" | "verified";
    aadhaarMasked: string | null;
    limits: {
      monthly: number;
      used: number;
      available: number;
    };
  };
export type SubmitDmtKycBiometricApiArg = {
  body: {
    aadhaar: string;
    consent: true;
    pidData: string;
    deviceInfo: {
      dpId: string;
      rdsId: string;
      mi: string;
      dc: string;
    };
    mobile: string;
  };
};
export type ListDmtBeneficiariesApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      name: string;
      bankName: string;
      ifsc: string;
      accountMasked: string;
      verified: boolean;
      verifiedName: string | null;
      accountNumber?: string;
    }[];
  };
export type ListDmtBeneficiariesApiArg = {
  body: {
    mobile: string;
  };
};
export type AddDmtBeneficiaryApiResponse = /** status 201 Default Response */ {
  id: string;
  name: string;
  bankName: string;
  ifsc: string;
  accountMasked: string;
  verified: boolean;
  verifiedName: string | null;
};
export type AddDmtBeneficiaryApiArg = {
  body: {
    name: string;
    accountNumber: string;
    ifsc: string;
    verificationRef?: string;
    mobile: string;
  };
};
export type DeleteDmtBeneficiaryApiResponse =
  /** status 204 Default Response */ null | null;
export type DeleteDmtBeneficiaryApiArg = {
  id: string;
};
export type LookupDmtIfscApiResponse = /** status 200 Default Response */ {
  ifsc: string;
  bank: string;
  branch: string;
};
export type LookupDmtIfscApiArg = {
  ifsc: string;
};
export type QuoteDmtApiResponse = /** status 200 Default Response */ {
  quoteRef: string;
  amount: number;
  fee: number;
  total: number;
  expiresAt: string;
};
export type QuoteDmtApiArg = {
  body:
    | {
        kind: "verify";
        senderMobile: string;
      }
    | {
        kind: "transfer";
        senderMobile: string;
        amount: number;
        mode: "imps" | "neft";
      };
};
export type ListSettlementAccountsApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      bankName: string;
      ifsc: string;
      accountMasked: string;
      holderName: string;
      status: "active" | "deleted";
      addedAt: string;
      payoutAllowedAt: string;
      deletedAt: string | null;
      accountNumber: string;
    }[];
    limits: {
      minPaise: number;
      impsMaxPaise: number;
      neftMaxPaise: number;
      dailyMaxPaise: number;
      dailyUsedPaise: number;
      maxAccounts: 3;
    };
  };
export type ListSettlementAccountsApiArg = void;
export type AddSettlementAccountApiResponse =
  /** status 201 Default Response */ {
    id: string;
    bankName: string;
    ifsc: string;
    accountMasked: string;
    holderName: string;
    status: "active" | "deleted";
    addedAt: string;
    payoutAllowedAt: string;
    deletedAt: string | null;
    accountNumber: string;
  };
export type AddSettlementAccountApiArg = {
  body: {
    accountNumber: string;
    ifsc: string;
    verificationRef: string;
  };
};
export type DeleteSettlementAccountApiResponse =
  /** status 204 Default Response */ null | null;
export type DeleteSettlementAccountApiArg = {
  id: string;
  "idempotency-key": string;
  body: {
    tpin?: string;
  };
};
export type QuoteSettlementApiResponse = /** status 200 Default Response */ {
  quoteRef: string;
  amount: number;
  fee: number;
  gst: number;
  total: number;
  expiresAt: string;
};
export type QuoteSettlementApiArg = {
  body:
    | {
        kind: "verify";
      }
    | {
        kind: "payout";
        accountId: string;
        mode: "imps" | "neft";
        amount: number;
      };
};
export type LookupSettlementIfscApiResponse =
  /** status 200 Default Response */ {
    ifsc: string;
    bank: string;
    branch: string;
  };
export type LookupSettlementIfscApiArg = {
  ifsc: string;
};
export type ListAepsBanksApiResponse = /** status 200 Default Response */ {
  items: {
    iin: string;
    name: string;
  }[];
  recent: {
    iin: string;
    name: string;
  }[];
};
export type ListAepsBanksApiArg = void;
export type GetAepsAuthenticationApiResponse =
  | /** status 200 Default Response */ {
      validUntil: string;
      authenticated: true;
    }
  | {
      authenticated: false;
      validUntil: null | null;
    };
export type GetAepsAuthenticationApiArg = void;
export type AuthenticateAepsAgentApiResponse =
  /** status 200 Default Response */ {
    validUntil: string;
  };
export type AuthenticateAepsAgentApiArg = {
  body: {
    pidData: string;
    deviceInfo: {
      dpId: string;
      rdsId: string;
      mi: string;
      dc: string;
    };
  };
};
export type ListDeviceCatalogueApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      name: string;
      kind: "rd" | "matm";
      price: number;
      deposit: number;
      subscription: {
        name: string;
        durationMonths: number;
        price: number;
      } | null;
      gst: number;
      total: number;
      available: boolean;
    }[];
  };
export type ListDeviceCatalogueApiArg = void;
export type ListDeviceBookingsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    model: {
      id: string;
      name: string;
      kind: "rd" | "matm";
      price: number;
      deposit: number;
      subscription: {
        name: string;
        durationMonths: number;
        price: number;
      } | null;
      gst: number;
      total: number;
      available: boolean;
    };
    quantity: number;
    total: number;
    status:
      | "pending"
      | "failed"
      | "booked"
      | "dispatched"
      | "delivered"
      | "cancelled"
      | "refunded";
    createdAt: string;
    courier: string | null;
    trackingNumber: string | null;
    dispatchedAt: string | null;
    deliveredAt: string | null;
    payment: {
      id: string;
      state: "pending" | "success" | "failed" | "reversed";
      reason: {
        code:
          | "INSUFFICIENT_BALANCE"
          | "LIMIT_EXCEEDED"
          | "PARTNER_DECLINED"
          | "PARTNER_TIMEOUT"
          | "PARTNER_REVERSED"
          | "DEADLINE_EXCEEDED"
          | "UTR_NOT_FOUND"
          | "AMOUNT_MISMATCH"
          | "DUPLICATE_UTR"
          | "CANCELLED";
        message: string;
      } | null;
    };
  }[];
  nextCursor: string | null;
};
export type ListDeviceBookingsApiArg = {
  cursor?: string;
  limit?: number;
};
export type CreateDeviceBookingApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      model: {
        id: string;
        name: string;
        kind: "rd" | "matm";
        price: number;
        deposit: number;
        subscription: {
          name: string;
          durationMonths: number;
          price: number;
        } | null;
        gst: number;
        total: number;
        available: boolean;
      };
      quantity: number;
      total: number;
      status:
        | "pending"
        | "failed"
        | "booked"
        | "dispatched"
        | "delivered"
        | "cancelled"
        | "refunded";
      createdAt: string;
      courier: string | null;
      trackingNumber: string | null;
      dispatchedAt: string | null;
      deliveredAt: string | null;
      payment: {
        id: string;
        state: "pending" | "success" | "failed" | "reversed";
        reason: {
          code:
            | "INSUFFICIENT_BALANCE"
            | "LIMIT_EXCEEDED"
            | "PARTNER_DECLINED"
            | "PARTNER_TIMEOUT"
            | "PARTNER_REVERSED"
            | "DEADLINE_EXCEEDED"
            | "UTR_NOT_FOUND"
            | "AMOUNT_MISMATCH"
            | "DUPLICATE_UTR"
            | "CANCELLED";
          message: string;
        } | null;
      };
      address: {
        recipient: string;
        line1: string;
        line2?: string;
        city: string;
        state: string;
        postalCode: string;
      };
      events: {
        status:
          | "pending"
          | "failed"
          | "booked"
          | "dispatched"
          | "delivered"
          | "cancelled"
          | "refunded";
        at: string;
      }[];
    }
  | /** status 201 Default Response */ {
      id: string;
      model: {
        id: string;
        name: string;
        kind: "rd" | "matm";
        price: number;
        deposit: number;
        subscription: {
          name: string;
          durationMonths: number;
          price: number;
        } | null;
        gst: number;
        total: number;
        available: boolean;
      };
      quantity: number;
      total: number;
      status:
        | "pending"
        | "failed"
        | "booked"
        | "dispatched"
        | "delivered"
        | "cancelled"
        | "refunded";
      createdAt: string;
      courier: string | null;
      trackingNumber: string | null;
      dispatchedAt: string | null;
      deliveredAt: string | null;
      payment: {
        id: string;
        state: "pending" | "success" | "failed" | "reversed";
        reason: {
          code:
            | "INSUFFICIENT_BALANCE"
            | "LIMIT_EXCEEDED"
            | "PARTNER_DECLINED"
            | "PARTNER_TIMEOUT"
            | "PARTNER_REVERSED"
            | "DEADLINE_EXCEEDED"
            | "UTR_NOT_FOUND"
            | "AMOUNT_MISMATCH"
            | "DUPLICATE_UTR"
            | "CANCELLED";
          message: string;
        } | null;
      };
      address: {
        recipient: string;
        line1: string;
        line2?: string;
        city: string;
        state: string;
        postalCode: string;
      };
      events: {
        status:
          | "pending"
          | "failed"
          | "booked"
          | "dispatched"
          | "delivered"
          | "cancelled"
          | "refunded";
        at: string;
      }[];
    };
export type CreateDeviceBookingApiArg = {
  "idempotency-key": string;
  traceparent?: string;
  body: {
    modelId: string;
    quantity: number;
    address: {
      recipient: string;
      line1: string;
      line2?: string;
      city: string;
      state: string;
      postalCode: string;
    };
    total: number;
    tpin?: string;
  };
};
export type GetDeviceBookingApiResponse = /** status 200 Default Response */ {
  id: string;
  model: {
    id: string;
    name: string;
    kind: "rd" | "matm";
    price: number;
    deposit: number;
    subscription: {
      name: string;
      durationMonths: number;
      price: number;
    } | null;
    gst: number;
    total: number;
    available: boolean;
  };
  quantity: number;
  total: number;
  status:
    | "pending"
    | "failed"
    | "booked"
    | "dispatched"
    | "delivered"
    | "cancelled"
    | "refunded";
  createdAt: string;
  courier: string | null;
  trackingNumber: string | null;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  payment: {
    id: string;
    state: "pending" | "success" | "failed" | "reversed";
    reason: {
      code:
        | "INSUFFICIENT_BALANCE"
        | "LIMIT_EXCEEDED"
        | "PARTNER_DECLINED"
        | "PARTNER_TIMEOUT"
        | "PARTNER_REVERSED"
        | "DEADLINE_EXCEEDED"
        | "UTR_NOT_FOUND"
        | "AMOUNT_MISMATCH"
        | "DUPLICATE_UTR"
        | "CANCELLED";
      message: string;
    } | null;
  };
  address: {
    recipient: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postalCode: string;
  };
  events: {
    status:
      | "pending"
      | "failed"
      | "booked"
      | "dispatched"
      | "delivered"
      | "cancelled"
      | "refunded";
    at: string;
  }[];
};
export type GetDeviceBookingApiArg = {
  id: string;
};
export type GetAgentKycApiResponse = /** status 200 Default Response */ {
  status: "not_started" | "in_progress" | "verified" | "rejected" | "rekyc_due";
  verifiedAt: string | null;
  rekycDueAt: string | null;
  reason: {
    code: string;
    message: string;
  } | null;
  partners: {
    code: string;
    name: string;
    status:
      "not_started" | "in_progress" | "verified" | "rejected" | "rekyc_due";
    rekycDueAt: string | null;
    reason: {
      code: string;
      message: string;
    } | null;
  }[];
  session: {
    sessionRef: string;
    step: "otp" | "biometric";
    mode: "initial" | "rekyc";
    aadhaarMasked: string;
    expiresAt: string;
    resendAvailableAt: string | null;
    sendsLeft: number;
  } | null;
  support?: {
    phone?: string;
    email?: string;
  };
};
export type GetAgentKycApiArg = void;
export type StartAgentKycOtpApiResponse = /** status 200 Default Response */ {
  sessionRef: string;
  step: "otp" | "biometric";
  mode: "initial" | "rekyc";
  aadhaarMasked: string;
  expiresAt: string;
  resendAvailableAt: string | null;
  sendsLeft: number;
};
export type StartAgentKycOtpApiArg = {
  body: {
    aadhaar: string;
    consent: true;
  };
};
export type ResendAgentKycOtpApiResponse = /** status 200 Default Response */ {
  sessionRef: string;
  step: "otp" | "biometric";
  mode: "initial" | "rekyc";
  aadhaarMasked: string;
  expiresAt: string;
  resendAvailableAt: string | null;
  sendsLeft: number;
};
export type ResendAgentKycOtpApiArg = {
  body: {
    sessionRef: string;
  };
};
export type VerifyAgentKycOtpApiResponse = /** status 200 Default Response */ {
  sessionRef: string;
  step: "otp" | "biometric";
  mode: "initial" | "rekyc";
  aadhaarMasked: string;
  expiresAt: string;
  resendAvailableAt: string | null;
  sendsLeft: number;
};
export type VerifyAgentKycOtpApiArg = {
  body: {
    sessionRef: string;
    otp: string;
  };
};
export type SubmitAgentKycBiometricApiResponse =
  /** status 200 Default Response */ {
    status:
      "not_started" | "in_progress" | "verified" | "rejected" | "rekyc_due";
    verifiedAt: string | null;
    rekycDueAt: string | null;
    reason: {
      code: string;
      message: string;
    } | null;
    partners: {
      code: string;
      name: string;
      status:
        "not_started" | "in_progress" | "verified" | "rejected" | "rekyc_due";
      rekycDueAt: string | null;
      reason: {
        code: string;
        message: string;
      } | null;
    }[];
    session: {
      sessionRef: string;
      step: "otp" | "biometric";
      mode: "initial" | "rekyc";
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
  };
export type SubmitAgentKycBiometricApiArg = {
  body: {
    sessionRef: string;
    pidData: string;
    deviceInfo: {
      dpId: string;
      rdsId: string;
      mi: string;
      dc: string;
    };
  };
};
export type ListPartnerKycApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    name: string;
    mobileMasked: string;
    status: "not_started" | "in_progress" | "rejected";
    reason: {
      code: string;
      message: string;
    } | null;
    updatedAt: string;
  }[];
  nextCursor: string | null;
};
export type ListPartnerKycApiArg = {
  cursor?: string;
  limit?: number;
};
export type GetAgentKycRecordApiResponse = /** status 200 Default Response */ {
  captured: {
    key: string;
    title: string;
    fields: {
      key: string;
      label: string;
      value: string;
      /** True for masked values, including GSTIN where the embedded PAN is masked. */
      masked: boolean;
    }[];
  }[];
  documents: {
    documentId: string;
    type: string;
    label: string;
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    sizeBytes: number;
    uploadedAt: string;
    status: "accepted" | "pending" | "rejected";
    reason: string | null;
  }[];
};
export type GetAgentKycRecordApiArg = void;
export type DownloadKycDocumentApiResponse =
  /** status 200 The document file with its own content type */ Blob;
export type DownloadKycDocumentApiArg = {
  documentId: string;
};
export type GetPartnerKycRecordApiResponse =
  /** status 200 Default Response */ {
    captured: {
      key: string;
      title: string;
      fields: {
        key: string;
        label: string;
        value: string;
        /** True for masked values, including GSTIN where the embedded PAN is masked. */
        masked: boolean;
      }[];
    }[];
    documents: {
      documentId: string;
      type: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      status: "accepted" | "pending" | "rejected";
      reason: string | null;
    }[];
  };
export type GetPartnerKycRecordApiArg = {
  id: string;
};
export type DownloadPartnerKycDocumentApiResponse =
  /** status 200 The document file with its own content type */ Blob;
export type DownloadPartnerKycDocumentApiArg = {
  id: string;
  documentId: string;
};
export type ListSubAgentStatesApiResponse = /** status 200 Default Response */ {
  items: {
    code: string;
    name: string;
  }[];
};
export type ListSubAgentStatesApiArg = void;
export type ListSubAgentsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    name: string;
    mobileMasked: string;
    status: "active" | "inactive" | "pending";
    createdAt: string;
    enabledServices: (
      "recharge" | "bbps" | "bc" | "settlement" | "aeps" | "credit" | "devices"
    )[];
  }[];
  nextCursor: string | null;
};
export type ListSubAgentsApiArg = {
  search?: string;
  status?: "active" | "inactive" | "pending";
  cursor?: string;
  limit?: number;
};
export type CreateSubAgentApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      name: string;
      mobileMasked: string;
      status: "active" | "inactive" | "pending";
      createdAt: string;
      enabledServices: (
        | "recharge"
        | "bbps"
        | "bc"
        | "settlement"
        | "aeps"
        | "credit"
        | "devices"
      )[];
      firstName: string;
      lastName: string;
      address: string;
      state: {
        code: string;
        name: string;
      };
      pinCode: string;
      limit: number;
      managerLimit: number;
      services: {
        code:
          | "recharge"
          | "bbps"
          | "bc"
          | "settlement"
          | "aeps"
          | "credit"
          | "devices";
        name: string;
        enabled: boolean;
      }[];
    }
  | /** status 201 Default Response */ {
      id: string;
      name: string;
      mobileMasked: string;
      status: "active" | "inactive" | "pending";
      createdAt: string;
      enabledServices: (
        | "recharge"
        | "bbps"
        | "bc"
        | "settlement"
        | "aeps"
        | "credit"
        | "devices"
      )[];
      firstName: string;
      lastName: string;
      address: string;
      state: {
        code: string;
        name: string;
      };
      pinCode: string;
      limit: number;
      managerLimit: number;
      services: {
        code:
          | "recharge"
          | "bbps"
          | "bc"
          | "settlement"
          | "aeps"
          | "credit"
          | "devices";
        name: string;
        enabled: boolean;
      }[];
    };
export type CreateSubAgentApiArg = {
  "idempotency-key": string;
  traceparent?: string;
  body: {
    mobile: string;
    firstName: string;
    lastName: string;
    address: string;
    state: string;
    pinCode: string;
    tpin?: string;
  };
};
export type GetSubAgentApiResponse = /** status 200 Default Response */ {
  id: string;
  name: string;
  mobileMasked: string;
  status: "active" | "inactive" | "pending";
  createdAt: string;
  enabledServices: (
    "recharge" | "bbps" | "bc" | "settlement" | "aeps" | "credit" | "devices"
  )[];
  firstName: string;
  lastName: string;
  address: string;
  state: {
    code: string;
    name: string;
  };
  pinCode: string;
  limit: number;
  managerLimit: number;
  services: {
    code:
      "recharge" | "bbps" | "bc" | "settlement" | "aeps" | "credit" | "devices";
    name: string;
    enabled: boolean;
  }[];
};
export type GetSubAgentApiArg = {
  id: string;
};
export type SetSubAgentStatusApiResponse = /** status 200 Default Response */ {
  id: string;
  name: string;
  mobileMasked: string;
  status: "active" | "inactive" | "pending";
  createdAt: string;
  enabledServices: (
    "recharge" | "bbps" | "bc" | "settlement" | "aeps" | "credit" | "devices"
  )[];
  firstName: string;
  lastName: string;
  address: string;
  state: {
    code: string;
    name: string;
  };
  pinCode: string;
  limit: number;
  managerLimit: number;
  services: {
    code:
      "recharge" | "bbps" | "bc" | "settlement" | "aeps" | "credit" | "devices";
    name: string;
    enabled: boolean;
  }[];
};
export type SetSubAgentStatusApiArg = {
  id: string;
  "idempotency-key": string;
  traceparent?: string;
  body: {
    status: "active" | "inactive";
    reason?: string;
    tpin?: string;
  };
};
export type UpdateSubAgentServicesApiResponse =
  /** status 200 Default Response */ {
    id: string;
    name: string;
    mobileMasked: string;
    status: "active" | "inactive" | "pending";
    createdAt: string;
    enabledServices: (
      "recharge" | "bbps" | "bc" | "settlement" | "aeps" | "credit" | "devices"
    )[];
    firstName: string;
    lastName: string;
    address: string;
    state: {
      code: string;
      name: string;
    };
    pinCode: string;
    limit: number;
    managerLimit: number;
    services: {
      code:
        | "recharge"
        | "bbps"
        | "bc"
        | "settlement"
        | "aeps"
        | "credit"
        | "devices";
      name: string;
      enabled: boolean;
    }[];
  };
export type UpdateSubAgentServicesApiArg = {
  id: string;
  "idempotency-key": string;
  traceparent?: string;
  body: {
    services: {
      code:
        | "recharge"
        | "bbps"
        | "bc"
        | "settlement"
        | "aeps"
        | "credit"
        | "devices";
      enabled: boolean;
    }[];
    limit?: number;
    tpin?: string;
  };
};
export type GetUpiLimitsApiResponse = /** status 200 Default Response */ {
  minAmount: number;
  maxAmount: number;
  step: number;
  dailyMax: number;
  dailyUsed: number;
  quickAmounts: number[];
  qrValiditySeconds: number;
};
export type GetUpiLimitsApiArg = void;
export type QuoteUpiApiResponse = /** status 200 Default Response */ {
  amount: number;
  fee: number;
  payable: number;
  commission: number;
  walletCredit: number;
  qrValiditySeconds: number;
};
export type QuoteUpiApiArg = {
  body: {
    amount: number;
    customerMobile: string;
  };
};
export type ListUpiCollectionsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    clientRef: string;
    customerMobile: string;
    amount: number;
    fee: number;
    payable: number;
    commission: number;
    status:
      | "pending"
      | "success"
      | "failed"
      | "expired"
      | "cancelled"
      | "late_refunded"
      | "late_credited";
    reason: {
      code: "PAYMENT_DECLINED" | "CANCELLED" | "QR_EXPIRED" | "LATE_PAYMENT";
      message: string;
    } | null;
    qrPayload: string;
    expiresAt: string;
    utr: string | null;
    walletCredit: number | null;
    createdAt: string;
    updatedAt: string;
    paidAt: string | null;
    completedAt: string | null;
  }[];
  nextCursor: string | null;
};
export type ListUpiCollectionsApiArg = {
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
  status?:
    | "pending"
    | "success"
    | "failed"
    | "expired"
    | "cancelled"
    | "late_refunded"
    | "late_credited";
  cursor?: string;
  limit?: number;
};
export type CreateUpiCollectionApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      clientRef: string;
      customerMobile: string;
      amount: number;
      fee: number;
      payable: number;
      commission: number;
      status:
        | "pending"
        | "success"
        | "failed"
        | "expired"
        | "cancelled"
        | "late_refunded"
        | "late_credited";
      reason: {
        code: "PAYMENT_DECLINED" | "CANCELLED" | "QR_EXPIRED" | "LATE_PAYMENT";
        message: string;
      } | null;
      qrPayload: string;
      expiresAt: string;
      utr: string | null;
      walletCredit: number | null;
      createdAt: string;
      updatedAt: string;
      paidAt: string | null;
      completedAt: string | null;
    }
  | /** status 201 Default Response */ {
      id: string;
      clientRef: string;
      customerMobile: string;
      amount: number;
      fee: number;
      payable: number;
      commission: number;
      status:
        | "pending"
        | "success"
        | "failed"
        | "expired"
        | "cancelled"
        | "late_refunded"
        | "late_credited";
      reason: {
        code: "PAYMENT_DECLINED" | "CANCELLED" | "QR_EXPIRED" | "LATE_PAYMENT";
        message: string;
      } | null;
      qrPayload: string;
      expiresAt: string;
      utr: string | null;
      walletCredit: number | null;
      createdAt: string;
      updatedAt: string;
      paidAt: string | null;
      completedAt: string | null;
    };
export type CreateUpiCollectionApiArg = {
  "idempotency-key": string;
  traceparent?: string;
  body: {
    amount: number;
    payable: number;
    customerMobile: string;
    consent: true;
  };
};
export type GetUpiCollectionApiResponse = /** status 200 Default Response */ {
  id: string;
  clientRef: string;
  customerMobile: string;
  amount: number;
  fee: number;
  payable: number;
  commission: number;
  status:
    | "pending"
    | "success"
    | "failed"
    | "expired"
    | "cancelled"
    | "late_refunded"
    | "late_credited";
  reason: {
    code: "PAYMENT_DECLINED" | "CANCELLED" | "QR_EXPIRED" | "LATE_PAYMENT";
    message: string;
  } | null;
  qrPayload: string;
  expiresAt: string;
  utr: string | null;
  walletCredit: number | null;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  completedAt: string | null;
};
export type GetUpiCollectionApiArg = {
  id: string;
};
export type CancelUpiCollectionApiResponse =
  /** status 200 Default Response */ {
    id: string;
    clientRef: string;
    customerMobile: string;
    amount: number;
    fee: number;
    payable: number;
    commission: number;
    status:
      | "pending"
      | "success"
      | "failed"
      | "expired"
      | "cancelled"
      | "late_refunded"
      | "late_credited";
    reason: {
      code: "PAYMENT_DECLINED" | "CANCELLED" | "QR_EXPIRED" | "LATE_PAYMENT";
      message: string;
    } | null;
    qrPayload: string;
    expiresAt: string;
    utr: string | null;
    walletCredit: number | null;
    createdAt: string;
    updatedAt: string;
    paidAt: string | null;
    completedAt: string | null;
  };
export type CancelUpiCollectionApiArg = {
  id: string;
};
export type GetPgConfigApiResponse = /** status 200 Default Response */ {
  minAmount: number;
  maxAmount: number;
  sessionValiditySeconds: number;
  feeSlabs: {
    method: "card" | "net_banking";
    cardType: ("debit" | "credit") | null;
    minAmount: number;
    maxAmount: number;
    basisPoints: number;
  }[];
};
export type GetPgConfigApiArg = void;
export type LookupPgBinApiResponse = /** status 200 Default Response */ {
  type: "debit" | "credit";
  network: string;
};
export type LookupPgBinApiArg = {
  body: {
    bin: string;
  };
};
export type QuotePgApiResponse = /** status 200 Default Response */ {
  method: "card" | "net_banking";
  amount: number;
  fee: number;
  settlementAmount: number;
  card: {
    type: "debit" | "credit";
    network: string;
  } | null;
};
export type QuotePgApiArg = {
  body:
    | {
        method: "card";
        amount: number;
        bin: string;
      }
    | {
        method: "net_banking";
        amount: number;
      };
};
export type ListPgPaymentsApiResponse = /** status 200 Default Response */ {
  items: {
    method: "card" | "net_banking";
    amount: number;
    fee: number;
    settlementAmount: number;
    card: {
      type: "debit" | "credit";
      network: string;
    } | null;
    id: string;
    status: "pending" | "success" | "failed" | "expired";
    reason: ("PAYMENT_DECLINED" | "SESSION_EXPIRED") | null;
    accountId: string | null;
    accountLast4: string | null;
    providerRef: string | null;
    createdAt: string;
    expiresAt: string;
    completedAt: string | null;
  }[];
  nextCursor: string | null;
};
export type ListPgPaymentsApiArg = {
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
  status?: "pending" | "success" | "failed" | "expired";
  cursor?: string;
  limit?: number;
};
export type GetPgPaymentApiResponse = /** status 200 Default Response */ {
  method: "card" | "net_banking";
  amount: number;
  fee: number;
  settlementAmount: number;
  card: {
    type: "debit" | "credit";
    network: string;
  } | null;
  id: string;
  status: "pending" | "success" | "failed" | "expired";
  reason: ("PAYMENT_DECLINED" | "SESSION_EXPIRED") | null;
  accountId: string | null;
  accountLast4: string | null;
  providerRef: string | null;
  createdAt: string;
  expiresAt: string;
  completedAt: string | null;
};
export type GetPgPaymentApiArg = {
  id: string;
};
export type ListPgAccountsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    holderName: string;
    last4: string;
    ifsc: string;
    status: "pending" | "active" | "inactive";
    otpExpiresAt: string | null;
  }[];
};
export type ListPgAccountsApiArg = void;
export type AddPgAccountApiResponse = /** status 200 Default Response */ {
  id: string;
  holderName: string;
  last4: string;
  ifsc: string;
  status: "pending" | "active" | "inactive";
  otpExpiresAt: string | null;
};
export type AddPgAccountApiArg = {
  body: {
    holderName: string;
    accountNumber: string;
    ifsc: string;
  };
};
export type VerifyPgAccountApiResponse = /** status 200 Default Response */ {
  id: string;
  holderName: string;
  last4: string;
  ifsc: string;
  status: "pending" | "active" | "inactive";
  otpExpiresAt: string | null;
};
export type VerifyPgAccountApiArg = {
  id: string;
  body: {
    otp: string;
  };
};
export type SetPgAccountStatusApiResponse = /** status 200 Default Response */ {
  id: string;
  holderName: string;
  last4: string;
  ifsc: string;
  status: "pending" | "active" | "inactive";
  otpExpiresAt: string | null;
};
export type SetPgAccountStatusApiArg = {
  id: string;
  "idempotency-key": string;
  body: {
    status: "active" | "inactive";
    tpin?: string;
  };
};
export type CreatePgSessionApiResponse =
  | /** status 200 Default Response */ {
      method: "card" | "net_banking";
      amount: number;
      fee: number;
      settlementAmount: number;
      card: {
        type: "debit" | "credit";
        network: string;
      } | null;
      id: string;
      status: "pending" | "success" | "failed" | "expired";
      reason: ("PAYMENT_DECLINED" | "SESSION_EXPIRED") | null;
      accountId: string | null;
      accountLast4: string | null;
      providerRef: string | null;
      createdAt: string;
      expiresAt: string;
      completedAt: string | null;
      redirectUrl: string | null;
    }
  | /** status 201 Default Response */ {
      method: "card" | "net_banking";
      amount: number;
      fee: number;
      settlementAmount: number;
      card: {
        type: "debit" | "credit";
        network: string;
      } | null;
      id: string;
      status: "pending" | "success" | "failed" | "expired";
      reason: ("PAYMENT_DECLINED" | "SESSION_EXPIRED") | null;
      accountId: string | null;
      accountLast4: string | null;
      providerRef: string | null;
      createdAt: string;
      expiresAt: string;
      completedAt: string | null;
      redirectUrl: string | null;
    };
export type CreatePgSessionApiArg = {
  "idempotency-key": string;
  body:
    | {
        amount: number;
        accountId: string | null;
        expectedFee: number;
        method: "card";
        bin: string;
        tpin?: string;
      }
    | {
        amount: number;
        accountId: string | null;
        expectedFee: number;
        method: "net_banking";
        tpin?: string;
      };
};
export type ListCmsBillersApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    name: string;
    fields: {
      id: string;
      label: string;
      format: "digits" | "alphanumeric" | "mobile";
      required: boolean;
      minLength: number;
      maxLength: number;
    }[];
  }[];
};
export type ListCmsBillersApiArg = void;
export type FetchCmsReferenceApiResponse = /** status 200 Default Response */ {
  billerId: string;
  billerName: string;
  reference: string;
  fetchRef: string;
  customerName: string | null;
  dueDate: string | null;
  amountRule:
    | {
        kind: "fixed";
        amount: number;
      }
    | {
        kind: "range";
        minAmount: number;
        maxAmount: number;
      };
  expiresAt: string;
};
export type FetchCmsReferenceApiArg = {
  body: {
    billerId: string;
    fields: {
      [key: string]: string;
    };
  };
};
export type QuoteCmsPaymentApiResponse = /** status 200 Default Response */ {
  fetchRef: string;
  amount: number;
  fee: number;
  total: number;
  expiresAt: string;
};
export type QuoteCmsPaymentApiArg = {
  body: {
    fetchRef: string;
    amount: number;
  };
};
export type ListCmsPaymentsApiResponse = /** status 200 Default Response */ {
  items: {
    billerId: string;
    billerName: string;
    reference: string;
    id: string;
    amount: number;
    fee: number;
    total: number;
    status: "pending" | "success" | "failed";
    reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
    providerRef: string | null;
    createdAt: string;
    completedAt: string | null;
  }[];
  nextCursor: string | null;
};
export type ListCmsPaymentsApiArg = {
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
  cursor?: string;
  limit?: number;
  status?: "pending" | "success" | "failed";
};
export type PayCmsApiResponse =
  | /** status 200 Default Response */ {
      billerId: string;
      billerName: string;
      reference: string;
      id: string;
      amount: number;
      fee: number;
      total: number;
      status: "pending" | "success" | "failed";
      reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
    }
  | /** status 201 Default Response */ {
      billerId: string;
      billerName: string;
      reference: string;
      id: string;
      amount: number;
      fee: number;
      total: number;
      status: "pending" | "success" | "failed";
      reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
    };
export type PayCmsApiArg = {
  "idempotency-key": string;
  body: {
    fetchRef: string;
    amount: number;
    expectedTotal: number;
    tpin?: string;
  };
};
export type GetCmsPaymentApiResponse = /** status 200 Default Response */ {
  billerId: string;
  billerName: string;
  reference: string;
  id: string;
  amount: number;
  fee: number;
  total: number;
  status: "pending" | "success" | "failed";
  reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
  providerRef: string | null;
  createdAt: string;
  completedAt: string | null;
};
export type GetCmsPaymentApiArg = {
  id: string;
};
export type ListNetworkMembersApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    name: string;
    mobile: string;
    status: "active" | "inactive" | "pending";
    consented: boolean;
  }[];
  nextCursor: string | null;
};
export type ListNetworkMembersApiArg = {
  body: {
    search?: string;
    cursor?: string;
    limit?: number;
  };
};
export type LookupNetworkRecipientApiResponse =
  /** status 200 Default Response */ {
    id: string;
    name: string;
    mobile: string;
    status: "active" | "inactive" | "pending";
    consented: boolean;
  };
export type LookupNetworkRecipientApiArg = {
  body: {
    identifier: string;
  };
};
export type QuoteNetworkTransferApiResponse =
  /** status 200 Default Response */ {
    kind: "credit" | "inter_network";
    recipientId: string;
    amount: number;
    id: string;
    recipient: {
      id: string;
      name: string;
      mobile: string;
    };
    fee: number;
    total: number;
    minAmount: number;
    maxAmount: number;
    expiresAt: string;
  };
export type QuoteNetworkTransferApiArg = {
  body: {
    kind: "credit" | "inter_network";
    recipientId: string;
    amount: number;
  };
};
export type ListNetworkTransfersApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      kind: "credit" | "inter_network";
      direction: "sent" | "received";
      counterparty: {
        id: string;
        name: string | null;
        mobile: string | null;
      };
      amount: number;
      fee: number;
      total: number;
      remarks: string | null;
      status: "pending" | "success" | "failed";
      reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
      createdAt: string;
      completedAt: string | null;
    }[];
    nextCursor: string | null;
  };
export type ListNetworkTransfersApiArg = {
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
  kind?: "credit" | "inter_network";
  direction?: "sent" | "received";
  cursor?: string;
  limit?: number;
};
export type CreateNetworkTransferApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      kind: "credit" | "inter_network";
      direction: "sent" | "received";
      counterparty: {
        id: string;
        name: string | null;
        mobile: string | null;
      };
      amount: number;
      fee: number;
      total: number;
      remarks: string | null;
      status: "pending" | "success" | "failed";
      reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
      createdAt: string;
      completedAt: string | null;
    }
  | /** status 201 Default Response */ {
      id: string;
      kind: "credit" | "inter_network";
      direction: "sent" | "received";
      counterparty: {
        id: string;
        name: string | null;
        mobile: string | null;
      };
      amount: number;
      fee: number;
      total: number;
      remarks: string | null;
      status: "pending" | "success" | "failed";
      reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
      createdAt: string;
      completedAt: string | null;
    };
export type CreateNetworkTransferApiArg = {
  "idempotency-key": string;
  body: {
    quoteId: string;
    expectedTotal: number;
    remarks?: string;
    tpin?: string;
  };
};
export type GetNetworkTransferApiResponse = /** status 200 Default Response */ {
  id: string;
  kind: "credit" | "inter_network";
  direction: "sent" | "received";
  counterparty: {
    id: string;
    name: string | null;
    mobile: string | null;
  };
  amount: number;
  fee: number;
  total: number;
  remarks: string | null;
  status: "pending" | "success" | "failed";
  reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
  createdAt: string;
  completedAt: string | null;
};
export type GetNetworkTransferApiArg = {
  id: string;
};
export type GetNetworkConsentApiResponse = /** status 200 Default Response */ {
  accepted: boolean;
  managerId: string | null;
  termsVersion: string;
  terms: string;
  updatedAt: string | null;
};
export type GetNetworkConsentApiArg = void;
export type SetNetworkConsentApiResponse = /** status 200 Default Response */ {
  accepted: boolean;
  managerId: string | null;
  termsVersion: string;
  terms: string;
  updatedAt: string | null;
};
export type SetNetworkConsentApiArg = {
  body: {
    accepted: boolean;
    termsVersion: string;
    managerId: string;
  };
};
export type ListInsuranceRenewalsApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      policyNumber: string;
      holderName: string;
      product: string;
      dueDate: string;
      amount: number;
      status: "due" | "overdue" | "renewed";
    }[];
    nextCursor: string | null;
    updatedAt: string;
  };
export type ListInsuranceRenewalsApiArg = {
  body: {
    cursor?: string;
    limit?: number;
    search?: string;
    status?: "due" | "overdue" | "renewed";
  };
};
export type FetchLicPolicyApiResponse = /** status 200 Default Response */ {
  fetchRef: string;
  policyNumber: string;
  holderName: string;
  dueDate: string;
  amount: number;
  expiresAt: string;
};
export type FetchLicPolicyApiArg = {
  body: {
    policyNumber: string;
    email: string;
    dateOfBirth: string;
  };
};
export type QuoteLicPremiumApiResponse = /** status 200 Default Response */ {
  fetchRef: string;
  amount: number;
  fee: number;
  total: number;
  expiresAt: string;
};
export type QuoteLicPremiumApiArg = {
  body: {
    fetchRef: string;
  };
};
export type ListLicPaymentsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    amount: number;
    fee: number;
    total: number;
    policyNumber: string;
    status: "pending" | "success" | "failed";
    reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
    providerRef: string | null;
    createdAt: string;
    completedAt: string | null;
  }[];
  nextCursor: string | null;
};
export type ListLicPaymentsApiArg = {
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
  cursor?: string;
  limit?: number;
  status?: "pending" | "success" | "failed";
};
export type PayLicPremiumApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      amount: number;
      fee: number;
      total: number;
      policyNumber: string;
      status: "pending" | "success" | "failed";
      reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
    }
  | /** status 201 Default Response */ {
      id: string;
      amount: number;
      fee: number;
      total: number;
      policyNumber: string;
      status: "pending" | "success" | "failed";
      reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
    };
export type PayLicPremiumApiArg = {
  "idempotency-key": string;
  body: {
    fetchRef: string;
    expectedTotal: number;
    tpin?: string;
  };
};
export type GetLicPaymentApiResponse = /** status 200 Default Response */ {
  id: string;
  amount: number;
  fee: number;
  total: number;
  policyNumber: string;
  status: "pending" | "success" | "failed";
  reason: ("INSUFFICIENT_BALANCE" | "PARTNER_DECLINED") | null;
  providerRef: string | null;
  createdAt: string;
  completedAt: string | null;
};
export type GetLicPaymentApiArg = {
  id: string;
};
export type StartOnboardingSessionApiResponse =
  /** status 200 Default Response */ {
    challengeId: string;
    expiresIn: number;
    resendIn: number | null;
    sendsLeft: number;
    sessionId: string;
  };
export type StartOnboardingSessionApiArg = {
  body: {
    mobile: string;
    pan: string;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
  };
};
export type StartRekycSessionApiResponse = /** status 200 Default Response */ {
  challengeId: string;
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
  sessionId: string;
};
export type StartRekycSessionApiArg = {
  body: {
    sourceReviewId: string;
    mobile: string;
  };
};
export type ResendOnboardingOtpApiResponse =
  /** status 200 Default Response */ {
    challengeId: string;
    expiresIn: number;
    resendIn: number | null;
    sendsLeft: number;
    sessionId: string;
  };
export type ResendOnboardingOtpApiArg = {
  id: string;
};
export type VerifyOnboardingOtpApiResponse =
  /** status 200 Default Response */ {
    accessToken: string;
    tokenType: "Bearer";
    expiresIn: number;
    application: {
      applicationId: string;
      panMasked: string | null;
      agentType: "agent" | "distributor";
      locale: "en" | "hi";
      version: number;
      status: "draft" | "submitted";
      sourceReviewId: string | null;
      reviewId: string | null;
      reviewStatus: ("pending" | "approved" | "rejected") | null;
      corrections: (
        | {
            kind: "section";
            key:
              | "personal"
              | "address"
              | "declarations"
              | "business"
              | "pan"
              | "aadhaar"
              | "bank";
            /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
            field?: string;
            reasonCode:
              | "DOCUMENT_UNREADABLE"
              | "KYC_DOCUMENT_MISMATCH"
              | "DOCUMENT_EXPIRED"
              | "INFORMATION_MISMATCH"
              | "OTHER";
            remark?: string;
          }
        | {
            kind: "document";
            key:
              | "pan_card"
              | "aadhaar_front"
              | "aadhaar_back"
              | "business_proof"
              | "shop_photo"
              | "selfie_with_store"
              | "bank_proof"
              | "signed_agreement";
            /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
            field?: string;
            reasonCode:
              | "DOCUMENT_UNREADABLE"
              | "KYC_DOCUMENT_MISMATCH"
              | "DOCUMENT_EXPIRED"
              | "INFORMATION_MISMATCH"
              | "OTHER";
            remark?: string;
          }
      )[];
      correctedSections: (
        | "personal"
        | "address"
        | "declarations"
        | "business"
        | "pan"
        | "aadhaar"
        | "bank"
      )[];
      sections: {
        personal?: {
          name: string;
          dob: string;
          email: string;
          gender?: "male" | "female" | "other";
          education?: string;
          maritalStatus?: string;
          religion?: string;
          referralCode?: string;
          employeeCode?: string;
        };
        address?: {
          line1: string;
          line2?: string;
          pincode: string;
          state: string;
          district: string;
          tehsil: string;
        };
        declarations?: {
          politicallyExposed: boolean;
          selfDeclared: true;
        };
        business?: {
          name: string;
          category: string;
          /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
          gstin?: string;
        };
      };
      documents: {
        documentId: string;
        label: string;
        contentType:
          "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
        sizeBytes: number;
        uploadedAt: string;
        type:
          | "pan_card"
          | "aadhaar_front"
          | "aadhaar_back"
          | "business_proof"
          | "shop_photo"
          | "selfie_with_store"
          | "bank_proof"
          | "signed_agreement";
        sha256: string;
        reviewStatus: "uploaded" | "accepted" | "rejected";
        reasonCode?:
          | (
              | "DOCUMENT_UNREADABLE"
              | "KYC_DOCUMENT_MISMATCH"
              | "DOCUMENT_EXPIRED"
              | "INFORMATION_MISMATCH"
              | "OTHER"
            )
          | null;
      }[];
      panCheck: {
        status: "active" | "inactive";
        name: string;
        submittedName: string;
        nameMatch: "match" | "mismatch" | "unavailable";
        declaration: {
          name: string;
          acceptedAt: string;
        } | null;
      } | null;
      aadhaarOtp: {
        sessionRef: string;
        aadhaarMasked: string;
        expiresAt: string;
        resendAvailableAt: string | null;
        sendsLeft: number;
      } | null;
      aadhaar: {
        aadhaarMasked: string;
        name: string;
        dob: string;
        address: {
          line1: string;
          line2?: string;
          pincode: string;
          state: string;
          district: string;
          tehsil: string;
        };
        photoPresent: boolean;
      } | null;
      wallet:
        | (
            | ({
                attemptId: string;
                redirectUrl: string;
                status: "pending";
                failureCode: null | null;
                identity: null | null;
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                status: "success";
                failureCode: null | null;
                identity: {
                  aadhaarMasked: string;
                  name: string;
                  dob: string;
                  address: {
                    line1: string;
                    line2?: string;
                    pincode: string;
                    state: string;
                    district: string;
                    tehsil: string;
                  };
                  photoPresent: boolean;
                };
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                status: "failed";
                failureCode: "WALLET_DECLINED";
                identity: null | null;
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                status: "cancelled";
                failureCode: "CANCELLED";
                identity: null | null;
              } | null)
          )
        | null;
      gstinCheck: {
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin: string;
        status: "active" | "inactive";
        legalName: string;
      } | null;
      bankCheck:
        | (
            | ({
                attemptId: string;
                accountMasked: string;
                ifsc: string;
                holderName: string;
                status: "pending";
                returnedName: null | null;
                nameMatch: null | null;
                score: null | null;
                mismatchAcceptedAt: null | null;
                failureCode: null | null;
              } | null)
            | ({
                attemptId: string;
                accountMasked: string;
                ifsc: string;
                holderName: string;
                status: "failed";
                returnedName: null | null;
                nameMatch: null | null;
                score: null | null;
                mismatchAcceptedAt: null | null;
                failureCode: string;
              } | null)
            | ({
                attemptId: string;
                accountMasked: string;
                ifsc: string;
                holderName: string;
                status: "success";
                returnedName: string;
                nameMatch: "match" | "mismatch";
                score: number;
                mismatchAcceptedAt: string | null;
                failureCode: null | null;
              } | null)
          )
        | null;
      bankOcr:
        | (
            | ({
                documentId: string;
                status: "success";
                fields: {
                  accountNumber: string;
                  ifsc: string;
                  holderName: string;
                };
              } | null)
            | ({
                documentId: string;
                status: "failed";
                fields: null | null;
              } | null)
          )
        | null;
      agreementConsent: {
        termsVersion: string;
        acceptedAt: string;
      } | null;
      agreement: {
        documentId: string;
        sizeBytes: number;
        sha256: string;
      } | null;
      esign:
        | (
            | ({
                attemptId: string;
                redirectUrl: string;
                status: "pending";
                failureCode: null | null;
                signedDocument: null | null;
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                status: "success";
                failureCode: null | null;
                signedDocument: {
                  documentId: string;
                  label: string;
                  contentType:
                    | "application/pdf"
                    | "image/jpeg"
                    | "image/png"
                    | "image/webp";
                  sizeBytes: number;
                  uploadedAt: string;
                  type: "signed_agreement";
                  sha256: string;
                  reviewStatus: "uploaded" | "accepted" | "rejected";
                  reasonCode?:
                    | (
                        | "DOCUMENT_UNREADABLE"
                        | "KYC_DOCUMENT_MISMATCH"
                        | "DOCUMENT_EXPIRED"
                        | "INFORMATION_MISMATCH"
                        | "OTHER"
                      )
                    | null;
                };
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                status: "failed";
                failureCode: "ESIGN_FAILED";
                signedDocument: null | null;
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                status: "cancelled";
                failureCode: "CANCELLED";
                signedDocument: null | null;
              } | null)
          )
        | null;
      mobileMasked: string;
      emailVerified: boolean;
      currentStep:
        | "email"
        | "pan"
        | "pan_declaration"
        | "personal"
        | "aadhaar"
        | "address"
        | "declarations"
        | "business"
        | "documents"
        | "bank"
        | "bank_mismatch"
        | "corrections"
        | "review"
        | "esign"
        | "submit"
        | "submitted";
      completedSteps: (
        | "email"
        | "pan"
        | "pan_declaration"
        | "personal"
        | "aadhaar"
        | "address"
        | "declarations"
        | "business"
        | "documents"
        | "bank"
        | "bank_mismatch"
        | "corrections"
        | "review"
        | "esign"
        | "submit"
        | "submitted"
      )[];
      allowedNextSteps: (
        | "email"
        | "pan"
        | "pan_declaration"
        | "personal"
        | "aadhaar"
        | "address"
        | "declarations"
        | "business"
        | "documents"
        | "bank"
        | "bank_mismatch"
        | "corrections"
        | "review"
        | "esign"
        | "submit"
        | "submitted"
      )[];
      editableSections: (
        "personal" | "address" | "declarations" | "business"
      )[];
      allowedDocumentTypes: (
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
      )[];
      requiredDocumentTypes: (
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
      )[];
      readyToSubmit: boolean;
      support?: {
        phone?: string;
        email?: string;
      };
    };
  };
export type VerifyOnboardingOtpApiArg = {
  id: string;
  body: {
    otp: string;
  };
};
export type LogoutOnboardingApplicantApiResponse =
  /** status 200 Default Response */ {
    status: "ok";
  };
export type LogoutOnboardingApplicantApiArg = void;
export type GetOnboardingApplicationApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type GetOnboardingApplicationApiArg = void;
export type GetOnboardingStatusApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    reviewId: string | null;
    status: "draft" | "submitted" | "approved" | "rejected";
    /** Show the SMS sign-in instructions when true. */
    signInReady: boolean;
    rejectionReasons: {
      code: string;
      documentId?: string;
      documentType?:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
      field?: string;
      remark?: string;
    }[];
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type GetOnboardingStatusApiArg = void;
export type SaveOnboardingSectionApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type SaveOnboardingSectionApiArg = {
  section: "personal" | "address" | "declarations" | "business";
  "idempotency-key": string;
  body:
    | {
        expectedVersion: number;
        data: {
          name: string;
          dob: string;
          email: string;
          gender?: "male" | "female" | "other";
          education?: string;
          maritalStatus?: string;
          religion?: string;
          referralCode?: string;
          employeeCode?: string;
        };
      }
    | {
        expectedVersion: number;
        data: {
          line1: string;
          line2?: string;
          pincode: string;
          state: string;
          district: string;
          tehsil: string;
        };
      }
    | {
        expectedVersion: number;
        data: {
          politicallyExposed: boolean;
          selfDeclared: true;
        };
      }
    | {
        expectedVersion: number;
        data: {
          name: string;
          category: string;
          gstin?: string;
        };
      };
};
export type StartOnboardingEmailOtpApiResponse =
  /** status 200 Default Response */ {
    challengeId: string;
    expiresIn: number;
    resendIn: number | null;
    sendsLeft: number;
  };
export type StartOnboardingEmailOtpApiArg = {
  body: {
    email: string;
  };
};
export type VerifyOnboardingEmailOtpApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type VerifyOnboardingEmailOtpApiArg = {
  body: {
    otp: string;
    challengeId: string;
  };
};
export type LookupOnboardingPincodeApiResponse =
  /** status 200 Default Response */ {
    pincode: string;
    state: string;
    district: string;
    tehsils: string[];
  };
export type LookupOnboardingPincodeApiArg = {
  pincode: string;
};
export type LookupOnboardingIfscApiResponse =
  /** status 200 Default Response */ {
    ifsc: string;
    bank: string;
    branch: string;
  };
export type LookupOnboardingIfscApiArg = {
  ifsc: string;
};
export type CheckOnboardingPanApiResponse = /** status 200 Default Response */ {
  applicationId: string;
  panMasked: string | null;
  agentType: "agent" | "distributor";
  locale: "en" | "hi";
  version: number;
  status: "draft" | "submitted";
  sourceReviewId: string | null;
  reviewId: string | null;
  reviewStatus: ("pending" | "approved" | "rejected") | null;
  corrections: (
    | {
        kind: "section";
        key:
          | "personal"
          | "address"
          | "declarations"
          | "business"
          | "pan"
          | "aadhaar"
          | "bank";
        /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
        field?: string;
        reasonCode:
          | "DOCUMENT_UNREADABLE"
          | "KYC_DOCUMENT_MISMATCH"
          | "DOCUMENT_EXPIRED"
          | "INFORMATION_MISMATCH"
          | "OTHER";
        remark?: string;
      }
    | {
        kind: "document";
        key:
          | "pan_card"
          | "aadhaar_front"
          | "aadhaar_back"
          | "business_proof"
          | "shop_photo"
          | "selfie_with_store"
          | "bank_proof"
          | "signed_agreement";
        /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
        field?: string;
        reasonCode:
          | "DOCUMENT_UNREADABLE"
          | "KYC_DOCUMENT_MISMATCH"
          | "DOCUMENT_EXPIRED"
          | "INFORMATION_MISMATCH"
          | "OTHER";
        remark?: string;
      }
  )[];
  correctedSections: (
    | "personal"
    | "address"
    | "declarations"
    | "business"
    | "pan"
    | "aadhaar"
    | "bank"
  )[];
  sections: {
    personal?: {
      name: string;
      dob: string;
      email: string;
      gender?: "male" | "female" | "other";
      education?: string;
      maritalStatus?: string;
      religion?: string;
      referralCode?: string;
      employeeCode?: string;
    };
    address?: {
      line1: string;
      line2?: string;
      pincode: string;
      state: string;
      district: string;
      tehsil: string;
    };
    declarations?: {
      politicallyExposed: boolean;
      selfDeclared: true;
    };
    business?: {
      name: string;
      category: string;
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin?: string;
    };
  };
  documents: {
    documentId: string;
    label: string;
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    sizeBytes: number;
    uploadedAt: string;
    type:
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
      | "signed_agreement";
    sha256: string;
    reviewStatus: "uploaded" | "accepted" | "rejected";
    reasonCode?:
      | (
          | "DOCUMENT_UNREADABLE"
          | "KYC_DOCUMENT_MISMATCH"
          | "DOCUMENT_EXPIRED"
          | "INFORMATION_MISMATCH"
          | "OTHER"
        )
      | null;
  }[];
  panCheck: {
    status: "active" | "inactive";
    name: string;
    submittedName: string;
    nameMatch: "match" | "mismatch" | "unavailable";
    declaration: {
      name: string;
      acceptedAt: string;
    } | null;
  } | null;
  aadhaarOtp: {
    sessionRef: string;
    aadhaarMasked: string;
    expiresAt: string;
    resendAvailableAt: string | null;
    sendsLeft: number;
  } | null;
  aadhaar: {
    aadhaarMasked: string;
    name: string;
    dob: string;
    address: {
      line1: string;
      line2?: string;
      pincode: string;
      state: string;
      district: string;
      tehsil: string;
    };
    photoPresent: boolean;
  } | null;
  wallet:
    | (
        | ({
            attemptId: string;
            redirectUrl: string;
            status: "pending";
            failureCode: null | null;
            identity: null | null;
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            status: "success";
            failureCode: null | null;
            identity: {
              aadhaarMasked: string;
              name: string;
              dob: string;
              address: {
                line1: string;
                line2?: string;
                pincode: string;
                state: string;
                district: string;
                tehsil: string;
              };
              photoPresent: boolean;
            };
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            status: "failed";
            failureCode: "WALLET_DECLINED";
            identity: null | null;
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            status: "cancelled";
            failureCode: "CANCELLED";
            identity: null | null;
          } | null)
      )
    | null;
  gstinCheck: {
    /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
    gstin: string;
    status: "active" | "inactive";
    legalName: string;
  } | null;
  bankCheck:
    | (
        | ({
            attemptId: string;
            accountMasked: string;
            ifsc: string;
            holderName: string;
            status: "pending";
            returnedName: null | null;
            nameMatch: null | null;
            score: null | null;
            mismatchAcceptedAt: null | null;
            failureCode: null | null;
          } | null)
        | ({
            attemptId: string;
            accountMasked: string;
            ifsc: string;
            holderName: string;
            status: "failed";
            returnedName: null | null;
            nameMatch: null | null;
            score: null | null;
            mismatchAcceptedAt: null | null;
            failureCode: string;
          } | null)
        | ({
            attemptId: string;
            accountMasked: string;
            ifsc: string;
            holderName: string;
            status: "success";
            returnedName: string;
            nameMatch: "match" | "mismatch";
            score: number;
            mismatchAcceptedAt: string | null;
            failureCode: null | null;
          } | null)
      )
    | null;
  bankOcr:
    | (
        | ({
            documentId: string;
            status: "success";
            fields: {
              accountNumber: string;
              ifsc: string;
              holderName: string;
            };
          } | null)
        | ({
            documentId: string;
            status: "failed";
            fields: null | null;
          } | null)
      )
    | null;
  agreementConsent: {
    termsVersion: string;
    acceptedAt: string;
  } | null;
  agreement: {
    documentId: string;
    sizeBytes: number;
    sha256: string;
  } | null;
  esign:
    | (
        | ({
            attemptId: string;
            redirectUrl: string;
            status: "pending";
            failureCode: null | null;
            signedDocument: null | null;
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            status: "success";
            failureCode: null | null;
            signedDocument: {
              documentId: string;
              label: string;
              contentType:
                "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
              sizeBytes: number;
              uploadedAt: string;
              type: "signed_agreement";
              sha256: string;
              reviewStatus: "uploaded" | "accepted" | "rejected";
              reasonCode?:
                | (
                    | "DOCUMENT_UNREADABLE"
                    | "KYC_DOCUMENT_MISMATCH"
                    | "DOCUMENT_EXPIRED"
                    | "INFORMATION_MISMATCH"
                    | "OTHER"
                  )
                | null;
            };
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            status: "failed";
            failureCode: "ESIGN_FAILED";
            signedDocument: null | null;
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            status: "cancelled";
            failureCode: "CANCELLED";
            signedDocument: null | null;
          } | null)
      )
    | null;
  mobileMasked: string;
  emailVerified: boolean;
  currentStep:
    | "email"
    | "pan"
    | "pan_declaration"
    | "personal"
    | "aadhaar"
    | "address"
    | "declarations"
    | "business"
    | "documents"
    | "bank"
    | "bank_mismatch"
    | "corrections"
    | "review"
    | "esign"
    | "submit"
    | "submitted";
  completedSteps: (
    | "email"
    | "pan"
    | "pan_declaration"
    | "personal"
    | "aadhaar"
    | "address"
    | "declarations"
    | "business"
    | "documents"
    | "bank"
    | "bank_mismatch"
    | "corrections"
    | "review"
    | "esign"
    | "submit"
    | "submitted"
  )[];
  allowedNextSteps: (
    | "email"
    | "pan"
    | "pan_declaration"
    | "personal"
    | "aadhaar"
    | "address"
    | "declarations"
    | "business"
    | "documents"
    | "bank"
    | "bank_mismatch"
    | "corrections"
    | "review"
    | "esign"
    | "submit"
    | "submitted"
  )[];
  editableSections: ("personal" | "address" | "declarations" | "business")[];
  allowedDocumentTypes: (
    | "pan_card"
    | "aadhaar_front"
    | "aadhaar_back"
    | "business_proof"
    | "shop_photo"
    | "selfie_with_store"
    | "bank_proof"
  )[];
  requiredDocumentTypes: (
    | "pan_card"
    | "aadhaar_front"
    | "aadhaar_back"
    | "business_proof"
    | "shop_photo"
    | "selfie_with_store"
    | "bank_proof"
  )[];
  readyToSubmit: boolean;
  support?: {
    phone?: string;
    email?: string;
  };
};
export type CheckOnboardingPanApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    name: string;
  };
};
export type DeclareOnboardingPanNameApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type DeclareOnboardingPanNameApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    name: string;
    consent: true;
  };
};
export type StartOnboardingAadhaarOtpApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type StartOnboardingAadhaarOtpApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    aadhaar: string;
    consent: true;
  };
};
export type ResendOnboardingAadhaarOtpApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type ResendOnboardingAadhaarOtpApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    sessionRef: string;
  };
};
export type VerifyOnboardingAadhaarOtpApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type VerifyOnboardingAadhaarOtpApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    sessionRef: string;
    otp: string;
  };
};
export type StartOnboardingWalletApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type StartOnboardingWalletApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    consent: true;
  };
};
export type GetOnboardingWalletApiResponse =
  | /** status 200 Default Response */ {
      attemptId: string;
      redirectUrl: string;
      status: "pending";
      failureCode: null | null;
      identity: null | null;
    }
  | {
      attemptId: string;
      redirectUrl: string;
      status: "success";
      failureCode: null | null;
      identity: {
        aadhaarMasked: string;
        name: string;
        dob: string;
        address: {
          line1: string;
          line2?: string;
          pincode: string;
          state: string;
          district: string;
          tehsil: string;
        };
        photoPresent: boolean;
      };
    }
  | {
      attemptId: string;
      redirectUrl: string;
      status: "failed";
      failureCode: "WALLET_DECLINED";
      identity: null | null;
    }
  | {
      attemptId: string;
      redirectUrl: string;
      status: "cancelled";
      failureCode: "CANCELLED";
      identity: null | null;
    };
export type GetOnboardingWalletApiArg = {
  attemptId: string;
};
export type CheckOnboardingGstinApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type CheckOnboardingGstinApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
  };
};
export type StartOnboardingBankCheckApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type StartOnboardingBankCheckApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    accountNumber: string;
    ifsc: string;
    holderName: string;
  };
};
export type GetOnboardingBankCheckApiResponse =
  | /** status 200 Default Response */ {
      attemptId: string;
      accountMasked: string;
      ifsc: string;
      holderName: string;
      status: "pending";
      returnedName: null | null;
      nameMatch: null | null;
      score: null | null;
      mismatchAcceptedAt: null | null;
      failureCode: null | null;
    }
  | {
      attemptId: string;
      accountMasked: string;
      ifsc: string;
      holderName: string;
      status: "failed";
      returnedName: null | null;
      nameMatch: null | null;
      score: null | null;
      mismatchAcceptedAt: null | null;
      failureCode: string;
    }
  | {
      attemptId: string;
      accountMasked: string;
      ifsc: string;
      holderName: string;
      status: "success";
      returnedName: string;
      nameMatch: "match" | "mismatch";
      score: number;
      mismatchAcceptedAt: string | null;
      failureCode: null | null;
    };
export type GetOnboardingBankCheckApiArg = {
  attemptId: string;
};
export type AcceptOnboardingBankMismatchApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type AcceptOnboardingBankMismatchApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    attemptId: string;
    consent: true;
  };
};
export type RunOnboardingBankOcrApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type RunOnboardingBankOcrApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    documentId: string;
  };
};
export type ConsentOnboardingAgreementApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type ConsentOnboardingAgreementApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    termsVersion: string;
    consent: true;
  };
};
export type GenerateOnboardingAgreementApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type GenerateOnboardingAgreementApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
  };
};
export type DownloadOnboardingAgreementApiResponse =
  /** status 200 The file with its own content type */ Blob;
export type DownloadOnboardingAgreementApiArg = {
  documentId: string;
};
export type StartOnboardingEsignApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type StartOnboardingEsignApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
  };
};
export type GetOnboardingEsignApiResponse =
  | /** status 200 Default Response */ {
      attemptId: string;
      redirectUrl: string;
      status: "pending";
      failureCode: null | null;
      signedDocument: null | null;
    }
  | {
      attemptId: string;
      redirectUrl: string;
      status: "success";
      failureCode: null | null;
      signedDocument: {
        documentId: string;
        label: string;
        contentType:
          "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
        sizeBytes: number;
        uploadedAt: string;
        type: "signed_agreement";
        sha256: string;
        reviewStatus: "uploaded" | "accepted" | "rejected";
        reasonCode?:
          | (
              | "DOCUMENT_UNREADABLE"
              | "KYC_DOCUMENT_MISMATCH"
              | "DOCUMENT_EXPIRED"
              | "INFORMATION_MISMATCH"
              | "OTHER"
            )
          | null;
      };
    }
  | {
      attemptId: string;
      redirectUrl: string;
      status: "failed";
      failureCode: "ESIGN_FAILED";
      signedDocument: null | null;
    }
  | {
      attemptId: string;
      redirectUrl: string;
      status: "cancelled";
      failureCode: "CANCELLED";
      signedDocument: null | null;
    };
export type GetOnboardingEsignApiArg = {
  attemptId: string;
};
export type UploadOnboardingDocumentApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type UploadOnboardingDocumentApiArg = {
  type:
    | "pan_card"
    | "aadhaar_front"
    | "aadhaar_back"
    | "business_proof"
    | "shop_photo"
    | "selfie_with_store"
    | "bank_proof";
  expectedVersion: number;
  "idempotency-key": string;
  body: Blob;
};
export type DownloadOnboardingDocumentApiResponse =
  /** status 200 The file with its own content type */ Blob;
export type DownloadOnboardingDocumentApiArg = {
  documentId: string;
};
export type SubmitOnboardingApplicationApiResponse =
  /** status 200 Default Response */ {
    applicationId: string;
    panMasked: string | null;
    agentType: "agent" | "distributor";
    locale: "en" | "hi";
    version: number;
    status: "draft" | "submitted";
    sourceReviewId: string | null;
    reviewId: string | null;
    reviewStatus: ("pending" | "approved" | "rejected") | null;
    corrections: (
      | {
          kind: "section";
          key:
            | "personal"
            | "address"
            | "declarations"
            | "business"
            | "pan"
            | "aadhaar"
            | "bank";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
      | {
          kind: "document";
          key:
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "business_proof"
            | "shop_photo"
            | "selfie_with_store"
            | "bank_proof"
            | "signed_agreement";
          /** Stable field key from the onboarding section schema, e.g. personal.dob or bank.ifsc. */
          field?: string;
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
          remark?: string;
        }
    )[];
    correctedSections: (
      | "personal"
      | "address"
      | "declarations"
      | "business"
      | "pan"
      | "aadhaar"
      | "bank"
    )[];
    sections: {
      personal?: {
        name: string;
        dob: string;
        email: string;
        gender?: "male" | "female" | "other";
        education?: string;
        maritalStatus?: string;
        religion?: string;
        referralCode?: string;
        employeeCode?: string;
      };
      address?: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
        gstin?: string;
      };
    };
    documents: {
      documentId: string;
      label: string;
      contentType:
        "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      sizeBytes: number;
      uploadedAt: string;
      type:
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "business_proof"
        | "shop_photo"
        | "selfie_with_store"
        | "bank_proof"
        | "signed_agreement";
      sha256: string;
      reviewStatus: "uploaded" | "accepted" | "rejected";
      reasonCode?:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
    }[];
    panCheck: {
      status: "active" | "inactive";
      name: string;
      submittedName: string;
      nameMatch: "match" | "mismatch" | "unavailable";
      declaration: {
        name: string;
        acceptedAt: string;
      } | null;
    } | null;
    aadhaarOtp: {
      sessionRef: string;
      aadhaarMasked: string;
      expiresAt: string;
      resendAvailableAt: string | null;
      sendsLeft: number;
    } | null;
    aadhaar: {
      aadhaarMasked: string;
      name: string;
      dob: string;
      address: {
        line1: string;
        line2?: string;
        pincode: string;
        state: string;
        district: string;
        tehsil: string;
      };
      photoPresent: boolean;
    } | null;
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              identity: {
                aadhaarMasked: string;
                name: string;
                dob: string;
                address: {
                  line1: string;
                  line2?: string;
                  pincode: string;
                  state: string;
                  district: string;
                  tehsil: string;
                };
                photoPresent: boolean;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
            } | null)
        )
      | null;
    gstinCheck: {
      /** GSTIN with the embedded PAN masked, for example 29XXXXXX123A1Z0. */
      gstin: string;
      status: "active" | "inactive";
      legalName: string;
    } | null;
    bankCheck:
      | (
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "pending";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: null | null;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "failed";
              returnedName: null | null;
              nameMatch: null | null;
              score: null | null;
              mismatchAcceptedAt: null | null;
              failureCode: string;
            } | null)
          | ({
              attemptId: string;
              accountMasked: string;
              ifsc: string;
              holderName: string;
              status: "success";
              returnedName: string;
              nameMatch: "match" | "mismatch";
              score: number;
              mismatchAcceptedAt: string | null;
              failureCode: null | null;
            } | null)
        )
      | null;
    bankOcr:
      | (
          | ({
              documentId: string;
              status: "success";
              fields: {
                accountNumber: string;
                ifsc: string;
                holderName: string;
              };
            } | null)
          | ({
              documentId: string;
              status: "failed";
              fields: null | null;
            } | null)
        )
      | null;
    agreementConsent: {
      termsVersion: string;
      acceptedAt: string;
    } | null;
    agreement: {
      documentId: string;
      sizeBytes: number;
      sha256: string;
    } | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "success";
              failureCode: null | null;
              signedDocument: {
                documentId: string;
                label: string;
                contentType:
                  "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
                sizeBytes: number;
                uploadedAt: string;
                type: "signed_agreement";
                sha256: string;
                reviewStatus: "uploaded" | "accepted" | "rejected";
                reasonCode?:
                  | (
                      | "DOCUMENT_UNREADABLE"
                      | "KYC_DOCUMENT_MISMATCH"
                      | "DOCUMENT_EXPIRED"
                      | "INFORMATION_MISMATCH"
                      | "OTHER"
                    )
                  | null;
              };
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
            } | null)
        )
      | null;
    mobileMasked: string;
    emailVerified: boolean;
    currentStep:
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted";
    completedSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    allowedNextSteps: (
      | "email"
      | "pan"
      | "pan_declaration"
      | "personal"
      | "aadhaar"
      | "address"
      | "declarations"
      | "business"
      | "documents"
      | "bank"
      | "bank_mismatch"
      | "corrections"
      | "review"
      | "esign"
      | "submit"
      | "submitted"
    )[];
    editableSections: ("personal" | "address" | "declarations" | "business")[];
    allowedDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "business_proof"
      | "shop_photo"
      | "selfie_with_store"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type SubmitOnboardingApplicationApiArg = {
  "idempotency-key": string;
  body: {
    expectedVersion: number;
    consentTimestamp: string;
  };
};
export type GetCreditAccountsApiResponse = /** status 200 Default Response */ {
  accounts: {
    bankName: string;
    accountLast4: string;
    id: string;
    ifsc: string;
    modes: ("neft" | "rtgs" | "imps" | "cash")[];
  }[];
  limits: {
    minAmount: number;
    maxAmount: number;
  };
};
export type GetCreditAccountsApiArg = void;
export type ListCreditDepositBanksApiResponse =
  /** status 200 Default Response */ {
    banks: {
      id: string;
      bankName: string;
      accountLast4: string;
      ifsc: string;
      modes: ("neft" | "rtgs" | "imps" | "cash" | "cheque")[];
      depositDetails: {
        accountNumber: string;
        accountHolder: string;
        accountBranch: string;
        challanTemplate: ("pnb" | "indian_bank") | null;
        instructions: string;
      } | null;
      hasCashBranches: boolean;
    }[];
  };
export type ListCreditDepositBanksApiArg = void;
export type ListCreditDepositBranchesApiResponse =
  /** status 200 Default Response */ {
    items: {
      name: string;
      city: string;
      state: string;
      address: string;
      pinCode: string;
    }[];
    nextOffset: number | null;
  };
export type ListCreditDepositBranchesApiArg = {
  search?: string;
  offset?: number;
  id: string;
};
export type UploadCreditSlipApiResponse = /** status 201 Default Response */ {
  slipId: string;
};
export type UploadCreditSlipApiArg = {
  body: Blob;
};
export type CreateCreditRequestApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      account: {
        bankName: string;
        accountLast4: string;
      };
      mode: "neft" | "rtgs" | "imps" | "cash";
      amount: number;
      utrLast4: string | null;
      depositDate: string;
      branch: string | null;
      remarks: string | null;
      hasSlip: boolean;
      state: "pending" | "success" | "failed";
      reason: {
        code:
          | "INSUFFICIENT_BALANCE"
          | "LIMIT_EXCEEDED"
          | "PARTNER_DECLINED"
          | "PARTNER_TIMEOUT"
          | "PARTNER_REVERSED"
          | "DEADLINE_EXCEEDED"
          | "UTR_NOT_FOUND"
          | "AMOUNT_MISMATCH"
          | "DUPLICATE_UTR"
          | "CANCELLED"
          | "CORE_REJECTED"
          | "CORE_UNAVAILABLE";
      } | null;
      createdAt: string;
      updatedAt: string;
      decidedAt: string | null;
    }
  | /** status 201 Default Response */ {
      id: string;
      account: {
        bankName: string;
        accountLast4: string;
      };
      mode: "neft" | "rtgs" | "imps" | "cash";
      amount: number;
      utrLast4: string | null;
      depositDate: string;
      branch: string | null;
      remarks: string | null;
      hasSlip: boolean;
      state: "pending" | "success" | "failed";
      reason: {
        code:
          | "INSUFFICIENT_BALANCE"
          | "LIMIT_EXCEEDED"
          | "PARTNER_DECLINED"
          | "PARTNER_TIMEOUT"
          | "PARTNER_REVERSED"
          | "DEADLINE_EXCEEDED"
          | "UTR_NOT_FOUND"
          | "AMOUNT_MISMATCH"
          | "DUPLICATE_UTR"
          | "CANCELLED"
          | "CORE_REJECTED"
          | "CORE_UNAVAILABLE";
      } | null;
      createdAt: string;
      updatedAt: string;
      decidedAt: string | null;
    };
export type CreateCreditRequestApiArg = {
  "idempotency-key": string;
  traceparent?: string;
  body:
    | {
        accountId: string;
        amount: number;
        depositDate: string;
        remarks?: string;
        slipId?: string;
        mode: "neft" | "rtgs" | "imps";
        utr: string;
      }
    | {
        accountId: string;
        amount: number;
        depositDate: string;
        remarks?: string;
        slipId?: string;
        mode: "cash";
        utr?: string;
        branch?: string;
      };
};
export type ListCreditRequestsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    account: {
      bankName: string;
      accountLast4: string;
    };
    mode: "neft" | "rtgs" | "imps" | "cash";
    amount: number;
    utrLast4: string | null;
    depositDate: string;
    branch: string | null;
    remarks: string | null;
    hasSlip: boolean;
    state: "pending" | "success" | "failed";
    reason: {
      code:
        | "INSUFFICIENT_BALANCE"
        | "LIMIT_EXCEEDED"
        | "PARTNER_DECLINED"
        | "PARTNER_TIMEOUT"
        | "PARTNER_REVERSED"
        | "DEADLINE_EXCEEDED"
        | "UTR_NOT_FOUND"
        | "AMOUNT_MISMATCH"
        | "DUPLICATE_UTR"
        | "CANCELLED"
        | "CORE_REJECTED"
        | "CORE_UNAVAILABLE";
    } | null;
    createdAt: string;
    updatedAt: string;
    decidedAt: string | null;
  }[];
  nextCursor: string | null;
};
export type ListCreditRequestsApiArg = {
  from: string;
  to: string;
  state?: "pending" | "success" | "failed";
  cursor?: string;
};
export type GetCreditRequestApiResponse = /** status 200 Default Response */ {
  id: string;
  account: {
    bankName: string;
    accountLast4: string;
  };
  mode: "neft" | "rtgs" | "imps" | "cash";
  amount: number;
  utrLast4: string | null;
  depositDate: string;
  branch: string | null;
  remarks: string | null;
  hasSlip: boolean;
  state: "pending" | "success" | "failed";
  reason: {
    code:
      | "INSUFFICIENT_BALANCE"
      | "LIMIT_EXCEEDED"
      | "PARTNER_DECLINED"
      | "PARTNER_TIMEOUT"
      | "PARTNER_REVERSED"
      | "DEADLINE_EXCEEDED"
      | "UTR_NOT_FOUND"
      | "AMOUNT_MISMATCH"
      | "DUPLICATE_UTR"
      | "CANCELLED"
      | "CORE_REJECTED"
      | "CORE_UNAVAILABLE";
  } | null;
  createdAt: string;
  updatedAt: string;
  decidedAt: string | null;
};
export type GetCreditRequestApiArg = {
  id: string;
};
export type CancelCreditRequestApiResponse =
  /** status 200 Default Response */ {
    id: string;
    account: {
      bankName: string;
      accountLast4: string;
    };
    mode: "neft" | "rtgs" | "imps" | "cash";
    amount: number;
    utrLast4: string | null;
    depositDate: string;
    branch: string | null;
    remarks: string | null;
    hasSlip: boolean;
    state: "pending" | "success" | "failed";
    reason: {
      code:
        | "INSUFFICIENT_BALANCE"
        | "LIMIT_EXCEEDED"
        | "PARTNER_DECLINED"
        | "PARTNER_TIMEOUT"
        | "PARTNER_REVERSED"
        | "DEADLINE_EXCEEDED"
        | "UTR_NOT_FOUND"
        | "AMOUNT_MISMATCH"
        | "DUPLICATE_UTR"
        | "CANCELLED"
        | "CORE_REJECTED"
        | "CORE_UNAVAILABLE";
    } | null;
    createdAt: string;
    updatedAt: string;
    decidedAt: string | null;
  };
export type CancelCreditRequestApiArg = {
  id: string;
};
export type GetHomeApiResponse = /** status 200 Default Response */ {
  tiles: {
    code:
      | "recharge"
      | "bbps"
      | "bc"
      | "settlement"
      | "aeps"
      | "upi"
      | "pg"
      | "insurance"
      | "cms"
      | "network";
    titleKey: string;
    icon: string;
    route: string;
    remote: string;
    available: boolean;
    incident: {
      status: "operational" | "degraded" | "down";
      message: string | null;
    } | null;
  }[];
  banners: {
    id: string;
    title: string;
    body: string;
    linkRoute: string | null;
  }[];
  notices: {
    id: string;
    title: string;
    body: string;
    severity: "critical" | "warning" | "info";
    publishedAt?: string;
  }[];
  recentTransactions: {
    id: string;
    service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
    amount: number;
    state: "pending" | "success" | "failed" | "reversed";
    createdAt: string;
  }[];
};
export type GetHomeApiArg = void;
export type GetDashboardSummaryApiResponse =
  /** status 200 Default Response */ {
    asOf: string;
    today: {
      volume: number;
      count: number;
      success: number;
      pending: number;
      failed: number;
      reversed: number;
      successRate: number | null;
    };
    yesterday: {
      volume: number;
      count: number;
    };
    last7Days: {
      volume: number;
      count: number;
      date: string;
      success: number;
      failed: number;
    }[];
    serviceMix: {
      volume: number;
      count: number;
      service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
    }[];
    todayReview: {
      service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
      pending: number;
      failed: number;
    }[];
  };
export type GetDashboardSummaryApiArg = void;
export type GetProfileApiResponse = /** status 200 Default Response */ {
  id: string;
  name: string;
  mobile: string;
  status: string;
  role: string;
  createdAt: string;
  entitlements: string[];
  factors: {
    pinSet: boolean;
    tpinSet: boolean;
    tpinChangedAt: string | null;
  };
  moneyBlockedUntil: string | null;
};
export type GetProfileApiArg = void;
export type ListDownloadsApiResponse = /** status 200 Default Response */ {
  groups: {
    category: string;
    items: {
      id: string;
      title: string;
      service: string | null;
      description: string;
      contentType:
        "application/pdf" | "image/png" | "image/jpeg" | "application/zip";
      size: number;
    }[];
  }[];
};
export type ListDownloadsApiArg = void;
export type GetProfileDetailsApiResponse = /** status 200 Default Response */ {
  ownerName: string;
  mobileLast4: string;
  businessName: string | null;
  email: string | null;
  address: {
    line1: string;
    line2: string | null;
    pinCode: string;
    postOffice: string;
    district: string;
    state: string;
  } | null;
  updatedAt: string | null;
};
export type GetProfileDetailsApiArg = void;
export type UpdateProfileDetailsApiResponse =
  /** status 200 Default Response */ {
    ownerName: string;
    mobileLast4: string;
    businessName: string | null;
    email: string | null;
    address: {
      line1: string;
      line2: string | null;
      pinCode: string;
      postOffice: string;
      district: string;
      state: string;
    } | null;
    updatedAt: string | null;
  };
export type UpdateProfileDetailsApiArg = {
  body: {
    businessName: string;
    email?: string | null;
    line1: string;
    line2?: string | null;
    pinCode: string;
    postOffice: string;
  };
};
export type LookupPostalCodeApiResponse = /** status 200 Default Response */ {
  pinCode: string;
  offices: {
    postOffice: string;
    district: string;
    state: string;
  }[];
};
export type LookupPostalCodeApiArg = {
  pinCode: string;
};
export type GetIibfCertificateApiResponse = /** status 200 Default Response */ {
  status: "not_uploaded" | "pending_review" | "approved" | "rejected";
  contentType: ("image/png" | "image/jpeg" | "application/pdf") | null;
  size: number | null;
  uploadedAt: string | null;
  reviewReason: string | null;
};
export type GetIibfCertificateApiArg = void;
export type UploadIibfCertificateApiResponse =
  /** status 201 Default Response */ {
    status: "not_uploaded" | "pending_review" | "approved" | "rejected";
    contentType: ("image/png" | "image/jpeg" | "application/pdf") | null;
    size: number | null;
    uploadedAt: string | null;
    reviewReason: string | null;
  };
export type UploadIibfCertificateApiArg = {
  body: Blob;
};
export type GetProfileReferralsApiResponse =
  /** status 200 Default Response */ {
    code: string;
    total: number;
    items: {
      name: string;
      mobileLast4: string;
      status: string;
      joinedAt: string;
    }[];
    hasMore: boolean;
  };
export type GetProfileReferralsApiArg = {
  page?: number;
};
export type GetProfileTermsApiResponse = /** status 200 Default Response */ {
  documents: {
    document: "terms" | "referral_terms";
    currentVersion: string;
    acceptedVersion: string | null;
    acceptedAt: string | null;
  }[];
};
export type GetProfileTermsApiArg = void;
export type AcceptProfileTermsApiResponse = /** status 200 Default Response */ {
  documents: {
    document: "terms" | "referral_terms";
    currentVersion: string;
    acceptedVersion: string | null;
    acceptedAt: string | null;
  }[];
};
export type AcceptProfileTermsApiArg = {
  body: {
    document: "terms" | "referral_terms";
    version: string;
  };
};
export const {
  useGetHealthzQuery,
  useGetReadyzQuery,
  useIssueCaptchaQuery,
  useLoginMutation,
  useGetMeQuery,
  useLogoutMutation,
  useGetPendingFactorQuery,
  useIssueFactorOtpMutation,
  useVerifyFactorOtpMutation,
  useVerifyFactorPinMutation,
  useSetupPinMutation,
  useSetupTpinMutation,
  useChangePasswordMutation,
  useChangePinMutation,
  useIssueTpinChangeOtpMutation,
  useChangeTpinMutation,
  useRecoverPasswordMutation,
  useVerifyRecoveryPasswordMutation,
  useResetPasswordMutation,
  useRecoverPinMutation,
  useVerifyRecoveryPinMutation,
  useResetPinMutation,
  useListLoginHistoryQuery,
  useListActiveSessionsQuery,
  useRevokeSessionsMutation,
  useRegisterPushTokenMutation,
  useDeletePushTokenMutation,
  useListSupportTicketsQuery,
  useCreateSupportTicketMutation,
  useCreateTransactionMutation,
  useListTransactionsQuery,
  useStreamTransactionsQuery,
  useGetTransactionQuery,
  useListReportQuery,
  useListRefundsQuery,
  useGetRefundQuery,
  useGetCommissionPlanQuery,
  useGetCommissionEarningsQuery,
  useGetWalletQuery,
  useGetWalletStatementQuery,
  useListRechargeOperatorsQuery,
  useListRechargeCirclesQuery,
  useLookupRechargeNumberQuery,
  useListRechargePlansQuery,
  useListBbpsCategoriesQuery,
  useListBbpsBillersQuery,
  useFetchBbpsBillMutation,
  useGetDmtSenderQuery,
  useRegisterDmtSenderMutation,
  useVerifyDmtSenderMutation,
  useStartDmtKycOtpMutation,
  useVerifyDmtKycOtpMutation,
  useSubmitDmtKycBiometricMutation,
  useListDmtBeneficiariesQuery,
  useAddDmtBeneficiaryMutation,
  useDeleteDmtBeneficiaryMutation,
  useLookupDmtIfscQuery,
  useQuoteDmtMutation,
  useListSettlementAccountsQuery,
  useAddSettlementAccountMutation,
  useDeleteSettlementAccountMutation,
  useQuoteSettlementMutation,
  useLookupSettlementIfscQuery,
  useListAepsBanksQuery,
  useGetAepsAuthenticationQuery,
  useAuthenticateAepsAgentMutation,
  useListDeviceCatalogueQuery,
  useListDeviceBookingsQuery,
  useCreateDeviceBookingMutation,
  useGetDeviceBookingQuery,
  useGetAgentKycQuery,
  useStartAgentKycOtpMutation,
  useResendAgentKycOtpMutation,
  useVerifyAgentKycOtpMutation,
  useSubmitAgentKycBiometricMutation,
  useListPartnerKycQuery,
  useGetAgentKycRecordQuery,
  useDownloadKycDocumentQuery,
  useGetPartnerKycRecordQuery,
  useDownloadPartnerKycDocumentQuery,
  useListSubAgentStatesQuery,
  useListSubAgentsQuery,
  useCreateSubAgentMutation,
  useGetSubAgentQuery,
  useSetSubAgentStatusMutation,
  useUpdateSubAgentServicesMutation,
  useGetUpiLimitsQuery,
  useQuoteUpiMutation,
  useListUpiCollectionsQuery,
  useCreateUpiCollectionMutation,
  useGetUpiCollectionQuery,
  useCancelUpiCollectionMutation,
  useGetPgConfigQuery,
  useLookupPgBinMutation,
  useQuotePgMutation,
  useListPgPaymentsQuery,
  useGetPgPaymentQuery,
  useListPgAccountsQuery,
  useAddPgAccountMutation,
  useVerifyPgAccountMutation,
  useSetPgAccountStatusMutation,
  useCreatePgSessionMutation,
  useListCmsBillersQuery,
  useFetchCmsReferenceMutation,
  useQuoteCmsPaymentMutation,
  useListCmsPaymentsQuery,
  usePayCmsMutation,
  useGetCmsPaymentQuery,
  useListNetworkMembersQuery,
  useLookupNetworkRecipientMutation,
  useQuoteNetworkTransferMutation,
  useListNetworkTransfersQuery,
  useCreateNetworkTransferMutation,
  useGetNetworkTransferQuery,
  useGetNetworkConsentQuery,
  useSetNetworkConsentMutation,
  useListInsuranceRenewalsQuery,
  useFetchLicPolicyMutation,
  useQuoteLicPremiumMutation,
  useListLicPaymentsQuery,
  usePayLicPremiumMutation,
  useGetLicPaymentQuery,
  useStartOnboardingSessionMutation,
  useStartRekycSessionMutation,
  useResendOnboardingOtpMutation,
  useVerifyOnboardingOtpMutation,
  useLogoutOnboardingApplicantMutation,
  useGetOnboardingApplicationQuery,
  useGetOnboardingStatusQuery,
  useSaveOnboardingSectionMutation,
  useStartOnboardingEmailOtpMutation,
  useVerifyOnboardingEmailOtpMutation,
  useLookupOnboardingPincodeQuery,
  useLookupOnboardingIfscQuery,
  useCheckOnboardingPanMutation,
  useDeclareOnboardingPanNameMutation,
  useStartOnboardingAadhaarOtpMutation,
  useResendOnboardingAadhaarOtpMutation,
  useVerifyOnboardingAadhaarOtpMutation,
  useStartOnboardingWalletMutation,
  useGetOnboardingWalletQuery,
  useCheckOnboardingGstinMutation,
  useStartOnboardingBankCheckMutation,
  useGetOnboardingBankCheckQuery,
  useAcceptOnboardingBankMismatchMutation,
  useRunOnboardingBankOcrMutation,
  useConsentOnboardingAgreementMutation,
  useGenerateOnboardingAgreementMutation,
  useDownloadOnboardingAgreementQuery,
  useStartOnboardingEsignMutation,
  useGetOnboardingEsignQuery,
  useUploadOnboardingDocumentMutation,
  useDownloadOnboardingDocumentQuery,
  useSubmitOnboardingApplicationMutation,
  useGetCreditAccountsQuery,
  useListCreditDepositBanksQuery,
  useListCreditDepositBranchesQuery,
  useUploadCreditSlipMutation,
  useCreateCreditRequestMutation,
  useListCreditRequestsQuery,
  useGetCreditRequestQuery,
  useCancelCreditRequestMutation,
  useGetHomeQuery,
  useGetDashboardSummaryQuery,
  useGetProfileQuery,
  useListDownloadsQuery,
  useGetProfileDetailsQuery,
  useUpdateProfileDetailsMutation,
  useLookupPostalCodeQuery,
  useGetIibfCertificateQuery,
  useUploadIibfCertificateMutation,
  useGetProfileReferralsQuery,
  useGetProfileTermsQuery,
  useAcceptProfileTermsMutation,
} = injectedRtkApi;
