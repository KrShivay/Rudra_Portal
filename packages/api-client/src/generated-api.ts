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
      query: () => ({ url: `/portal/auth/v1/captcha` }),
    }),
    login: build.mutation<LoginApiResponse, LoginApiArg>({
      query: (queryArg) => ({
        url: `/portal/auth/v1/login`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getMe: build.query<GetMeApiResponse, GetMeApiArg>({
      query: () => ({ url: `/portal/auth/v1/me` }),
    }),
    logout: build.mutation<LogoutApiResponse, LogoutApiArg>({
      query: (queryArg) => ({
        url: `/portal/auth/v1/logout`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getPendingFactor: build.query<
      GetPendingFactorApiResponse,
      GetPendingFactorApiArg
    >({
      query: () => ({ url: `/portal/auth/v1/2fa` }),
    }),
    issueFactorOtp: build.mutation<
      IssueFactorOtpApiResponse,
      IssueFactorOtpApiArg
    >({
      query: () => ({ url: `/portal/auth/v1/2fa/otp`, method: "POST" }),
    }),
    verifyFactorOtp: build.mutation<
      VerifyFactorOtpApiResponse,
      VerifyFactorOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/auth/v1/2fa/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyFactorPin: build.mutation<
      VerifyFactorPinApiResponse,
      VerifyFactorPinApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/auth/v1/2fa/pin/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    setupPin: build.mutation<SetupPinApiResponse, SetupPinApiArg>({
      query: (queryArg) => ({
        url: `/portal/auth/v1/pin/setup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    setupTpin: build.mutation<SetupTpinApiResponse, SetupTpinApiArg>({
      query: (queryArg) => ({
        url: `/portal/auth/v1/tpin/setup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    changePassword: build.mutation<
      ChangePasswordApiResponse,
      ChangePasswordApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/auth/v1/password/change`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    changePin: build.mutation<ChangePinApiResponse, ChangePinApiArg>({
      query: (queryArg) => ({
        url: `/portal/auth/v1/pin/change`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    issueTpinChangeOtp: build.mutation<
      IssueTpinChangeOtpApiResponse,
      IssueTpinChangeOtpApiArg
    >({
      query: () => ({ url: `/portal/auth/v1/tpin/change/otp`, method: "POST" }),
    }),
    changeTpin: build.mutation<ChangeTpinApiResponse, ChangeTpinApiArg>({
      query: (queryArg) => ({
        url: `/portal/auth/v1/tpin/change`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    recoverPassword: build.mutation<
      RecoverPasswordApiResponse,
      RecoverPasswordApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/auth/v1/recovery/password`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyRecoveryPassword: build.mutation<
      VerifyRecoveryPasswordApiResponse,
      VerifyRecoveryPasswordApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/auth/v1/recovery/password/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    resetPassword: build.mutation<
      ResetPasswordApiResponse,
      ResetPasswordApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/auth/v1/recovery/password/reset`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    recoverPin: build.mutation<RecoverPinApiResponse, RecoverPinApiArg>({
      query: () => ({ url: `/portal/auth/v1/recovery/pin`, method: "POST" }),
    }),
    verifyRecoveryPin: build.mutation<
      VerifyRecoveryPinApiResponse,
      VerifyRecoveryPinApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/auth/v1/recovery/pin/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    resetPin: build.mutation<ResetPinApiResponse, ResetPinApiArg>({
      query: (queryArg) => ({
        url: `/portal/auth/v1/recovery/pin/reset`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listLoginHistory: build.query<
      ListLoginHistoryApiResponse,
      ListLoginHistoryApiArg
    >({
      query: () => ({ url: `/portal/auth/v1/me/login-history` }),
    }),
    listActiveSessions: build.query<
      ListActiveSessionsApiResponse,
      ListActiveSessionsApiArg
    >({
      query: () => ({ url: `/portal/auth/v1/me/sessions` }),
    }),
    revokeSessions: build.mutation<
      RevokeSessionsApiResponse,
      RevokeSessionsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/auth/v1/me/sessions/revoke`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    registerPushToken: build.mutation<
      RegisterPushTokenApiResponse,
      RegisterPushTokenApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/push/v1/push-tokens`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deletePushToken: build.mutation<
      DeletePushTokenApiResponse,
      DeletePushTokenApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/push/v1/push-tokens`,
        method: "DELETE",
        body: queryArg.body,
      }),
    }),
    lookupSupportTransaction: build.query<
      LookupSupportTransactionApiResponse,
      LookupSupportTransactionApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/support/v1/transactions/${queryArg.serviceCode}/${queryArg.transactionRef}`,
      }),
    }),
    listSupportTickets: build.query<
      ListSupportTicketsApiResponse,
      ListSupportTicketsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/support/v1/tickets`,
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
        url: `/portal/support/v1/tickets`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getSupportTicket: build.query<
      GetSupportTicketApiResponse,
      GetSupportTicketApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/support/v1/tickets/${queryArg.id}`,
      }),
    }),
    addSupportRemark: build.mutation<
      AddSupportRemarkApiResponse,
      AddSupportRemarkApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/support/v1/tickets/${queryArg.id}/remarks`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    createTransaction: build.mutation<
      CreateTransactionApiResponse,
      CreateTransactionApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/transactions/v1/transactions`,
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
        url: `/portal/transactions/v1/transactions`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          cursor: queryArg.cursor,
          service: queryArg.service,
        },
      }),
    }),
    streamTransactions: build.query<
      StreamTransactionsApiResponse,
      StreamTransactionsApiArg
    >({
      query: () => ({ url: `/portal/transactions/v1/transactions/events` }),
    }),
    getTransaction: build.query<
      GetTransactionApiResponse,
      GetTransactionApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/transactions/v1/transactions/${queryArg.id}`,
      }),
    }),
    listReport: build.query<ListReportApiResponse, ListReportApiArg>({
      query: (queryArg) => ({
        url: `/portal/reports/v1/reports`,
        params: {
          service: queryArg.service,
          from: queryArg["from"],
          to: queryArg.to,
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
        url: `/portal/transactions/v1/refunds`,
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
      query: (queryArg) => ({
        url: `/portal/transactions/v1/refunds/${queryArg.id}`,
      }),
    }),
    getCommissionPlan: build.query<
      GetCommissionPlanApiResponse,
      GetCommissionPlanApiArg
    >({
      query: () => ({ url: `/portal/commission/v1/commission/plan` }),
    }),
    getCommissionEarnings: build.query<
      GetCommissionEarningsApiResponse,
      GetCommissionEarningsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/commission/v1/commission/earnings`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
        },
      }),
    }),
    getWallet: build.query<GetWalletApiResponse, GetWalletApiArg>({
      query: () => ({ url: `/portal/wallet/v1/wallet` }),
    }),
    getWalletStatement: build.query<
      GetWalletStatementApiResponse,
      GetWalletStatementApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/wallet/v1/wallet/statement`,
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
        url: `/portal/recharge/v1/operators`,
        params: {
          kind: queryArg.kind,
        },
      }),
    }),
    listRechargeCircles: build.query<
      ListRechargeCirclesApiResponse,
      ListRechargeCirclesApiArg
    >({
      query: () => ({ url: `/portal/recharge/v1/circles` }),
    }),
    lookupRechargeNumber: build.query<
      LookupRechargeNumberApiResponse,
      LookupRechargeNumberApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/recharge/v1/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getRechargeSuggestions: build.query<
      GetRechargeSuggestionsApiResponse,
      GetRechargeSuggestionsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/recharge/v1/suggestions`,
        params: {
          number: queryArg["number"],
          operatorCode: queryArg.operatorCode,
          circleCode: queryArg.circleCode,
        },
      }),
    }),
    listRechargePlans: build.query<
      ListRechargePlansApiResponse,
      ListRechargePlansApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/recharge/v1/plans`,
        params: {
          operatorCode: queryArg.operatorCode,
          circleCode: queryArg.circleCode,
        },
      }),
    }),
    listOttPlans: build.query<ListOttPlansApiResponse, ListOttPlansApiArg>({
      query: (queryArg) => ({
        url: `/portal/recharge/v1/ott/plans`,
        params: {
          operatorCode: queryArg.operatorCode,
        },
      }),
    }),
    getDthCustomerInfo: build.mutation<
      GetDthCustomerInfoApiResponse,
      GetDthCustomerInfoApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/recharge/v1/dth/customer-info`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listBbpsCategories: build.query<
      ListBbpsCategoriesApiResponse,
      ListBbpsCategoriesApiArg
    >({
      query: () => ({ url: `/portal/bbps/v1/categories` }),
    }),
    listBbpsBillers: build.query<
      ListBbpsBillersApiResponse,
      ListBbpsBillersApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/bbps/v1/billers`,
        params: {
          category: queryArg.category,
          q: queryArg.q,
          cursor: queryArg.cursor,
        },
      }),
    }),
    quoteBbpsPayment: build.mutation<
      QuoteBbpsPaymentApiResponse,
      QuoteBbpsPaymentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/bbps/v1/payments/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    fetchBbpsBill: build.mutation<
      FetchBbpsBillApiResponse,
      FetchBbpsBillApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/bbps/v1/bills/fetch`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getBbpsConsent: build.query<
      GetBbpsConsentApiResponse,
      GetBbpsConsentApiArg
    >({
      query: () => ({ url: `/portal/bbps/v1/consent` }),
    }),
    submitBbpsConsent: build.mutation<
      SubmitBbpsConsentApiResponse,
      SubmitBbpsConsentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/bbps/v1/consent`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listBbpsComplaintReasons: build.query<
      ListBbpsComplaintReasonsApiResponse,
      ListBbpsComplaintReasonsApiArg
    >({
      query: () => ({ url: `/portal/bbps/v1/complaints/reasons` }),
    }),
    raiseBbpsComplaint: build.mutation<
      RaiseBbpsComplaintApiResponse,
      RaiseBbpsComplaintApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/bbps/v1/complaints`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listBbpsComplaints: build.query<
      ListBbpsComplaintsApiResponse,
      ListBbpsComplaintsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/bbps/v1/complaints`,
        params: {
          status: queryArg.status,
          search: queryArg.search,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    getDmtSender: build.query<GetDmtSenderApiResponse, GetDmtSenderApiArg>({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/senders/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getDmtConfig: build.query<GetDmtConfigApiResponse, GetDmtConfigApiArg>({
      query: () => ({ url: `/portal/dmt/v1/config` }),
    }),
    listDmtBanks: build.query<ListDmtBanksApiResponse, ListDmtBanksApiArg>({
      query: () => ({ url: `/portal/dmt/v1/banks` }),
    }),
    getDmtChunk: build.query<GetDmtChunkApiResponse, GetDmtChunkApiArg>({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/transfers/${queryArg.clientRef}/chunks/${queryArg.chunkId}`,
      }),
    }),
    registerDmtSender: build.mutation<
      RegisterDmtSenderApiResponse,
      RegisterDmtSenderApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/senders`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyDmtSender: build.mutation<
      VerifyDmtSenderApiResponse,
      VerifyDmtSenderApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/senders/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    startDmtKycOtp: build.mutation<
      StartDmtKycOtpApiResponse,
      StartDmtKycOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/senders/kyc/otp`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyDmtKycOtp: build.mutation<
      VerifyDmtKycOtpApiResponse,
      VerifyDmtKycOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/senders/kyc/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    submitDmtKycBiometric: build.mutation<
      SubmitDmtKycBiometricApiResponse,
      SubmitDmtKycBiometricApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/senders/kyc/biometric`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listDmtBeneficiaries: build.query<
      ListDmtBeneficiariesApiResponse,
      ListDmtBeneficiariesApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/senders/beneficiaries/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    addDmtBeneficiary: build.mutation<
      AddDmtBeneficiaryApiResponse,
      AddDmtBeneficiaryApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/senders/beneficiaries`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deleteDmtBeneficiary: build.mutation<
      DeleteDmtBeneficiaryApiResponse,
      DeleteDmtBeneficiaryApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/beneficiaries/${queryArg.id}`,
        method: "DELETE",
      }),
    }),
    lookupDmtIfsc: build.query<LookupDmtIfscApiResponse, LookupDmtIfscApiArg>({
      query: (queryArg) => ({ url: `/portal/dmt/v1/ifsc/${queryArg.ifsc}` }),
    }),
    quoteDmt: build.mutation<QuoteDmtApiResponse, QuoteDmtApiArg>({
      query: (queryArg) => ({
        url: `/portal/dmt/v1/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listSettlementAccounts: build.query<
      ListSettlementAccountsApiResponse,
      ListSettlementAccountsApiArg
    >({
      query: () => ({ url: `/portal/settlement/v1/accounts` }),
    }),
    addSettlementAccount: build.mutation<
      AddSettlementAccountApiResponse,
      AddSettlementAccountApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/settlement/v1/accounts`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    uploadSettlementSlip: build.mutation<
      UploadSettlementSlipApiResponse,
      UploadSettlementSlipApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/settlement/v1/slips`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    addManualSettlementAccount: build.mutation<
      AddManualSettlementAccountApiResponse,
      AddManualSettlementAccountApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/settlement/v1/accounts/manual`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listSettlementBanks: build.query<
      ListSettlementBanksApiResponse,
      ListSettlementBanksApiArg
    >({
      query: () => ({ url: `/portal/settlement/v1/banks` }),
    }),
    listSettlementBankStates: build.query<
      ListSettlementBankStatesApiResponse,
      ListSettlementBankStatesApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/settlement/v1/banks/${queryArg.bankId}/states`,
      }),
    }),
    listSettlementBankDistricts: build.query<
      ListSettlementBankDistrictsApiResponse,
      ListSettlementBankDistrictsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/settlement/v1/banks/${queryArg.bankId}/states/${queryArg.stateId}/districts`,
      }),
    }),
    listSettlementBankBranches: build.query<
      ListSettlementBankBranchesApiResponse,
      ListSettlementBankBranchesApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/settlement/v1/banks/${queryArg.bankId}/states/${queryArg.stateId}/districts/${queryArg.districtId}/branches`,
      }),
    }),
    deleteSettlementAccount: build.mutation<
      DeleteSettlementAccountApiResponse,
      DeleteSettlementAccountApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/settlement/v1/accounts/${queryArg.id}`,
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
        url: `/portal/settlement/v1/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    lookupSettlementIfsc: build.query<
      LookupSettlementIfscApiResponse,
      LookupSettlementIfscApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/settlement/v1/ifsc/${queryArg.ifsc}`,
      }),
    }),
    getAepsLimits: build.query<GetAepsLimitsApiResponse, GetAepsLimitsApiArg>({
      query: () => ({ url: `/portal/aeps/v1/limits` }),
    }),
    startAepsIntent: build.mutation<
      StartAepsIntentApiResponse,
      StartAepsIntentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/aeps/v1/intents`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    proveAepsIntent: build.mutation<
      ProveAepsIntentApiResponse,
      ProveAepsIntentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/aeps/v1/intents/${queryArg.intentId}/proofs`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listAepsBanks: build.query<ListAepsBanksApiResponse, ListAepsBanksApiArg>({
      query: () => ({ url: `/portal/aeps/v1/banks` }),
    }),
    getAepsAuthentication: build.query<
      GetAepsAuthenticationApiResponse,
      GetAepsAuthenticationApiArg
    >({
      query: () => ({ url: `/portal/aeps/v1/authentication` }),
    }),
    authenticateAepsAgent: build.mutation<
      AuthenticateAepsAgentApiResponse,
      AuthenticateAepsAgentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/aeps/v1/authenticate`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listRegistrations: build.query<
      ListRegistrationsApiResponse,
      ListRegistrationsApiArg
    >({
      query: () => ({ url: `/portal/registration/v1` }),
    }),
    getRegistrationStep: build.query<
      GetRegistrationStepApiResponse,
      GetRegistrationStepApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/registration/v1/${queryArg.option}`,
      }),
    }),
    submitRegistrationStep: build.mutation<
      SubmitRegistrationStepApiResponse,
      SubmitRegistrationStepApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/registration/v1/${queryArg.option}`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    listDeviceCatalogue: build.query<
      ListDeviceCatalogueApiResponse,
      ListDeviceCatalogueApiArg
    >({
      query: () => ({ url: `/portal/devices/v1/catalogue` }),
    }),
    listDeviceBookings: build.query<
      ListDeviceBookingsApiResponse,
      ListDeviceBookingsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/devices/v1/bookings`,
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
        url: `/portal/devices/v1/bookings`,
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
      query: (queryArg) => ({
        url: `/portal/devices/v1/bookings/${queryArg.id}`,
      }),
    }),
    listDeviceSubscriptions: build.query<
      ListDeviceSubscriptionsApiResponse,
      ListDeviceSubscriptionsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/devices/v1/subscriptions`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    lookupDispatchRecipient: build.mutation<
      LookupDispatchRecipientApiResponse,
      LookupDispatchRecipientApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/devices/v1/dispatch-recipients/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listDeviceDispatches: build.query<
      ListDeviceDispatchesApiResponse,
      ListDeviceDispatchesApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/devices/v1/dispatches`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    dispatchDevices: build.mutation<
      DispatchDevicesApiResponse,
      DispatchDevicesApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/devices/v1/dispatches`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getDeviceDispatch: build.query<
      GetDeviceDispatchApiResponse,
      GetDeviceDispatchApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/devices/v1/dispatches/${queryArg.id}`,
      }),
    }),
    findDeviceDispatch: build.query<
      FindDeviceDispatchApiResponse,
      FindDeviceDispatchApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/devices/v1/dispatches/by-key/${queryArg.key}`,
      }),
    }),
    getAgentKyc: build.query<GetAgentKycApiResponse, GetAgentKycApiArg>({
      query: () => ({ url: `/portal/kyc/v1` }),
    }),
    startAgentKycOtp: build.mutation<
      StartAgentKycOtpApiResponse,
      StartAgentKycOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/kyc/v1/otp`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    resendAgentKycOtp: build.mutation<
      ResendAgentKycOtpApiResponse,
      ResendAgentKycOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/kyc/v1/otp/resend`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyAgentKycOtp: build.mutation<
      VerifyAgentKycOtpApiResponse,
      VerifyAgentKycOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/kyc/v1/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    submitAgentKycBiometric: build.mutation<
      SubmitAgentKycBiometricApiResponse,
      SubmitAgentKycBiometricApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/kyc/v1/biometric`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listPartnerKyc: build.query<
      ListPartnerKycApiResponse,
      ListPartnerKycApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/kyc/v1/partners`,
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
      query: () => ({ url: `/portal/kyc/v1/record` }),
    }),
    downloadKycDocument: build.query<
      DownloadKycDocumentApiResponse,
      DownloadKycDocumentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/kyc/v1/documents/${queryArg.documentId}`,
      }),
    }),
    getPartnerKycRecord: build.query<
      GetPartnerKycRecordApiResponse,
      GetPartnerKycRecordApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/kyc/v1/partners/${queryArg.id}/record`,
      }),
    }),
    downloadPartnerKycDocument: build.query<
      DownloadPartnerKycDocumentApiResponse,
      DownloadPartnerKycDocumentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/kyc/v1/partners/${queryArg.id}/documents/${queryArg.documentId}`,
      }),
    }),
    listSubAgentStates: build.query<
      ListSubAgentStatesApiResponse,
      ListSubAgentStatesApiArg
    >({
      query: () => ({ url: `/portal/subagents/v1/states` }),
    }),
    listSubAgents: build.query<ListSubAgentsApiResponse, ListSubAgentsApiArg>({
      query: (queryArg) => ({
        url: `/portal/subagents/v1/`,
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
        url: `/portal/subagents/v1/`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    getSubAgent: build.query<GetSubAgentApiResponse, GetSubAgentApiArg>({
      query: (queryArg) => ({ url: `/portal/subagents/v1/${queryArg.id}` }),
    }),
    setSubAgentStatus: build.mutation<
      SetSubAgentStatusApiResponse,
      SetSubAgentStatusApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/subagents/v1/${queryArg.id}/status`,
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
        url: `/portal/subagents/v1/${queryArg.id}/services`,
        method: "PUT",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    getUpiLimits: build.query<GetUpiLimitsApiResponse, GetUpiLimitsApiArg>({
      query: () => ({ url: `/portal/upi/v1/limits` }),
    }),
    quoteUpi: build.mutation<QuoteUpiApiResponse, QuoteUpiApiArg>({
      query: (queryArg) => ({
        url: `/portal/upi/v1/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listUpiCollections: build.query<
      ListUpiCollectionsApiResponse,
      ListUpiCollectionsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/upi/v1/collections`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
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
        url: `/portal/upi/v1/collections`,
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
      query: (queryArg) => ({
        url: `/portal/upi/v1/collections/${queryArg.id}`,
      }),
    }),
    cancelUpiCollection: build.mutation<
      CancelUpiCollectionApiResponse,
      CancelUpiCollectionApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/upi/v1/collections/${queryArg.id}/cancel`,
        method: "POST",
      }),
    }),
    getDynamicQrLimits: build.query<
      GetDynamicQrLimitsApiResponse,
      GetDynamicQrLimitsApiArg
    >({
      query: () => ({ url: `/portal/upi/v1/dynamic-qr/limits` }),
    }),
    listDynamicQr: build.query<ListDynamicQrApiResponse, ListDynamicQrApiArg>({
      query: (queryArg) => ({
        url: `/portal/upi/v1/dynamic-qr`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    createDynamicQr: build.mutation<
      CreateDynamicQrApiResponse,
      CreateDynamicQrApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/upi/v1/dynamic-qr`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    getDynamicQr: build.query<GetDynamicQrApiResponse, GetDynamicQrApiArg>({
      query: (queryArg) => ({
        url: `/portal/upi/v1/dynamic-qr/${queryArg.id}`,
      }),
    }),
    getPgConfig: build.query<GetPgConfigApiResponse, GetPgConfigApiArg>({
      query: () => ({ url: `/portal/pg/v1/config` }),
    }),
    lookupPgBin: build.mutation<LookupPgBinApiResponse, LookupPgBinApiArg>({
      query: (queryArg) => ({
        url: `/portal/pg/v1/bin`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    quotePg: build.mutation<QuotePgApiResponse, QuotePgApiArg>({
      query: (queryArg) => ({
        url: `/portal/pg/v1/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listPgPayments: build.query<
      ListPgPaymentsApiResponse,
      ListPgPaymentsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/payments`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    getPgPayment: build.query<GetPgPaymentApiResponse, GetPgPaymentApiArg>({
      query: (queryArg) => ({ url: `/portal/pg/v1/payments/${queryArg.id}` }),
    }),
    listPgAccounts: build.query<
      ListPgAccountsApiResponse,
      ListPgAccountsApiArg
    >({
      query: () => ({ url: `/portal/pg/v1/accounts` }),
    }),
    addPgAccount: build.mutation<AddPgAccountApiResponse, AddPgAccountApiArg>({
      query: (queryArg) => ({
        url: `/portal/pg/v1/accounts`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    verifyPgAccount: build.mutation<
      VerifyPgAccountApiResponse,
      VerifyPgAccountApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/accounts/${queryArg.id}/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    setPgAccountStatus: build.mutation<
      SetPgAccountStatusApiResponse,
      SetPgAccountStatusApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/accounts/${queryArg.id}/status`,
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
        url: `/portal/pg/v1/sessions`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    lookupPgIfsc: build.mutation<LookupPgIfscApiResponse, LookupPgIfscApiArg>({
      query: (queryArg) => ({
        url: `/portal/pg/v1/accounts/ifsc`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyPgBankAccount: build.mutation<
      VerifyPgBankAccountApiResponse,
      VerifyPgBankAccountApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/accounts/penny-drop`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    lookupPgCustomer: build.mutation<
      LookupPgCustomerApiResponse,
      LookupPgCustomerApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/customers/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    sendPgCustomerOtp: build.mutation<
      SendPgCustomerOtpApiResponse,
      SendPgCustomerOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/customers/${queryArg.customerId}/otp`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyPgCustomerOtp: build.mutation<
      VerifyPgCustomerOtpApiResponse,
      VerifyPgCustomerOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/customers/${queryArg.customerId}/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    startPgCustomerKyc: build.mutation<
      StartPgCustomerKycApiResponse,
      StartPgCustomerKycApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/customers/${queryArg.customerId}/digilocker/start`,
        method: "POST",
      }),
    }),
    getPgCustomerKyc: build.query<
      GetPgCustomerKycApiResponse,
      GetPgCustomerKycApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/customers/${queryArg.customerId}/digilocker/status`,
      }),
    }),
    updatePgCustomerProfile: build.mutation<
      UpdatePgCustomerProfileApiResponse,
      UpdatePgCustomerProfileApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/customers/${queryArg.customerId}/profile`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    listPgCustomerAccounts: build.query<
      ListPgCustomerAccountsApiResponse,
      ListPgCustomerAccountsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/customers/${queryArg.customerId}/accounts`,
      }),
    }),
    addPgCustomerAccount: build.mutation<
      AddPgCustomerAccountApiResponse,
      AddPgCustomerAccountApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/customers/${queryArg.customerId}/accounts`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    verifyPgCustomerBankAccount: build.mutation<
      VerifyPgCustomerBankAccountApiResponse,
      VerifyPgCustomerBankAccountApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/customers/${queryArg.customerId}/accounts/penny-drop`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getPgWallet: build.query<GetPgWalletApiResponse, GetPgWalletApiArg>({
      query: () => ({ url: `/portal/pg/v1/wallet` }),
    }),
    quotePgSettlement: build.mutation<
      QuotePgSettlementApiResponse,
      QuotePgSettlementApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/settlement/charges`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getPgStats: build.query<GetPgStatsApiResponse, GetPgStatsApiArg>({
      query: (queryArg) => ({
        url: `/portal/pg/v1/stats`,
        params: {
          period: queryArg.period,
        },
      }),
    }),
    listPgReports: build.query<ListPgReportsApiResponse, ListPgReportsApiArg>({
      query: () => ({ url: `/portal/pg/v1/reports` }),
    }),
    getPgReport: build.query<GetPgReportApiResponse, GetPgReportApiArg>({
      query: (queryArg) => ({
        url: `/portal/pg/v1/reports/${queryArg.reportId}`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          searchField: queryArg.searchField,
          search: queryArg.search,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    exportPgReport: build.query<
      ExportPgReportApiResponse,
      ExportPgReportApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/reports/${queryArg.reportId}/export`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          searchField: queryArg.searchField,
          search: queryArg.search,
        },
      }),
    }),
    createPgSettlement: build.mutation<
      CreatePgSettlementApiResponse,
      CreatePgSettlementApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/settlements`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getPgTransferConfig: build.query<
      GetPgTransferConfigApiResponse,
      GetPgTransferConfigApiArg
    >({
      query: () => ({ url: `/portal/pg/v1/transfer-config` }),
    }),
    lookupPgImpsSender: build.mutation<
      LookupPgImpsSenderApiResponse,
      LookupPgImpsSenderApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/senders/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    lookupPgImpsPincode: build.mutation<
      LookupPgImpsPincodeApiResponse,
      LookupPgImpsPincodeApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/pincode`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    registerPgImpsSender: build.mutation<
      RegisterPgImpsSenderApiResponse,
      RegisterPgImpsSenderApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/senders`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    sendPgImpsOtp: build.mutation<
      SendPgImpsOtpApiResponse,
      SendPgImpsOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/otp`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyPgImpsOtp: build.mutation<
      VerifyPgImpsOtpApiResponse,
      VerifyPgImpsOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listPgImpsBanks: build.query<
      ListPgImpsBanksApiResponse,
      ListPgImpsBanksApiArg
    >({
      query: () => ({ url: `/portal/pg/v1/imps/banks` }),
    }),
    quotePgImpsPennyDrop: build.mutation<
      QuotePgImpsPennyDropApiResponse,
      QuotePgImpsPennyDropApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/penny-drop/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    verifyPgImpsBeneficiary: build.mutation<
      VerifyPgImpsBeneficiaryApiResponse,
      VerifyPgImpsBeneficiaryApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/penny-drop`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    confirmPgImpsBeneficiary: build.mutation<
      ConfirmPgImpsBeneficiaryApiResponse,
      ConfirmPgImpsBeneficiaryApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/beneficiaries`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deactivatePgImpsBeneficiary: build.mutation<
      DeactivatePgImpsBeneficiaryApiResponse,
      DeactivatePgImpsBeneficiaryApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/beneficiaries/status`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    quotePgImpsTransfer: build.mutation<
      QuotePgImpsTransferApiResponse,
      QuotePgImpsTransferApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    createPgImpsTransfer: build.mutation<
      CreatePgImpsTransferApiResponse,
      CreatePgImpsTransferApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/transfers`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    listPgImpsTransfers: build.query<
      ListPgImpsTransfersApiResponse,
      ListPgImpsTransfersApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/transfers`,
        params: {
          service: queryArg.service,
        },
      }),
    }),
    getPgImpsTransfer: build.query<
      GetPgImpsTransferApiResponse,
      GetPgImpsTransferApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/imps/transfers/${queryArg.id}`,
      }),
    }),
    lookupPgIntraRecipient: build.mutation<
      LookupPgIntraRecipientApiResponse,
      LookupPgIntraRecipientApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/intra-ft/recipient`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    quotePgIntraTransfer: build.mutation<
      QuotePgIntraTransferApiResponse,
      QuotePgIntraTransferApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/intra-ft/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    createPgIntraTransfer: build.mutation<
      CreatePgIntraTransferApiResponse,
      CreatePgIntraTransferApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/intra-ft/transfers`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    listPgInterAgents: build.query<
      ListPgInterAgentsApiResponse,
      ListPgInterAgentsApiArg
    >({
      query: () => ({ url: `/portal/pg/v1/inter-ft/agents` }),
    }),
    searchPgInterAgent: build.mutation<
      SearchPgInterAgentApiResponse,
      SearchPgInterAgentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/inter-ft/agents/search`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    createPgInterTransfer: build.mutation<
      CreatePgInterTransferApiResponse,
      CreatePgInterTransferApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/inter-ft/transfers`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    createPgTopUp: build.mutation<
      CreatePgTopUpApiResponse,
      CreatePgTopUpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/add-funds/sessions`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getPgTopUp: build.query<GetPgTopUpApiResponse, GetPgTopUpApiArg>({
      query: (queryArg) => ({
        url: `/portal/pg/v1/add-funds/sessions/${queryArg.id}`,
      }),
    }),
    listPgCreditAccounts: build.query<
      ListPgCreditAccountsApiResponse,
      ListPgCreditAccountsApiArg
    >({
      query: () => ({ url: `/portal/pg/v1/credit/accounts` }),
    }),
    uploadPgCreditSlip: build.mutation<
      UploadPgCreditSlipApiResponse,
      UploadPgCreditSlipApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/credit/slips`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    createPgCreditRequest: build.mutation<
      CreatePgCreditRequestApiResponse,
      CreatePgCreditRequestApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/credit/requests`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getPgCreditRequest: build.query<
      GetPgCreditRequestApiResponse,
      GetPgCreditRequestApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/pg/v1/credit/requests/${queryArg.id}`,
      }),
    }),
    lookupCmsEmployee: build.query<
      LookupCmsEmployeeApiResponse,
      LookupCmsEmployeeApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/cms/v1/employees/${queryArg.code}`,
      }),
    }),
    quoteCmsDeposition: build.mutation<
      QuoteCmsDepositionApiResponse,
      QuoteCmsDepositionApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/cms/v1/depositions/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    initiateCmsDeposition: build.mutation<
      InitiateCmsDepositionApiResponse,
      InitiateCmsDepositionApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/cms/v1/depositions`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    findCmsDeposition: build.query<
      FindCmsDepositionApiResponse,
      FindCmsDepositionApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/cms/v1/depositions/by-key/${queryArg.key}`,
      }),
    }),
    getCmsDeposition: build.query<
      GetCmsDepositionApiResponse,
      GetCmsDepositionApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/cms/v1/depositions/${queryArg.id}`,
      }),
    }),
    verifyCmsDeposition: build.mutation<
      VerifyCmsDepositionApiResponse,
      VerifyCmsDepositionApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/cms/v1/depositions/${queryArg.id}/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    resendCmsDepositionOtp: build.mutation<
      ResendCmsDepositionOtpApiResponse,
      ResendCmsDepositionOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/cms/v1/depositions/${queryArg.id}/resend`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listCmsBillers: build.query<
      ListCmsBillersApiResponse,
      ListCmsBillersApiArg
    >({
      query: () => ({ url: `/portal/cms/v1/billers` }),
    }),
    fetchCmsReference: build.mutation<
      FetchCmsReferenceApiResponse,
      FetchCmsReferenceApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/cms/v1/fetch`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    quoteCmsPayment: build.mutation<
      QuoteCmsPaymentApiResponse,
      QuoteCmsPaymentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/cms/v1/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listCmsPayments: build.query<
      ListCmsPaymentsApiResponse,
      ListCmsPaymentsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/cms/v1/payments`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    payCms: build.mutation<PayCmsApiResponse, PayCmsApiArg>({
      query: (queryArg) => ({
        url: `/portal/cms/v1/payments`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getCmsPayment: build.query<GetCmsPaymentApiResponse, GetCmsPaymentApiArg>({
      query: (queryArg) => ({ url: `/portal/cms/v1/payments/${queryArg.id}` }),
    }),
    listNetworkMembers: build.query<
      ListNetworkMembersApiResponse,
      ListNetworkMembersApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/members/search`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    lookupNetworkRecipient: build.mutation<
      LookupNetworkRecipientApiResponse,
      LookupNetworkRecipientApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    quoteNetworkTransfer: build.mutation<
      QuoteNetworkTransferApiResponse,
      QuoteNetworkTransferApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listNetworkTransfers: build.query<
      ListNetworkTransfersApiResponse,
      ListNetworkTransfersApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/transfers`,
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
        url: `/portal/network/v1/transfers`,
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
      query: (queryArg) => ({
        url: `/portal/network/v1/transfers/${queryArg.id}`,
      }),
    }),
    getNetworkReversal: build.query<
      GetNetworkReversalApiResponse,
      GetNetworkReversalApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/reversals/${queryArg.id}`,
      }),
    }),
    findNetworkReversal: build.query<
      FindNetworkReversalApiResponse,
      FindNetworkReversalApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/reversals/by-key/${queryArg.key}`,
      }),
    }),
    getNetworkConsent: build.query<
      GetNetworkConsentApiResponse,
      GetNetworkConsentApiArg
    >({
      query: () => ({ url: `/portal/network/v1/consent` }),
    }),
    setNetworkConsent: build.mutation<
      SetNetworkConsentApiResponse,
      SetNetworkConsentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/consent`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    setNetworkReversalConsent: build.mutation<
      SetNetworkReversalConsentApiResponse,
      SetNetworkReversalConsentApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/consent`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    issueNetworkConsentOtp: build.mutation<
      IssueNetworkConsentOtpApiResponse,
      IssueNetworkConsentOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/consent/otp`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getNetworkConsentOtpDelivery: build.query<
      GetNetworkConsentOtpDeliveryApiResponse,
      GetNetworkConsentOtpDeliveryApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/consent/otp/${queryArg.id}/delivery`,
      }),
    }),
    createNetworkReversal: build.mutation<
      CreateNetworkReversalApiResponse,
      CreateNetworkReversalApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/network/v1/reversals`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    listInsuranceRenewals: build.query<
      ListInsuranceRenewalsApiResponse,
      ListInsuranceRenewalsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/insurance/v1/renewals/search`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listInsurancePartners: build.query<
      ListInsurancePartnersApiResponse,
      ListInsurancePartnersApiArg
    >({
      query: () => ({ url: `/portal/insurance/v1/renewals/partners` }),
    }),
    getInsuranceRenewalRedirect: build.mutation<
      GetInsuranceRenewalRedirectApiResponse,
      GetInsuranceRenewalRedirectApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/insurance/v1/renewals/${queryArg.id}/redirect`,
        method: "POST",
      }),
    }),
    fetchLicPolicy: build.mutation<
      FetchLicPolicyApiResponse,
      FetchLicPolicyApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/insurance/v1/lic/fetch`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    quoteLicPremium: build.mutation<
      QuoteLicPremiumApiResponse,
      QuoteLicPremiumApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/insurance/v1/lic/quote`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listLicPayments: build.query<
      ListLicPaymentsApiResponse,
      ListLicPaymentsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/insurance/v1/lic/payments`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    payLicPremium: build.mutation<
      PayLicPremiumApiResponse,
      PayLicPremiumApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/insurance/v1/lic/payments`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
        },
      }),
    }),
    getLicPayment: build.query<GetLicPaymentApiResponse, GetLicPaymentApiArg>({
      query: (queryArg) => ({
        url: `/portal/insurance/v1/lic/payments/${queryArg.id}`,
      }),
    }),
    getOnboardingConfig: build.query<
      GetOnboardingConfigApiResponse,
      GetOnboardingConfigApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/config`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
        params: {
          schemaVersion: queryArg.schemaVersion,
        },
      }),
    }),
    startOnboardingSession: build.mutation<
      StartOnboardingSessionApiResponse,
      StartOnboardingSessionApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/sessions`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    startRekycSession: build.mutation<
      StartRekycSessionApiResponse,
      StartRekycSessionApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/rekyc-sessions`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    startResumeSession: build.mutation<
      StartResumeSessionApiResponse,
      StartResumeSessionApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/resume-sessions`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    resendOnboardingOtp: build.mutation<
      ResendOnboardingOtpApiResponse,
      ResendOnboardingOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/sessions/${queryArg.id}/otp/resend`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    getOnboardingOtpDelivery: build.query<
      GetOnboardingOtpDeliveryApiResponse,
      GetOnboardingOtpDeliveryApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/sessions/${queryArg.id}/otp/delivery`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    verifyOnboardingOtp: build.mutation<
      VerifyOnboardingOtpApiResponse,
      VerifyOnboardingOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/sessions/${queryArg.id}/otp/verify`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    logoutOnboardingApplicant: build.mutation<
      LogoutOnboardingApplicantApiResponse,
      LogoutOnboardingApplicantApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/logout`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    createOnboardingApplication: build.mutation<
      CreateOnboardingApplicationApiResponse,
      CreateOnboardingApplicationApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    getOnboardingApplication: build.query<
      GetOnboardingApplicationApiResponse,
      GetOnboardingApplicationApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    getOnboardingStatus: build.query<
      GetOnboardingStatusApiResponse,
      GetOnboardingStatusApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/status`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    saveOnboardingSection: build.mutation<
      SaveOnboardingSectionApiResponse,
      SaveOnboardingSectionApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/sections/${queryArg.section}`,
        method: "PUT",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    startOnboardingEmailOtp: build.mutation<
      StartOnboardingEmailOtpApiResponse,
      StartOnboardingEmailOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/email-otp`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    verifyOnboardingEmailOtp: build.mutation<
      VerifyOnboardingEmailOtpApiResponse,
      VerifyOnboardingEmailOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/email-otp/verify`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    lookupOnboardingPincode: build.query<
      LookupOnboardingPincodeApiResponse,
      LookupOnboardingPincodeApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/lookups/pincodes/${queryArg.pincode}`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    lookupOnboardingIfsc: build.query<
      LookupOnboardingIfscApiResponse,
      LookupOnboardingIfscApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/lookups/ifsc/${queryArg.ifsc}`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    checkOnboardingPan: build.mutation<
      CheckOnboardingPanApiResponse,
      CheckOnboardingPanApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/pan-check`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    declareOnboardingPanName: build.mutation<
      DeclareOnboardingPanNameApiResponse,
      DeclareOnboardingPanNameApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/pan-declaration`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    startOnboardingAadhaarOtp: build.mutation<
      StartOnboardingAadhaarOtpApiResponse,
      StartOnboardingAadhaarOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/aadhaar-otp`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    resendOnboardingAadhaarOtp: build.mutation<
      ResendOnboardingAadhaarOtpApiResponse,
      ResendOnboardingAadhaarOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/aadhaar-otp/resend`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    verifyOnboardingAadhaarOtp: build.mutation<
      VerifyOnboardingAadhaarOtpApiResponse,
      VerifyOnboardingAadhaarOtpApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/aadhaar-otp/verify`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    startOnboardingWallet: build.mutation<
      StartOnboardingWalletApiResponse,
      StartOnboardingWalletApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/wallet`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    getOnboardingWallet: build.query<
      GetOnboardingWalletApiResponse,
      GetOnboardingWalletApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/wallet/${queryArg.attemptId}`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    checkOnboardingGstin: build.mutation<
      CheckOnboardingGstinApiResponse,
      CheckOnboardingGstinApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/gstin-check`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    startOnboardingBankCheck: build.mutation<
      StartOnboardingBankCheckApiResponse,
      StartOnboardingBankCheckApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/bank-checks`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    getOnboardingBankCheck: build.query<
      GetOnboardingBankCheckApiResponse,
      GetOnboardingBankCheckApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/bank-checks/${queryArg.attemptId}`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    acceptOnboardingBankMismatch: build.mutation<
      AcceptOnboardingBankMismatchApiResponse,
      AcceptOnboardingBankMismatchApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/bank-mismatch-consent`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    runOnboardingBankOcr: build.mutation<
      RunOnboardingBankOcrApiResponse,
      RunOnboardingBankOcrApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/bank-ocr`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    consentOnboardingAgreement: build.mutation<
      ConsentOnboardingAgreementApiResponse,
      ConsentOnboardingAgreementApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/agreement-consent`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    generateOnboardingAgreement: build.mutation<
      GenerateOnboardingAgreementApiResponse,
      GenerateOnboardingAgreementApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/agreement`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    downloadOnboardingAgreement: build.query<
      DownloadOnboardingAgreementApiResponse,
      DownloadOnboardingAgreementApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/agreement/${queryArg.documentId}`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    startOnboardingEsign: build.mutation<
      StartOnboardingEsignApiResponse,
      StartOnboardingEsignApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/esign`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    getOnboardingEsign: build.query<
      GetOnboardingEsignApiResponse,
      GetOnboardingEsignApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/esign/${queryArg.attemptId}`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    uploadOnboardingDocument: build.mutation<
      UploadOnboardingDocumentApiResponse,
      UploadOnboardingDocumentApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/documents`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
        params: {
          type: queryArg["type"],
          expectedVersion: queryArg.expectedVersion,
          subtype: queryArg.subtype,
        },
      }),
    }),
    downloadOnboardingDocument: build.query<
      DownloadOnboardingDocumentApiResponse,
      DownloadOnboardingDocumentApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/documents/${queryArg.documentId}`,
        headers: {
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    submitOnboardingApplication: build.mutation<
      SubmitOnboardingApplicationApiResponse,
      SubmitOnboardingApplicationApiArg
    >({
      query: (queryArg) => ({
        url: `/sdk/onboarding/v1/application/submit`,
        method: "POST",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          "x-device-id": queryArg["x-device-id"],
          "x-install-id": queryArg["x-install-id"],
          "x-app": queryArg["x-app"],
          "x-device": queryArg["x-device"],
          "x-os": queryArg["x-os"],
          "x-network": queryArg["x-network"],
          "x-geo": queryArg["x-geo"],
          "x-geo-address": queryArg["x-geo-address"],
        },
      }),
    }),
    getCreditAccounts: build.query<
      GetCreditAccountsApiResponse,
      GetCreditAccountsApiArg
    >({
      query: () => ({ url: `/portal/credit/v1/accounts` }),
    }),
    listCreditDepositBanks: build.query<
      ListCreditDepositBanksApiResponse,
      ListCreditDepositBanksApiArg
    >({
      query: () => ({ url: `/portal/credit/v1/deposit-banks` }),
    }),
    listCreditDepositBranches: build.query<
      ListCreditDepositBranchesApiResponse,
      ListCreditDepositBranchesApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/credit/v1/deposit-banks/${queryArg.id}/branches`,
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
        url: `/portal/credit/v1/slips`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    createCreditRequest: build.mutation<
      CreateCreditRequestApiResponse,
      CreateCreditRequestApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/credit/v1/requests`,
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
        url: `/portal/credit/v1/requests`,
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
      query: (queryArg) => ({
        url: `/portal/credit/v1/requests/${queryArg.id}`,
      }),
    }),
    editCreditRequest: build.mutation<
      EditCreditRequestApiResponse,
      EditCreditRequestApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/credit/v1/requests/${queryArg.id}`,
        method: "PATCH",
        body: queryArg.body,
        headers: {
          "idempotency-key": queryArg["idempotency-key"],
          traceparent: queryArg.traceparent,
        },
      }),
    }),
    cancelCreditRequest: build.mutation<
      CancelCreditRequestApiResponse,
      CancelCreditRequestApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/credit/v1/requests/${queryArg.id}/cancel`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getHome: build.query<GetHomeApiResponse, GetHomeApiArg>({
      query: () => ({ url: `/portal/dashboard/v1/home` }),
    }),
    getDashboardSummary: build.query<
      GetDashboardSummaryApiResponse,
      GetDashboardSummaryApiArg
    >({
      query: () => ({ url: `/portal/dashboard/v1/dashboard/summary` }),
    }),
    getProfile: build.query<GetProfileApiResponse, GetProfileApiArg>({
      query: () => ({ url: `/portal/dashboard/v1/profile` }),
    }),
    listDownloads: build.query<ListDownloadsApiResponse, ListDownloadsApiArg>({
      query: () => ({ url: `/portal/downloads/v1` }),
    }),
    getProfileDetails: build.query<
      GetProfileDetailsApiResponse,
      GetProfileDetailsApiArg
    >({
      query: () => ({ url: `/portal/profile/v1/me/profile/details` }),
    }),
    updateProfileDetails: build.mutation<
      UpdateProfileDetailsApiResponse,
      UpdateProfileDetailsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/profile/v1/me/profile/details`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    lookupPostalCode: build.query<
      LookupPostalCodeApiResponse,
      LookupPostalCodeApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/profile/v1/me/profile/postal/${queryArg.pinCode}`,
      }),
    }),
    getIibfCertificate: build.query<
      GetIibfCertificateApiResponse,
      GetIibfCertificateApiArg
    >({
      query: () => ({ url: `/portal/profile/v1/me/profile/iibf` }),
    }),
    uploadIibfCertificate: build.mutation<
      UploadIibfCertificateApiResponse,
      UploadIibfCertificateApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/profile/v1/me/profile/iibf`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getProfileReferrals: build.query<
      GetProfileReferralsApiResponse,
      GetProfileReferralsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/profile/v1/me/profile/referrals`,
        params: {
          page: queryArg.page,
        },
      }),
    }),
    getProfileTerms: build.query<
      GetProfileTermsApiResponse,
      GetProfileTermsApiArg
    >({
      query: () => ({ url: `/portal/profile/v1/me/profile/terms` }),
    }),
    acceptProfileTerms: build.mutation<
      AcceptProfileTermsApiResponse,
      AcceptProfileTermsApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/profile/v1/me/profile/terms`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getPortalBrandConfig: build.query<
      GetPortalBrandConfigApiResponse,
      GetPortalBrandConfigApiArg
    >({
      query: () => ({ url: `/portal/config/v1/brand` }),
    }),
    listPortalI18NLocales: build.query<
      ListPortalI18NLocalesApiResponse,
      ListPortalI18NLocalesApiArg
    >({
      query: () => ({ url: `/portal/i18n/v1/locales` }),
    }),
    getPortalI18NPack: build.query<
      GetPortalI18NPackApiResponse,
      GetPortalI18NPackApiArg
    >({
      query: (queryArg) => ({
        url: `/portal/i18n/v1/packs/${queryArg.locale}`,
        params: {
          ns: queryArg.ns,
        },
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
  image: string;
  length: number;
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
  agentCode: string;
  mobile: string;
  name: string;
  role: string;
  entitlements: {
    serviceCode: string;
    enabled: boolean;
  }[];
  required: ("password_change" | "pin_setup" | "tpin_setup")[];
  moneyBlockedUntil: string | null;
  redirect?: {
    target: string;
    reason: string;
  };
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
    secret: {
      type: "pin" | "tpin";
      value: string;
    };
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
export type LookupSupportTransactionApiResponse =
  /** status 200 Default Response */ {
    serviceCode: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
    transactionRef: string;
    amount: number;
    status: "pending" | "success" | "failed" | "reversed";
    createdAt: string;
  };
export type LookupSupportTransactionApiArg = {
  serviceCode: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
  transactionRef: string;
};
export type ListSupportTicketsApiResponse = /** status 200 Default Response */ {
  items: {
    reference: string;
    subject: string;
    status: "open" | "in_review" | "resolved";
    serviceCode: ("recharge" | "bbps" | "bc" | "settlement" | "aeps") | null;
    transactionRef: string | null;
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
    serviceCode: ("recharge" | "bbps" | "bc" | "settlement" | "aeps") | null;
    transactionRef: string | null;
    createdAt: string;
    updatedAt: string;
  };
export type CreateSupportTicketApiArg = {
  body: {
    subject: string;
    description: string;
    serviceCode?: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
    transactionRef?: string;
  };
};
export type GetSupportTicketApiResponse = /** status 200 Default Response */ {
  reference: string;
  subject: string;
  status: "open" | "in_review" | "resolved";
  serviceCode: ("recharge" | "bbps" | "bc" | "settlement" | "aeps") | null;
  transactionRef: string | null;
  createdAt: string;
  updatedAt: string;
  description: string;
  transaction: {
    serviceCode: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
    transactionRef: string;
    amount: number;
    status: "pending" | "success" | "failed" | "reversed";
    createdAt: string;
  } | null;
  remarks: {
    id: number;
    authorKind: "agent" | "staff";
    staffName: string | null;
    text: string;
    createdAt: string;
  }[];
};
export type GetSupportTicketApiArg = {
  id: string;
};
export type AddSupportRemarkApiResponse = /** status 201 Default Response */ {
  reference: string;
  subject: string;
  status: "open" | "in_review" | "resolved";
  serviceCode: ("recharge" | "bbps" | "bc" | "settlement" | "aeps") | null;
  transactionRef: string | null;
  createdAt: string;
  updatedAt: string;
  description: string;
  transaction: {
    serviceCode: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
    transactionRef: string;
    amount: number;
    status: "pending" | "success" | "failed" | "reversed";
    createdAt: string;
  } | null;
  remarks: {
    id: number;
    authorKind: "agent" | "staff";
    staffName: string | null;
    text: string;
    createdAt: string;
  }[];
};
export type AddSupportRemarkApiArg = {
  id: string;
  body: {
    text: string;
  };
};
export type CreateTransactionApiResponse =
  | /** status 200 Default Response */ {
      dmtChunks?: {
        amount: number;
        fee: number;
        id: string;
        reference: string;
        state: "pending" | "success" | "failed" | "reversed";
        reasonCode: string | null;
        completedAt: string | null;
        message?: string;
      }[];
      handoff?: {
        service: "upi_cash_withdrawal";
        amount: number;
      };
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
      message?: string;
    }
  | /** status 201 Default Response */ {
      dmtChunks?: {
        amount: number;
        fee: number;
        id: string;
        reference: string;
        state: "pending" | "success" | "failed" | "reversed";
        reasonCode: string | null;
        completedAt: string | null;
        message?: string;
      }[];
      handoff?: {
        service: "upi_cash_withdrawal";
        amount: number;
      };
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
      message?: string;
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
    dmtChunks?: {
      amount: number;
      fee: number;
      id: string;
      reference: string;
      state: "pending" | "success" | "failed" | "reversed";
      reasonCode: string | null;
      completedAt: string | null;
      message?: string;
    }[];
    handoff?: {
      service: "upi_cash_withdrawal";
      amount: number;
    };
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
    message?: string;
  }[];
  nextCursor: string | null;
};
export type ListTransactionsApiArg = {
  from: string;
  to: string;
  cursor?: string;
  service?: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
};
export type StreamTransactionsApiResponse = unknown;
export type StreamTransactionsApiArg = void;
export type GetTransactionApiResponse = /** status 200 Default Response */ {
  dmtChunks?: {
    amount: number;
    fee: number;
    id: string;
    reference: string;
    state: "pending" | "success" | "failed" | "reversed";
    reasonCode: string | null;
    completedAt: string | null;
    message?: string;
  }[];
  handoff?: {
    service: "upi_cash_withdrawal";
    amount: number;
  };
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
  message?: string;
  receipt?: {
    kind: "prepaid" | "postpaid" | "dth" | "ott";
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
    billAmount?: number;
    fee?: number;
    billerName: string;
    category: string;
    params: {
      [key: string]: string;
    };
    customerName?: string;
    billNumber?: string;
    card?: {
      last4: string;
      network: "visa" | "mastercard" | "rupay" | "amex" | "other";
    };
    payerDocumentMasked?: string;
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
    kind:
      | "withdrawal"
      | "aadhaar_pay"
      | "cash_deposit"
      | "balance"
      | "mini_statement";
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
          | "ott"
          | "transfer"
          | "verify"
          | "payout"
          | "withdrawal"
          | "aadhaar_pay"
          | "cash_deposit"
          | "balance"
          | "mini_statement"
          | "dynamic_qr"
          | "card"
          | "net_banking"
          | "credit"
          | "inter_network"
          | "reversal"
        )
      | null;
    createdAt: string;
    completedAt: string | null;
    /** Amount in paise, excluding quoted fees for BBPS and money transfers */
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
    /** CMS employee cash pickup */
    cmsKind?: "cash_pickup";
    /** BBPS or CMS biller */
    biller?: string | null;
    /** BBPS biller category */
    category?: string | null;
    /** BBPS customer name */
    customerName?: string | null;
    /** BBPS bill number */
    billNumber?: string | null;
    /** Last four digits of a fetched credit card bill */
    cardLast4?: string | null;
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
    /** Full beneficiary account number when available */
    accountNumber?: string | null;
    accountType?: ("savings" | "current") | null;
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
    /** PG or BBPS card network */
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
    success: number;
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
  kind?:
    | "prepaid"
    | "postpaid"
    | "dth"
    | "ott"
    | "transfer"
    | "verify"
    | "payout"
    | "withdrawal"
    | "aadhaar_pay"
    | "cash_deposit"
    | "balance"
    | "mini_statement"
    | "dynamic_qr"
    | "card"
    | "net_banking"
    | "credit"
    | "inter_network"
    | "reversal";
  category?: string;
  mode?: "neft" | "rtgs" | "imps" | "cash";
  transferDirection?: "sent" | "received";
  cardType?: "debit" | "credit";
  cardNetwork?: string;
  /** Case-insensitive transaction ID, partner reference, bill number or UTR search. Sealed verification references with a lookup hash require an exact match. */
  search?: string;
  sort?: "date" | "amount";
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
      kind: "prepaid" | "postpaid" | "dth" | "ott";
      minAmountPaise?: number;
      maxAmountPaise?: number;
    }[];
  };
export type ListRechargeOperatorsApiArg = {
  kind: "prepaid" | "postpaid" | "dth" | "ott";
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
export type GetRechargeSuggestionsApiResponse =
  /** status 200 Default Response */ {
    last?: {
      amount: number;
      operatorCode: string;
      circleCode?: string;
      at: string;
    };
    popular: {
      amount: number;
      count: number;
    }[];
  };
export type GetRechargeSuggestionsApiArg = {
  number: string;
  operatorCode?: string;
  circleCode?: string;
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
export type ListOttPlansApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    category: string;
    amount: number;
    validity: string;
    description: string;
  }[];
  version: string;
};
export type ListOttPlansApiArg = {
  operatorCode: string;
};
export type GetDthCustomerInfoApiResponse = /** status 200 Default Response */ {
  operatorCode: string;
  number: string;
  customerName: string;
  balance: number | null;
  nextDueDate: string | null;
  planName: string | null;
  status: string | null;
};
export type GetDthCustomerInfoApiArg = {
  body: {
    operatorCode: string;
    number: string;
  };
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
      options?: {
        key: string;
        value: string;
      }[];
    }[];
  }[];
  nextCursor: string | null;
};
export type ListBbpsBillersApiArg = {
  category?: string;
  q?: string;
  cursor?: string;
};
export type QuoteBbpsPaymentApiResponse = /** status 200 Default Response */ {
  quoteRef: string;
  billAmount: number;
  fee: number;
  /** Quoted bill amount plus fee, in paise */
  total: number;
  payerRequired: boolean;
  expiresAt: string;
};
export type QuoteBbpsPaymentApiArg = {
  body: {
    billerId: string;
    params: {
      [key: string]: string;
    };
    fetchRef?: string;
    billAmount: number;
  };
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
  card?: {
    last4: string;
    network: "visa" | "mastercard" | "rupay" | "amex" | "other";
  };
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
export type GetBbpsConsentApiResponse = /** status 200 Default Response */ {
  status: "accepted" | "pending";
  message: string;
  acceptedAt: string | null;
};
export type GetBbpsConsentApiArg = void;
export type SubmitBbpsConsentApiResponse = /** status 200 Default Response */ {
  status: "accepted" | "pending";
  message: string;
  acceptedAt: string | null;
};
export type SubmitBbpsConsentApiArg = {
  body: {
    accepted: true;
  };
};
export type ListBbpsComplaintReasonsApiResponse =
  /** status 200 Default Response */ {
    items: {
      code: string;
      label: string;
    }[];
  };
export type ListBbpsComplaintReasonsApiArg = void;
export type RaiseBbpsComplaintApiResponse = /** status 201 Default Response */ {
  id: string;
  complaintRef: string;
  transactionId: string;
  disposition: string;
  dispositionLabel: string;
  description: string;
  status: "open" | "in_progress" | "resolved" | "rejected";
  resolution: string | null;
  createdAt: string;
  updatedAt: string;
};
export type RaiseBbpsComplaintApiArg = {
  body: {
    transactionId: string;
    disposition: string;
    description: string;
  };
};
export type ListBbpsComplaintsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    complaintRef: string;
    transactionId: string;
    disposition: string;
    dispositionLabel: string;
    description: string;
    status: "open" | "in_progress" | "resolved" | "rejected";
    resolution: string | null;
    createdAt: string;
    updatedAt: string;
  }[];
  nextCursor: string | null;
};
export type ListBbpsComplaintsApiArg = {
  status?: "open" | "in_progress" | "resolved" | "rejected";
  search?: string;
  cursor?: string;
  limit?: number;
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
export type GetDmtConfigApiResponse = /** status 200 Default Response */ {
  splitEnabled: boolean;
  chunkAmount: number;
  requiredSenderFields: ("address" | "dateOfBirth" | "pincode")[];
};
export type GetDmtConfigApiArg = void;
export type ListDmtBanksApiResponse = /** status 200 Default Response */ {
  items: {
    name: string;
    ifscPrefix: string;
  }[];
};
export type ListDmtBanksApiArg = void;
export type GetDmtChunkApiResponse = /** status 200 Default Response */ {
  amount: number;
  fee: number;
  id: string;
  reference: string;
  state: "pending" | "success" | "failed" | "reversed";
  reasonCode: string | null;
  completedAt: string | null;
  message?: string;
  receipt?: {
    kind: "transfer";
    amount: number;
    fee: number;
    bankRef: string;
    completedAt: string | null;
    senderMobile: string;
    beneficiaryName: string;
    bankName: string;
    accountNumber: string;
    ifsc: string;
    mode: string | null;
  };
};
export type GetDmtChunkApiArg = {
  clientRef: string;
  chunkId: string;
};
export type RegisterDmtSenderApiResponse = /** status 201 Default Response */ {
  otpRef: string;
};
export type RegisterDmtSenderApiArg = {
  body: {
    mobile: string;
    name: string;
    address?: string;
    dateOfBirth?: string;
    pincode?: string;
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
      profile?: "mantra-l1" | "startek-l1";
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
  split?: {
    chunkCount: number;
    chunks: {
      amount: number;
      fee: number;
    }[];
  };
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
        /** Transfer amount in paise; minimum ₹100 (10,000 paise) */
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
      status: "active" | "pending" | "denied" | "deleted";
      remarks?: string;
      addedAt: string;
      payoutAllowedAt: string | null;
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
      payoutWaitHours: number;
    };
  };
export type ListSettlementAccountsApiArg = void;
export type AddSettlementAccountApiResponse =
  | /** status 201 Default Response */ {
      id: string;
      bankName: string;
      ifsc: string;
      accountMasked: string;
      holderName: string;
      status: "active" | "pending" | "denied" | "deleted";
      remarks?: string;
      addedAt: string;
      payoutAllowedAt: string | null;
      deletedAt: string | null;
      accountNumber: string;
      otpFlag: 0 | 1;
    }
  | (
      | /** status 202 Default Response */ {
          otpFlag: 1;
          mobileMasked: string;
          message: string;
          otpSent: false;
        }
      | {
          otpFlag: 1;
          mobileMasked: string;
          message: string;
          otpSent: true;
          challengeId: string;
          expiresIn: number;
          resendIn: number | null;
          sendsLeft: number;
        }
    );
export type AddSettlementAccountApiArg = {
  body: {
    accountNumber: string;
    ifsc: string;
    verificationRef: string;
    holderName: string;
    sendOtp?: boolean;
    otp?: {
      challengeId: string;
      code: string;
    };
  };
};
export type UploadSettlementSlipApiResponse =
  /** status 201 Default Response */ {
    slipId: string;
  };
export type UploadSettlementSlipApiArg = {
  body: Blob;
};
export type AddManualSettlementAccountApiResponse =
  /** status 201 Default Response */ {
    id: string;
    bankName: string;
    ifsc: string;
    accountMasked: string;
    holderName: string;
    status: "active" | "pending" | "denied" | "deleted";
    remarks?: string;
    addedAt: string;
    payoutAllowedAt: string | null;
    deletedAt: string | null;
    accountNumber: string;
  };
export type AddManualSettlementAccountApiArg = {
  body: {
    accountNumber: string;
    ifsc: string;
    holderName: string;
    bankName: string;
    slipId: string;
    tpin: string;
  };
};
export type ListSettlementBanksApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      name: string;
    }[];
  };
export type ListSettlementBanksApiArg = void;
export type ListSettlementBankStatesApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      name: string;
    }[];
  };
export type ListSettlementBankStatesApiArg = {
  bankId: string;
};
export type ListSettlementBankDistrictsApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      name: string;
    }[];
  };
export type ListSettlementBankDistrictsApiArg = {
  bankId: string;
  stateId: string;
};
export type ListSettlementBankBranchesApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      name: string;
      ifsc: string;
    }[];
  };
export type ListSettlementBankBranchesApiArg = {
  bankId: string;
  stateId: string;
  districtId: string;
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
export type GetAepsLimitsApiResponse = /** status 200 Default Response */ {
  minAmount: number;
  maxAmount: number;
  step: number;
  bankSteps: {
    [key: string]: number;
  };
};
export type GetAepsLimitsApiArg = void;
export type StartAepsIntentApiResponse = /** status 200 Default Response */ {
  intentId: string;
  customerOtpRequired: boolean;
  perTxn2faRequired: boolean;
  ekycRequired: boolean;
  expiresAt: string;
};
export type StartAepsIntentApiArg = {
  body: {
    kind: "withdrawal" | "aadhaar_pay" | "cash_deposit";
    iin: string;
    customerMobile: string;
    amount: number;
  };
};
export type ProveAepsIntentApiResponse = /** status 200 Default Response */ {
  accepted: true;
};
export type ProveAepsIntentApiArg = {
  intentId: string;
  body:
    | {
        action: "send_otp";
      }
    | {
        otp: string;
        action: "verify_otp";
      }
    | {
        pidData: string;
        deviceInfo: {
          dpId: string;
          rdsId: string;
          mi: string;
          dc: string;
          profile?: "mantra-l1" | "startek-l1";
        };
        action: "ekyc";
      };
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
      profile?: "mantra-l1" | "startek-l1";
    };
  };
};
export type ListRegistrationsApiResponse = /** status 200 Default Response */ {
  items: {
    option: string;
    titleCode: string;
    title?: {
      en: string;
      hi: string;
    };
    status:
      "not_started" | "in_progress" | "pending_review" | "active" | "rejected";
    reasonCode?: string;
    retryAllowed: boolean;
    currentStepId?: string;
  }[];
  redirect?: {
    target: string;
    reason: string;
  };
};
export type ListRegistrationsApiArg = void;
export type GetRegistrationStepApiResponse =
  | /** status 200 Default Response */ {
      stepId: string;
      redirect?: {
        target: string;
        reason: string;
      };
      kind: "form";
      fieldSchemaVersion: 1;
      fields: {
        key: string;
        type:
          | "text"
          | "multiline"
          | "number"
          | "amount"
          | "mobile"
          | "email"
          | "pan"
          | "aadhaar"
          | "pincode"
          | "ifsc"
          | "select"
          | "searchableSelect"
          | "multiselect"
          | "radio"
          | "checkbox"
          | "consent"
          | "toggle"
          | "date"
          | "time"
          | "addressBlock"
          | "photo"
          | "document"
          | "barcode"
          | "ocr"
          | "locationStamp"
          | "sectionHeader"
          | "infoBanner"
          | "divider";
        label?: {
          key: string;
          en: string;
        };
        placeholder?: {
          key: string;
          en: string;
        };
        help?: {
          key: string;
          en: string;
        };
        default?: string | number | boolean | string[];
        prefill?: string;
        required?: boolean;
        disabled?: boolean;
        visibleIf?:
          | (
              | {
                  field: string;
                  op: "empty" | "notEmpty";
                }
              | {
                  field: string;
                  op: "eq" | "ne" | "gt" | "lt";
                  value: string | number | boolean;
                }
              | {
                  field: string;
                  op: "in" | "notIn";
                  value: (string | number | boolean)[];
                }
              | {
                  field: string;
                  op: "hasFlag";
                  value: string;
                }
            )
          | {
              all: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            }
          | {
              any: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            };
        enabledIf?:
          | (
              | {
                  field: string;
                  op: "empty" | "notEmpty";
                }
              | {
                  field: string;
                  op: "eq" | "ne" | "gt" | "lt";
                  value: string | number | boolean;
                }
              | {
                  field: string;
                  op: "in" | "notIn";
                  value: (string | number | boolean)[];
                }
              | {
                  field: string;
                  op: "hasFlag";
                  value: string;
                }
            )
          | {
              all: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            }
          | {
              any: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            };
        requiredIf?:
          | (
              | {
                  field: string;
                  op: "empty" | "notEmpty";
                }
              | {
                  field: string;
                  op: "eq" | "ne" | "gt" | "lt";
                  value: string | number | boolean;
                }
              | {
                  field: string;
                  op: "in" | "notIn";
                  value: (string | number | boolean)[];
                }
              | {
                  field: string;
                  op: "hasFlag";
                  value: string;
                }
            )
          | {
              all: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            }
          | {
              any: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            };
        rules?: (
          | {
              type: "required";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "minLength";
              min: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "maxLength";
              max: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "pattern";
              pattern: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "min";
              min: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "max";
              max: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "dateMin";
              date: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "dateMax";
              date: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "timeNotPastIfToday";
              dateField: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "timeNotFutureIfToday";
              dateField: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "mobileIN";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "email";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "pincode";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "pan";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "aadhaar";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "ifsc";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "latinOnly";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "equalsField";
              field: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "fileCount";
              min?: number;
              max?: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "fileSize";
              maxBytes: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "fileMime";
              mimeTypes: string[];
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "faceRequired";
              minFaces?: number;
              maxFaces?: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "livenessRequired";
              message: {
                key: string;
                en: string;
              };
            }
        )[];
        layout?: {
          row?: number;
          weight?: number;
        };
        options?:
          | {
              value: string;
              label: {
                key: string;
                en: string;
              };
              flags?: string[];
            }[]
          | {
              source: string;
              parentField?: string;
              searchable?: boolean;
            };
        payloadKey?: string;
        sensitive?: boolean;
        capture?: {
          mode:
            "PHOTO" | "SELFIE" | "LIVENESS" | "BARCODE" | "OCR" | "DOCUMENT";
          lens?: "BACK" | "FRONT";
          overlay?: "NONE" | "RECT" | "ID_CARD" | "A4" | "OVAL";
          instructions?: {
            key: string;
            en: string;
          };
          sampleImageUrl?: string;
          allowGallery?: boolean;
          count?: {
            min: number;
            max: number;
          };
          flash?: "AUTO" | "ON" | "OFF";
          compression?: {
            maxDimension: number;
            quality: number;
            maxBytes: number;
          };
          stamp?: {
            dateTime?: boolean;
            latLong?: boolean;
            address?: boolean;
          };
          face?: {
            minSizeRatio?: number;
            maxSizeRatio?: number;
            maxEulerY?: number;
            maxEulerZ?: number;
            minEyeOpenProb?: number;
            minBrightness?: number;
            maxBrightness?: number;
            minLaplacianVariance?: number;
            stableHoldMs?: number;
          };
          liveness?: {
            challenges?: ("BLINK" | "SMILE" | "TURN_LEFT" | "TURN_RIGHT")[];
            challengeCount?: number;
            smileThreshold?: number;
            yawThreshold?: number;
            timeoutMs?: number;
            maxAttempts?: number;
          };
          scan?: {
            formats?: (
              | "QR"
              | "AZTEC"
              | "CODE_128"
              | "CODE_39"
              | "EAN_13"
              | "EAN_8"
              | "PDF_417"
              | "DATA_MATRIX"
              | "ALL"
            )[];
            parser?: "raw" | "panQr" | "upiQr";
            continuous?: boolean;
          };
          ocr?: {
            extractor?: "pan" | "regex";
            pattern?: string;
            live?: boolean;
          };
          document?: {
            allowMlKitScanner?: boolean;
          };
        };
        addressConfig?: {
          allowNearbyPlaces?: boolean;
          allowPincodeLookup?: boolean;
          allowManual?: boolean;
          nearbySource?: string;
          sourcePayloadKey?: string;
          parts?: {
            line?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
            pincode?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
            city?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
            subDistrict?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
            district?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
            state?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
          };
        };
        locationConfig?: {
          blockMock?: boolean;
          requirePrecise?: boolean;
          maxAgeMs?: number;
          timeoutMs?: number;
          disclosure?: {
            key: string;
            en: string;
          };
        };
      }[];
      hi: {
        [key: string]: string;
      };
    }
  | {
      stepId: string;
      redirect?: {
        target: string;
        reason: string;
      };
      kind: "otp";
      challengeId: string;
      resendAfter: string;
      expiresAt: string;
    }
  | {
      stepId: string;
      redirect?: {
        target: string;
        reason: string;
      };
      kind: "biometric";
      capture: {
        provider: "rd";
        modality: "finger" | "face";
        pidOptions: string;
      };
    }
  | {
      stepId: string;
      redirect?: {
        target: string;
        reason: string;
      };
      kind: "info";
      messageCode: string;
      message?: {
        en: string;
        hi: string;
      };
      action?: "continue" | "retry";
    }
  | {
      stepId: string;
      redirect?: {
        target: string;
        reason: string;
      };
      kind: "done";
      status: "pending_review" | "active" | "rejected";
      message?: {
        en: string;
        hi: string;
      };
      reasonCode?: string;
    };
export type GetRegistrationStepApiArg = {
  option: string;
};
export type SubmitRegistrationStepApiResponse =
  | /** status 200 Default Response */ {
      stepId: string;
      redirect?: {
        target: string;
        reason: string;
      };
      kind: "form";
      fieldSchemaVersion: 1;
      fields: {
        key: string;
        type:
          | "text"
          | "multiline"
          | "number"
          | "amount"
          | "mobile"
          | "email"
          | "pan"
          | "aadhaar"
          | "pincode"
          | "ifsc"
          | "select"
          | "searchableSelect"
          | "multiselect"
          | "radio"
          | "checkbox"
          | "consent"
          | "toggle"
          | "date"
          | "time"
          | "addressBlock"
          | "photo"
          | "document"
          | "barcode"
          | "ocr"
          | "locationStamp"
          | "sectionHeader"
          | "infoBanner"
          | "divider";
        label?: {
          key: string;
          en: string;
        };
        placeholder?: {
          key: string;
          en: string;
        };
        help?: {
          key: string;
          en: string;
        };
        default?: string | number | boolean | string[];
        prefill?: string;
        required?: boolean;
        disabled?: boolean;
        visibleIf?:
          | (
              | {
                  field: string;
                  op: "empty" | "notEmpty";
                }
              | {
                  field: string;
                  op: "eq" | "ne" | "gt" | "lt";
                  value: string | number | boolean;
                }
              | {
                  field: string;
                  op: "in" | "notIn";
                  value: (string | number | boolean)[];
                }
              | {
                  field: string;
                  op: "hasFlag";
                  value: string;
                }
            )
          | {
              all: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            }
          | {
              any: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            };
        enabledIf?:
          | (
              | {
                  field: string;
                  op: "empty" | "notEmpty";
                }
              | {
                  field: string;
                  op: "eq" | "ne" | "gt" | "lt";
                  value: string | number | boolean;
                }
              | {
                  field: string;
                  op: "in" | "notIn";
                  value: (string | number | boolean)[];
                }
              | {
                  field: string;
                  op: "hasFlag";
                  value: string;
                }
            )
          | {
              all: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            }
          | {
              any: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            };
        requiredIf?:
          | (
              | {
                  field: string;
                  op: "empty" | "notEmpty";
                }
              | {
                  field: string;
                  op: "eq" | "ne" | "gt" | "lt";
                  value: string | number | boolean;
                }
              | {
                  field: string;
                  op: "in" | "notIn";
                  value: (string | number | boolean)[];
                }
              | {
                  field: string;
                  op: "hasFlag";
                  value: string;
                }
            )
          | {
              all: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            }
          | {
              any: (
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                      | {
                          any: (
                            | {
                                field: string;
                                op: "empty" | "notEmpty";
                              }
                            | {
                                field: string;
                                op: "eq" | "ne" | "gt" | "lt";
                                value: string | number | boolean;
                              }
                            | {
                                field: string;
                                op: "in" | "notIn";
                                value: (string | number | boolean)[];
                              }
                            | {
                                field: string;
                                op: "hasFlag";
                                value: string;
                              }
                          )[];
                        }
                    )[];
                  }
              )[];
            };
        rules?: (
          | {
              type: "required";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "minLength";
              min: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "maxLength";
              max: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "pattern";
              pattern: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "min";
              min: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "max";
              max: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "dateMin";
              date: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "dateMax";
              date: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "timeNotPastIfToday";
              dateField: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "timeNotFutureIfToday";
              dateField: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "mobileIN";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "email";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "pincode";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "pan";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "aadhaar";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "ifsc";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "latinOnly";
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "equalsField";
              field: string;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "fileCount";
              min?: number;
              max?: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "fileSize";
              maxBytes: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "fileMime";
              mimeTypes: string[];
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "faceRequired";
              minFaces?: number;
              maxFaces?: number;
              message: {
                key: string;
                en: string;
              };
            }
          | {
              type: "livenessRequired";
              message: {
                key: string;
                en: string;
              };
            }
        )[];
        layout?: {
          row?: number;
          weight?: number;
        };
        options?:
          | {
              value: string;
              label: {
                key: string;
                en: string;
              };
              flags?: string[];
            }[]
          | {
              source: string;
              parentField?: string;
              searchable?: boolean;
            };
        payloadKey?: string;
        sensitive?: boolean;
        capture?: {
          mode:
            "PHOTO" | "SELFIE" | "LIVENESS" | "BARCODE" | "OCR" | "DOCUMENT";
          lens?: "BACK" | "FRONT";
          overlay?: "NONE" | "RECT" | "ID_CARD" | "A4" | "OVAL";
          instructions?: {
            key: string;
            en: string;
          };
          sampleImageUrl?: string;
          allowGallery?: boolean;
          count?: {
            min: number;
            max: number;
          };
          flash?: "AUTO" | "ON" | "OFF";
          compression?: {
            maxDimension: number;
            quality: number;
            maxBytes: number;
          };
          stamp?: {
            dateTime?: boolean;
            latLong?: boolean;
            address?: boolean;
          };
          face?: {
            minSizeRatio?: number;
            maxSizeRatio?: number;
            maxEulerY?: number;
            maxEulerZ?: number;
            minEyeOpenProb?: number;
            minBrightness?: number;
            maxBrightness?: number;
            minLaplacianVariance?: number;
            stableHoldMs?: number;
          };
          liveness?: {
            challenges?: ("BLINK" | "SMILE" | "TURN_LEFT" | "TURN_RIGHT")[];
            challengeCount?: number;
            smileThreshold?: number;
            yawThreshold?: number;
            timeoutMs?: number;
            maxAttempts?: number;
          };
          scan?: {
            formats?: (
              | "QR"
              | "AZTEC"
              | "CODE_128"
              | "CODE_39"
              | "EAN_13"
              | "EAN_8"
              | "PDF_417"
              | "DATA_MATRIX"
              | "ALL"
            )[];
            parser?: "raw" | "panQr" | "upiQr";
            continuous?: boolean;
          };
          ocr?: {
            extractor?: "pan" | "regex";
            pattern?: string;
            live?: boolean;
          };
          document?: {
            allowMlKitScanner?: boolean;
          };
        };
        addressConfig?: {
          allowNearbyPlaces?: boolean;
          allowPincodeLookup?: boolean;
          allowManual?: boolean;
          nearbySource?: string;
          sourcePayloadKey?: string;
          parts?: {
            line?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
            pincode?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
            city?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
            subDistrict?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
            district?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
            state?: {
              payloadKey: string;
              label: {
                key: string;
                en: string;
              };
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              rules?: (
                | {
                    type: "required";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "minLength";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "maxLength";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pattern";
                    pattern: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "min";
                    min: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "max";
                    max: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMin";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "dateMax";
                    date: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotPastIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "timeNotFutureIfToday";
                    dateField: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "mobileIN";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "email";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pincode";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "pan";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "aadhaar";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "ifsc";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "latinOnly";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "equalsField";
                    field: string;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileCount";
                    min?: number;
                    max?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileSize";
                    maxBytes: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "fileMime";
                    mimeTypes: string[];
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "faceRequired";
                    minFaces?: number;
                    maxFaces?: number;
                    message: {
                      key: string;
                      en: string;
                    };
                  }
                | {
                    type: "livenessRequired";
                    message: {
                      key: string;
                      en: string;
                    };
                  }
              )[];
            };
          };
        };
        locationConfig?: {
          blockMock?: boolean;
          requirePrecise?: boolean;
          maxAgeMs?: number;
          timeoutMs?: number;
          disclosure?: {
            key: string;
            en: string;
          };
        };
      }[];
      hi: {
        [key: string]: string;
      };
    }
  | {
      stepId: string;
      redirect?: {
        target: string;
        reason: string;
      };
      kind: "otp";
      challengeId: string;
      resendAfter: string;
      expiresAt: string;
    }
  | {
      stepId: string;
      redirect?: {
        target: string;
        reason: string;
      };
      kind: "biometric";
      capture: {
        provider: "rd";
        modality: "finger" | "face";
        pidOptions: string;
      };
    }
  | {
      stepId: string;
      redirect?: {
        target: string;
        reason: string;
      };
      kind: "info";
      messageCode: string;
      message?: {
        en: string;
        hi: string;
      };
      action?: "continue" | "retry";
    }
  | {
      stepId: string;
      redirect?: {
        target: string;
        reason: string;
      };
      kind: "done";
      status: "pending_review" | "active" | "rejected";
      message?: {
        en: string;
        hi: string;
      };
      reasonCode?: string;
    };
export type SubmitRegistrationStepApiArg = {
  option: string;
  "idempotency-key": string;
  body: {
    stepId: string;
    payload: {
      [key: string]: any;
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
    remainingQuantity?: number;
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
      remainingQuantity?: number;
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
      message?: string;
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
      remainingQuantity?: number;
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
      message?: string;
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
  remainingQuantity?: number;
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
  message?: string;
};
export type GetDeviceBookingApiArg = {
  id: string;
};
export type ListDeviceSubscriptionsApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      device: string;
      serial: string | null;
      plan: string;
      startsOn: string;
      endsOn: string | null;
      renewsOn: string | null;
      status: "active" | "expired" | "pending" | "cancelled";
    }[];
    nextCursor: string | null;
  };
export type ListDeviceSubscriptionsApiArg = {
  cursor?: string;
  limit?: number;
};
export type LookupDispatchRecipientApiResponse =
  /** status 200 Default Response */ {
    id: string;
    name: string;
  };
export type LookupDispatchRecipientApiArg = {
  body: {
    mobile: string;
  };
};
export type ListDeviceDispatchesApiResponse =
  /** status 200 Default Response */ {
    items: {
      bookingId: string;
      recipientId: string;
      quantity: number;
      id: string;
      device: string;
      recipientName: string;
      status: "recorded";
      createdAt: string;
    }[];
    nextCursor: string | null;
  };
export type ListDeviceDispatchesApiArg = {
  cursor?: string;
  limit?: number;
};
export type DispatchDevicesApiResponse =
  | /** status 200 Default Response */ {
      bookingId: string;
      recipientId: string;
      quantity: number;
      id: string;
      device: string;
      recipientName: string;
      status: "recorded";
      createdAt: string;
      shippingDetails: string;
      message: string;
    }
  | /** status 201 Default Response */ {
      bookingId: string;
      recipientId: string;
      quantity: number;
      id: string;
      device: string;
      recipientName: string;
      status: "recorded";
      createdAt: string;
      shippingDetails: string;
      message: string;
    }
  | /** status 202 Default Response */ {
      status: "pending";
      message: string;
      requestId: string;
    };
export type DispatchDevicesApiArg = {
  "idempotency-key": string;
  body: {
    bookingId: string;
    recipientId: string;
    shippingDetails: string;
    quantity: number;
    tpin?: string;
  };
};
export type GetDeviceDispatchApiResponse = /** status 200 Default Response */ {
  bookingId: string;
  recipientId: string;
  quantity: number;
  id: string;
  device: string;
  recipientName: string;
  status: "recorded";
  createdAt: string;
  shippingDetails: string;
  message: string;
};
export type GetDeviceDispatchApiArg = {
  id: string;
};
export type FindDeviceDispatchApiResponse = /** status 200 Default Response */ {
  dispatch: {
    bookingId: string;
    recipientId: string;
    quantity: number;
    id: string;
    device: string;
    recipientName: string;
    status: "recorded";
    createdAt: string;
    shippingDetails: string;
    message: string;
  } | null;
};
export type FindDeviceDispatchApiArg = {
  key: string;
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
      message?: string;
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
      message?: string;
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
  message?: string;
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
    message?: string;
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
      message?: string;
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
      message?: string;
    };
export type CreateUpiCollectionApiArg = {
  "idempotency-key": string;
  traceparent?: string;
  body: {
    amount: number;
    payable: number;
    customerMobile: string;
    consent: true;
    /** Required at submit and on idempotent replay. Missing values return TPIN_REQUIRED. */
    tpin?: string;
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
  message?: string;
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
    message?: string;
  };
export type CancelUpiCollectionApiArg = {
  id: string;
};
export type GetDynamicQrLimitsApiResponse = /** status 200 Default Response */ {
  minAmount: number;
  maxAmount: number;
  step: number;
  qrValiditySeconds: number;
  fee: number;
};
export type GetDynamicQrLimitsApiArg = void;
export type ListDynamicQrApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    clientRef: string;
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
export type ListDynamicQrApiArg = {
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
  cursor?: string;
  limit?: number;
};
export type CreateDynamicQrApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      clientRef: string;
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
      message?: string;
    }
  | /** status 201 Default Response */ {
      id: string;
      clientRef: string;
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
      message?: string;
    };
export type CreateDynamicQrApiArg = {
  "idempotency-key": string;
  traceparent?: string;
  body: {
    amount: number;
    payable: number;
    /** Required at submit and on idempotent replay. Missing values return TPIN_REQUIRED. */
    tpin?: string;
  };
};
export type GetDynamicQrApiResponse = /** status 200 Default Response */ {
  id: string;
  clientRef: string;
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
  message?: string;
};
export type GetDynamicQrApiArg = {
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
    category?: "TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION";
    scheme?: string;
  }[];
  categories: {
    id: "TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION";
    minAmount: number;
    maxAmount: number;
    suggestedAmounts: number[];
  }[];
  settlement: {
    minAmount: number;
    maxAmount: number;
    serviceFeeBasisPoints: number;
    gstBasisPoints: number;
  };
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
  category?: ("TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION") | null;
  last4?: string | null;
};
export type QuotePgApiArg = {
  body:
    | {
        amount: number;
        category?: "TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION";
        method: "card";
        bin: string;
        last4?: string;
      }
    | {
        amount: number;
        category?: "TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION";
        method: "net_banking";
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
    category?: ("TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION") | null;
    last4?: string | null;
    id: string;
    status: "pending" | "success" | "failed" | "expired";
    reason: ("PAYMENT_DECLINED" | "SESSION_EXPIRED") | null;
    accountNumber?: string | null;
    holderName?: string | null;
    bankName?: string | null;
    ifsc?: string | null;
    accountType?: ("savings" | "current") | null;
    mode?: "settle_now" | "settle_later";
    customerMobile?: string | null;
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
  category?: ("TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION") | null;
  last4?: string | null;
  id: string;
  status: "pending" | "success" | "failed" | "expired";
  reason: ("PAYMENT_DECLINED" | "SESSION_EXPIRED") | null;
  accountNumber?: string | null;
  holderName?: string | null;
  bankName?: string | null;
  ifsc?: string | null;
  accountType?: ("savings" | "current") | null;
  mode?: "settle_now" | "settle_later";
  customerMobile?: string | null;
  accountId: string | null;
  accountLast4: string | null;
  providerRef: string | null;
  createdAt: string;
  expiresAt: string;
  completedAt: string | null;
  message?: string;
};
export type GetPgPaymentApiArg = {
  id: string;
};
export type ListPgAccountsApiResponse = /** status 200 Default Response */ {
  items: {
    accountNumber?: string | null;
    holderName: string;
    bankName?: string | null;
    ifsc: string;
    accountType?: ("savings" | "current") | null;
    id: string;
    last4: string;
    status: "pending" | "active" | "inactive";
    otpExpiresAt: string | null;
  }[];
};
export type ListPgAccountsApiArg = void;
export type AddPgAccountApiResponse = /** status 200 Default Response */ {
  accountNumber?: string | null;
  holderName: string;
  bankName?: string | null;
  ifsc: string;
  accountType?: ("savings" | "current") | null;
  id: string;
  last4: string;
  status: "pending" | "active" | "inactive";
  otpExpiresAt: string | null;
  message: string;
};
export type AddPgAccountApiArg = {
  "idempotency-key": string;
  body: {
    verificationId: string;
    tpin: string;
  };
};
export type VerifyPgAccountApiResponse = /** status 200 Default Response */ {
  accountNumber?: string | null;
  holderName: string;
  bankName?: string | null;
  ifsc: string;
  accountType?: ("savings" | "current") | null;
  id: string;
  last4: string;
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
  accountNumber?: string | null;
  holderName: string;
  bankName?: string | null;
  ifsc: string;
  accountType?: ("savings" | "current") | null;
  id: string;
  last4: string;
  status: "pending" | "active" | "inactive";
  otpExpiresAt: string | null;
};
export type SetPgAccountStatusApiArg = {
  id: string;
  "idempotency-key": string;
  body: {
    status: "active" | "inactive";
    tpin: string;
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
      category?: ("TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION") | null;
      last4?: string | null;
      id: string;
      status: "pending" | "success" | "failed" | "expired";
      reason: ("PAYMENT_DECLINED" | "SESSION_EXPIRED") | null;
      accountNumber?: string | null;
      holderName?: string | null;
      bankName?: string | null;
      ifsc?: string | null;
      accountType?: ("savings" | "current") | null;
      mode?: "settle_now" | "settle_later";
      customerMobile?: string | null;
      accountId: string | null;
      accountLast4: string | null;
      providerRef: string | null;
      createdAt: string;
      expiresAt: string;
      completedAt: string | null;
      redirectUrl: string | null;
      message?: string;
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
      category?: ("TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION") | null;
      last4?: string | null;
      id: string;
      status: "pending" | "success" | "failed" | "expired";
      reason: ("PAYMENT_DECLINED" | "SESSION_EXPIRED") | null;
      accountNumber?: string | null;
      holderName?: string | null;
      bankName?: string | null;
      ifsc?: string | null;
      accountType?: ("savings" | "current") | null;
      mode?: "settle_now" | "settle_later";
      customerMobile?: string | null;
      accountId: string | null;
      accountLast4: string | null;
      providerRef: string | null;
      createdAt: string;
      expiresAt: string;
      completedAt: string | null;
      redirectUrl: string | null;
      message?: string;
    };
export type CreatePgSessionApiArg = {
  "idempotency-key": string;
  body:
    | {
        amount: number;
        category: "TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION";
        expectedFee: number;
        accountId: string;
        bin: string;
        last4: string;
        mode: "settle_now";
        method: "card";
        customerId: string;
        otpRef: string;
        tpin: string;
      }
    | (
        | {
            amount: number;
            category: "TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION";
            expectedFee: number;
            mode: "settle_later";
            accountId: null | null;
            customerMobile: string;
            method: "card";
            bin: string;
            last4: string;
            tpin: string;
          }
        | {
            amount: number;
            category: "TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION";
            expectedFee: number;
            mode: "settle_later";
            accountId: null | null;
            customerMobile: string;
            method: "net_banking";
            tpin: string;
          }
      );
};
export type LookupPgIfscApiResponse = /** status 200 Default Response */ {
  ifsc: string;
  bankName: string;
};
export type LookupPgIfscApiArg = {
  body: {
    ifsc: string;
  };
};
export type VerifyPgBankAccountApiResponse =
  /** status 200 Default Response */ {
    accountNumber: string;
    ifsc: string;
    accountType: "savings" | "current";
    verificationId: string;
    holderName: string;
    bankName: string;
    expiresAt: string;
    message: string;
  };
export type VerifyPgBankAccountApiArg = {
  body: {
    accountNumber: string;
    ifsc: string;
    accountType: "savings" | "current";
  };
};
export type LookupPgCustomerApiResponse = /** status 200 Default Response */ {
  id: string;
  mobile: string;
  status: "verified" | "otp_required" | "kyc_required";
  name: string | null;
  email: string | null;
  digiLockerVerified: boolean;
};
export type LookupPgCustomerApiArg = {
  body: {
    mobile: string;
  };
};
export type SendPgCustomerOtpApiResponse = /** status 200 Default Response */ {
  otpRef: string;
  expiresAt: string;
  resendAvailableAt: string;
  message: string;
};
export type SendPgCustomerOtpApiArg = {
  customerId: string;
  body:
    | {
        purpose: "onboarding";
      }
    | {
        purpose: "payment";
        intent: {
          amount: number;
          category: "TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION";
          expectedFee: number;
          accountId: string;
          bin: string;
          last4: string;
        };
      };
};
export type VerifyPgCustomerOtpApiResponse =
  /** status 200 Default Response */ {
    customer: {
      id: string;
      mobile: string;
      status: "verified" | "otp_required" | "kyc_required";
      name: string | null;
      email: string | null;
      digiLockerVerified: boolean;
    };
    otpRef: string;
    message: string;
  };
export type VerifyPgCustomerOtpApiArg = {
  customerId: string;
  body: {
    otp: string;
    otpRef: string;
  };
};
export type StartPgCustomerKycApiResponse = /** status 200 Default Response */ {
  redirectUrl: string;
  expiresAt: string;
};
export type StartPgCustomerKycApiArg = {
  customerId: string;
};
export type GetPgCustomerKycApiResponse = /** status 200 Default Response */ {
  id: string;
  mobile: string;
  status: "verified" | "otp_required" | "kyc_required";
  name: string | null;
  email: string | null;
  digiLockerVerified: boolean;
};
export type GetPgCustomerKycApiArg = {
  customerId: string;
};
export type UpdatePgCustomerProfileApiResponse =
  /** status 200 Default Response */ {
    id: string;
    mobile: string;
    status: "verified" | "otp_required" | "kyc_required";
    name: string | null;
    email: string | null;
    digiLockerVerified: boolean;
    message: string;
  };
export type UpdatePgCustomerProfileApiArg = {
  customerId: string;
  body: {
    email: string;
  };
};
export type ListPgCustomerAccountsApiResponse =
  /** status 200 Default Response */ {
    items: {
      accountNumber?: string | null;
      holderName: string;
      bankName?: string | null;
      ifsc: string;
      accountType?: ("savings" | "current") | null;
      id: string;
      last4: string;
      status: "pending" | "active" | "inactive";
      otpExpiresAt: string | null;
    }[];
  };
export type ListPgCustomerAccountsApiArg = {
  customerId: string;
};
export type AddPgCustomerAccountApiResponse =
  /** status 200 Default Response */ {
    accountNumber?: string | null;
    holderName: string;
    bankName?: string | null;
    ifsc: string;
    accountType?: ("savings" | "current") | null;
    id: string;
    last4: string;
    status: "pending" | "active" | "inactive";
    otpExpiresAt: string | null;
    message: string;
  };
export type AddPgCustomerAccountApiArg = {
  customerId: string;
  "idempotency-key": string;
  body: {
    verificationId: string;
    tpin: string;
  };
};
export type VerifyPgCustomerBankAccountApiResponse =
  /** status 200 Default Response */ {
    accountNumber: string;
    ifsc: string;
    accountType: "savings" | "current";
    verificationId: string;
    holderName: string;
    bankName: string;
    expiresAt: string;
    message: string;
  };
export type VerifyPgCustomerBankAccountApiArg = {
  customerId: string;
  body: {
    accountNumber: string;
    ifsc: string;
    accountType: "savings" | "current";
  };
};
export type GetPgWalletApiResponse = /** status 200 Default Response */ {
  balance: number;
  currency: "INR";
};
export type GetPgWalletApiArg = void;
export type QuotePgSettlementApiResponse = /** status 200 Default Response */ {
  accountId: string;
  amount: number;
  serviceFee: number;
  gst: number;
  totalCharges: number;
  debitAmount: number;
  availableBalance: number;
};
export type QuotePgSettlementApiArg = {
  body: {
    accountId: string;
    amount: number;
  };
};
export type GetPgStatsApiResponse = /** status 200 Default Response */ {
  period: "daily" | "monthly";
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
  totals: {
    category: "TRAVEL" | "UTILITY" | "FASTAG" | "EDUCATION";
    count: number;
    amount: number;
    fee: number;
    settlementAmount: number;
  }[];
};
export type GetPgStatsApiArg = {
  period: "daily" | "monthly";
};
export type ListPgReportsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    label: string;
    filters: {
      name: string;
      label: string;
      type: "date" | "text" | "select";
      required: boolean;
      options?: {
        value: string;
        label: string;
      }[];
    }[];
  }[];
};
export type ListPgReportsApiArg = void;
export type GetPgReportApiResponse = /** status 200 Default Response */ {
  rows: string[][];
  nextCursor: string | null;
  actions?: {
    rowIndex: number;
    actions: {
      name: string;
      label: string;
      reference: string;
      context?: {
        counterpartyId: string;
        remainingPaise: number;
      };
    }[];
  }[];
};
export type GetPgReportApiArg = {
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
  searchField?: string;
  search?: string;
  cursor?: string;
  limit?: number;
  reportId: string;
};
export type ExportPgReportApiResponse =
  /** status 200 Default Response */ string;
export type ExportPgReportApiArg = {
  /** Calendar date in Asia/Kolkata (IST) */
  from: string;
  /** Calendar date in Asia/Kolkata (IST) */
  to: string;
  searchField?: string;
  search?: string;
  reportId: string;
};
export type CreatePgSettlementApiResponse =
  | /** status 200 Default Response */ {
      accountId: string;
      amount: number;
      serviceFee: number;
      gst: number;
      totalCharges: number;
      debitAmount: number;
      availableBalance: number;
      accountNumber?: string | null;
      holderName?: string | null;
      bankName?: string | null;
      ifsc?: string | null;
      accountType?: ("savings" | "current") | null;
      id: string;
      status: "success";
      createdAt: string;
      message: string;
    }
  | /** status 201 Default Response */ {
      accountId: string;
      amount: number;
      serviceFee: number;
      gst: number;
      totalCharges: number;
      debitAmount: number;
      availableBalance: number;
      accountNumber?: string | null;
      holderName?: string | null;
      bankName?: string | null;
      ifsc?: string | null;
      accountType?: ("savings" | "current") | null;
      id: string;
      status: "success";
      createdAt: string;
      message: string;
    };
export type CreatePgSettlementApiArg = {
  "idempotency-key": string;
  body: {
    accountId: string;
    amount: number;
    expectedCharges: number;
    tpin: string;
  };
};
export type GetPgTransferConfigApiResponse =
  /** status 200 Default Response */ {
    imps: {
      minAmount: number;
      maxAmount: number;
      dailyLimit: number;
      pennyDropFee: number;
      feeBasisPoints: number;
      gstBasisPoints: number;
    };
    intra: {
      minAmount: number;
      maxAmount: number;
      fixedBasisPoints: number;
    };
    inter: {
      minAmount: number;
      maxAmount: number;
      step: number;
    };
    topUp: {
      minAmount: number;
      maxAmount: number;
      step: number;
      sessionValiditySeconds: number;
    };
  };
export type GetPgTransferConfigApiArg = void;
export type LookupPgImpsSenderApiResponse =
  | /** status 200 Default Response */ {
      status: "found";
      name: string;
      mobile: string;
      profile: {
        firstName: string;
        lastName: string;
        dob: string;
        gender: "male" | "female" | "other";
        pincode: string;
        stateName: string;
        address1: string;
        address2?: string;
        district: string;
        city: string;
        documentType: "aadhaar" | "voter_id";
        idLast4: string;
      };
      remainingDailyLimit: number;
      dailyLimit: number;
      beneficiaries: {
        bankName: string;
        accountNumber: string;
        ifsc: string;
        nickname: string;
        id: string;
        holderName: string;
        status: "active" | "inactive";
      }[];
    }
  | {
      status: "otp_required";
    }
  | {
      status: "registration_required";
    };
export type LookupPgImpsSenderApiArg = {
  body: {
    mobile: string;
    service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
  };
};
export type LookupPgImpsPincodeApiResponse =
  /** status 200 Default Response */ {
    pincode: string;
    state: string;
    district: string;
    tehsils: string[];
  };
export type LookupPgImpsPincodeApiArg = {
  body: {
    pincode: string;
  };
};
export type RegisterPgImpsSenderApiResponse =
  | /** status 200 Default Response */ {
      status: "found";
      name: string;
      mobile: string;
      profile: {
        firstName: string;
        lastName: string;
        dob: string;
        gender: "male" | "female" | "other";
        pincode: string;
        stateName: string;
        address1: string;
        address2?: string;
        district: string;
        city: string;
        documentType: "aadhaar" | "voter_id";
        idLast4: string;
      };
      remainingDailyLimit: number;
      dailyLimit: number;
      beneficiaries: {
        bankName: string;
        accountNumber: string;
        ifsc: string;
        nickname: string;
        id: string;
        holderName: string;
        status: "active" | "inactive";
      }[];
      message: string;
    }
  | {
      status: "otp_required";
    }
  | {
      status: "registration_required";
    };
export type RegisterPgImpsSenderApiArg = {
  body: {
    mobile: string;
    service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
    firstName: string;
    lastName: string;
    dob: string;
    gender: "male" | "female" | "other";
    pincode: string;
    stateName: string;
    address1: string;
    address2?: string;
    district: string;
    city: string;
    documentType: "aadhaar" | "voter_id";
    idNumber: string;
  };
};
export type SendPgImpsOtpApiResponse = /** status 200 Default Response */ {
  otpRef: string;
  expiresAt: string;
  resendAvailableAt: string;
  message?: string;
};
export type SendPgImpsOtpApiArg = {
  body:
    | {
        mobile: string;
        service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
        purpose: "view";
      }
    | {
        mobile: string;
        service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
        beneficiaryId: string;
        amount: number;
        nickname: string;
        expectedCharges: number;
        isMerchantOtp: boolean;
        purpose: "transfer";
      };
};
export type VerifyPgImpsOtpApiResponse = /** status 200 Default Response */ {
  otpRef: string;
  purpose: "view" | "transfer";
  message?: string;
};
export type VerifyPgImpsOtpApiArg = {
  body: {
    mobile: string;
    service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
    otp: string;
    otpRef: string;
  };
};
export type ListPgImpsBanksApiResponse = /** status 200 Default Response */ {
  items: {
    bankName: string;
    ifsc: string;
  }[];
};
export type ListPgImpsBanksApiArg = void;
export type QuotePgImpsPennyDropApiResponse =
  /** status 200 Default Response */ {
    fee: number;
    gst: number;
    totalCharges: number;
  };
export type QuotePgImpsPennyDropApiArg = {
  body: {
    mobile: string;
    service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
  };
};
export type VerifyPgImpsBeneficiaryApiResponse =
  | /** status 200 Default Response */ {
      bankName: string;
      accountNumber: string;
      ifsc: string;
      nickname: string;
      fee: number;
      gst: number;
      totalCharges: number;
      verificationId: string;
      holderName: string;
      expiresAt: string;
      message?: string;
    }
  | /** status 201 Default Response */ {
      bankName: string;
      accountNumber: string;
      ifsc: string;
      nickname: string;
      fee: number;
      gst: number;
      totalCharges: number;
      verificationId: string;
      holderName: string;
      expiresAt: string;
      message?: string;
    };
export type VerifyPgImpsBeneficiaryApiArg = {
  "idempotency-key": string;
  body: {
    mobile: string;
    service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
    bankName: string;
    accountNumber: string;
    ifsc: string;
    nickname: string;
    expectedCharges: number;
    tpin: string;
  };
};
export type ConfirmPgImpsBeneficiaryApiResponse =
  /** status 200 Default Response */ {
    bankName: string;
    accountNumber: string;
    ifsc: string;
    nickname: string;
    id: string;
    holderName: string;
    status: "active" | "inactive";
    message?: string;
  };
export type ConfirmPgImpsBeneficiaryApiArg = {
  body: {
    mobile: string;
    service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
    verificationId: string;
  };
};
export type DeactivatePgImpsBeneficiaryApiResponse =
  /** status 200 Default Response */ {
    bankName: string;
    accountNumber: string;
    ifsc: string;
    nickname: string;
    id: string;
    holderName: string;
    status: "active" | "inactive";
    message?: string;
  };
export type DeactivatePgImpsBeneficiaryApiArg = {
  body: {
    mobile: string;
    service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
    beneficiaryId: string;
  };
};
export type QuotePgImpsTransferApiResponse =
  /** status 200 Default Response */ {
    fee: number;
    gst: number;
    totalCharges: number;
    amount: number;
    debitAmount: number;
    remainingDailyLimit: number;
  };
export type QuotePgImpsTransferApiArg = {
  body: {
    mobile: string;
    service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
    beneficiaryId: string;
    amount: number;
  };
};
export type CreatePgImpsTransferApiResponse =
  | /** status 200 Default Response */ {
      fee: number;
      gst: number;
      totalCharges: number;
      amount: number;
      debitAmount: number;
      remainingDailyLimit: number;
      id: string;
      service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
      mobile: string;
      beneficiary: {
        bankName: string;
        accountNumber: string;
        ifsc: string;
        nickname: string;
        id: string;
        holderName: string;
        status: "active" | "inactive";
      };
      nickname: string;
      status: "success" | "failed";
      reason: "PARTNER_DECLINED" | null;
      createdAt: string;
      message?: string;
    }
  | /** status 201 Default Response */ {
      fee: number;
      gst: number;
      totalCharges: number;
      amount: number;
      debitAmount: number;
      remainingDailyLimit: number;
      id: string;
      service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
      mobile: string;
      beneficiary: {
        bankName: string;
        accountNumber: string;
        ifsc: string;
        nickname: string;
        id: string;
        holderName: string;
        status: "active" | "inactive";
      };
      nickname: string;
      status: "success" | "failed";
      reason: "PARTNER_DECLINED" | null;
      createdAt: string;
      message?: string;
    };
export type CreatePgImpsTransferApiArg = {
  "idempotency-key": string;
  body: {
    mobile: string;
    service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
    beneficiaryId: string;
    amount: number;
    nickname: string;
    expectedCharges: number;
    isMerchantOtp: boolean;
    otpRef: string;
    tpin: string;
  };
};
export type ListPgImpsTransfersApiResponse =
  /** status 200 Default Response */ {
    items: {
      fee: number;
      gst: number;
      totalCharges: number;
      amount: number;
      debitAmount: number;
      remainingDailyLimit: number;
      id: string;
      service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
      mobile: string;
      beneficiary: {
        bankName: string;
        accountNumber: string;
        ifsc: string;
        nickname: string;
        id: string;
        holderName: string;
        status: "active" | "inactive";
      };
      nickname: string;
      status: "success" | "failed";
      reason: "PARTNER_DECLINED" | null;
      createdAt: string;
    }[];
  };
export type ListPgImpsTransfersApiArg = {
  service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
};
export type GetPgImpsTransferApiResponse = /** status 200 Default Response */ {
  fee: number;
  gst: number;
  totalCharges: number;
  amount: number;
  debitAmount: number;
  remainingDailyLimit: number;
  id: string;
  service: "SENDER_TRANSFER" | "VENDOR_TRANSFER";
  mobile: string;
  beneficiary: {
    bankName: string;
    accountNumber: string;
    ifsc: string;
    nickname: string;
    id: string;
    holderName: string;
    status: "active" | "inactive";
  };
  nickname: string;
  status: "success" | "failed";
  reason: "PARTNER_DECLINED" | null;
  createdAt: string;
  message?: string;
};
export type GetPgImpsTransferApiArg = {
  id: string;
};
export type LookupPgIntraRecipientApiResponse =
  /** status 200 Default Response */ {
    id: string;
    name: string;
    mobile: string;
    zone: string;
  };
export type LookupPgIntraRecipientApiArg = {
  body: {
    mobile: string;
  };
};
export type QuotePgIntraTransferApiResponse =
  /** status 200 Default Response */ {
    recipientId: string;
    amount: number;
    customBasisPoints: number;
    fixedBasisPoints: number;
    fixedCharge: number;
    customCharge: number;
    finalAmount: number;
    balance: number;
  };
export type QuotePgIntraTransferApiArg = {
  body: {
    recipientId: string;
    amount: number;
    customBasisPoints: number;
  };
};
export type CreatePgIntraTransferApiResponse =
  | /** status 200 Default Response */ {
      recipientId: string;
      amount: number;
      customBasisPoints: number;
      fixedBasisPoints: number;
      fixedCharge: number;
      customCharge: number;
      finalAmount: number;
      balance: number;
      id: string;
      recipient: {
        id: string;
        name: string;
        mobile: string;
        zone: string;
      };
      status: "success";
      createdAt: string;
      message?: string;
    }
  | /** status 201 Default Response */ {
      recipientId: string;
      amount: number;
      customBasisPoints: number;
      fixedBasisPoints: number;
      fixedCharge: number;
      customCharge: number;
      finalAmount: number;
      balance: number;
      id: string;
      recipient: {
        id: string;
        name: string;
        mobile: string;
        zone: string;
      };
      status: "success";
      createdAt: string;
      message?: string;
    };
export type CreatePgIntraTransferApiArg = {
  "idempotency-key": string;
  body: {
    recipientId: string;
    amount: number;
    customBasisPoints: number;
    expectedFinalAmount: number;
    tpin: string;
  };
};
export type ListPgInterAgentsApiResponse = /** status 200 Default Response */ {
  items: {
    id: string;
    name: string;
    mobile: string;
    zone: string;
    balance: number;
    relationship: "parent" | "sub_agent";
  }[];
};
export type ListPgInterAgentsApiArg = void;
export type SearchPgInterAgentApiResponse = /** status 200 Default Response */ {
  id: string;
  name: string;
  mobile: string;
  zone: string;
  balance: number;
  relationship: "parent" | "sub_agent";
};
export type SearchPgInterAgentApiArg = {
  body: {
    mobile: string;
  };
};
export type CreatePgInterTransferApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      counterparty: {
        id: string;
        name: string;
        mobile: string;
        zone: string;
      };
      amount: number;
      mode: "push" | "pull" | "pull_any";
      originalTransferId: string | null;
      remaining: number | null;
      status: "success";
      createdAt: string;
      message?: string;
    }
  | /** status 201 Default Response */ {
      id: string;
      counterparty: {
        id: string;
        name: string;
        mobile: string;
        zone: string;
      };
      amount: number;
      mode: "push" | "pull" | "pull_any";
      originalTransferId: string | null;
      remaining: number | null;
      status: "success";
      createdAt: string;
      message?: string;
    };
export type CreatePgInterTransferApiArg = {
  "idempotency-key": string;
  body: {
    counterpartyId: string;
    amount: number;
    mode: "push" | "pull" | "pull_any";
    originalTransferId?: string;
    tpin: string;
  };
};
export type CreatePgTopUpApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      amount: number;
      status: "pending" | "success" | "failed" | "expired";
      redirectUrl: string | null;
      expiresAt: string;
      createdAt: string;
      completedAt: string | null;
      message?: string;
    }
  | /** status 201 Default Response */ {
      id: string;
      amount: number;
      status: "pending" | "success" | "failed" | "expired";
      redirectUrl: string | null;
      expiresAt: string;
      createdAt: string;
      completedAt: string | null;
      message?: string;
    };
export type CreatePgTopUpApiArg = {
  "idempotency-key": string;
  body: {
    amount: number;
    tpin: string;
  };
};
export type GetPgTopUpApiResponse = /** status 200 Default Response */ {
  id: string;
  amount: number;
  status: "pending" | "success" | "failed" | "expired";
  redirectUrl: string | null;
  expiresAt: string;
  createdAt: string;
  completedAt: string | null;
  message?: string;
};
export type GetPgTopUpApiArg = {
  id: string;
};
export type ListPgCreditAccountsApiResponse =
  /** status 200 Default Response */ {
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
      depositDateWindowDays: number;
    };
  };
export type ListPgCreditAccountsApiArg = void;
export type UploadPgCreditSlipApiResponse = /** status 201 Default Response */ {
  slipId: string;
};
export type UploadPgCreditSlipApiArg = {
  body: Blob;
};
export type CreatePgCreditRequestApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      account: {
        bankName: string;
        accountLast4: string;
      };
      mode: "neft" | "rtgs" | "imps" | "cash";
      amount: number;
      utrLast4: string | null;
      utr: string | null;
      depositDate: string;
      branch: string | null;
      branchName: string | null;
      branchCode: string | null;
      remarks: string | null;
      hasSlip: boolean;
      slipId: string | null;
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
      message?: string;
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
      utr: string | null;
      depositDate: string;
      branch: string | null;
      branchName: string | null;
      branchCode: string | null;
      remarks: string | null;
      hasSlip: boolean;
      slipId: string | null;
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
      message?: string;
    };
export type CreatePgCreditRequestApiArg = {
  "idempotency-key": string;
  body:
    | {
        depositDate: string;
        branchName: string;
        branchCode: string;
        remarks: string;
        slipId: string;
        accountId: string;
        amount: number;
        mode: "neft" | "rtgs" | "imps";
        utr: string;
        tpin: string;
      }
    | {
        depositDate: string;
        branchName: string;
        branchCode: string;
        remarks: string;
        slipId: string;
        accountId: string;
        amount: number;
        mode: "cash";
        utr?: string;
        tpin: string;
      };
};
export type GetPgCreditRequestApiResponse = /** status 200 Default Response */ {
  id: string;
  account: {
    bankName: string;
    accountLast4: string;
  };
  mode: "neft" | "rtgs" | "imps" | "cash";
  amount: number;
  utrLast4: string | null;
  utr: string | null;
  depositDate: string;
  branch: string | null;
  branchName: string | null;
  branchCode: string | null;
  remarks: string | null;
  hasSlip: boolean;
  slipId: string | null;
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
  message?: string;
};
export type GetPgCreditRequestApiArg = {
  id: string;
};
export type LookupCmsEmployeeApiResponse = /** status 200 Default Response */ {
  code: string;
  name: string;
  branch: string;
  hub: string;
  state: string;
  maskedMobile: string;
};
export type LookupCmsEmployeeApiArg = {
  code: string;
};
export type QuoteCmsDepositionApiResponse = /** status 200 Default Response */ {
  employeeCode: string;
  rupees: number;
  amount: number;
  fee: number;
  total: number;
};
export type QuoteCmsDepositionApiArg = {
  body: {
    employeeCode: string;
    rupees: number;
  };
};
export type InitiateCmsDepositionApiResponse =
  | /** status 200 Default Response */ {
      billerId: string;
      billerName: string;
      reference: string;
      id: string;
      kind: "cash_pickup";
      amount: number;
      fee: number;
      total: number;
      status: "pending" | "success" | "failed";
      reason: string | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
      challenge: {
        challengeId: string;
        attemptsLeft: number;
        resendsLeft: number;
        resendAt: string;
        expiresAt: string;
      } | null;
      message: string;
    }
  | /** status 201 Default Response */ {
      billerId: string;
      billerName: string;
      reference: string;
      id: string;
      kind: "cash_pickup";
      amount: number;
      fee: number;
      total: number;
      status: "pending" | "success" | "failed";
      reason: string | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
      challenge: {
        challengeId: string;
        attemptsLeft: number;
        resendsLeft: number;
        resendAt: string;
        expiresAt: string;
      } | null;
      message: string;
    }
  | /** status 202 Default Response */ {
      status: "pending";
      message: string;
      requestId: string;
    };
export type InitiateCmsDepositionApiArg = {
  "idempotency-key": string;
  body: {
    employeeCode: string;
    rupees: number;
    expectedTotal: number;
    tpin?: string;
  };
};
export type FindCmsDepositionApiResponse = /** status 200 Default Response */ {
  deposition: {
    billerId: string;
    billerName: string;
    reference: string;
    id: string;
    kind: "cash_pickup";
    amount: number;
    fee: number;
    total: number;
    status: "pending" | "success" | "failed";
    reason: string | null;
    providerRef: string | null;
    createdAt: string;
    completedAt: string | null;
    challenge: {
      challengeId: string;
      attemptsLeft: number;
      resendsLeft: number;
      resendAt: string;
      expiresAt: string;
    } | null;
    message: string;
  } | null;
};
export type FindCmsDepositionApiArg = {
  key: string;
};
export type GetCmsDepositionApiResponse = /** status 200 Default Response */ {
  billerId: string;
  billerName: string;
  reference: string;
  id: string;
  kind: "cash_pickup";
  amount: number;
  fee: number;
  total: number;
  status: "pending" | "success" | "failed";
  reason: string | null;
  providerRef: string | null;
  createdAt: string;
  completedAt: string | null;
  challenge: {
    challengeId: string;
    attemptsLeft: number;
    resendsLeft: number;
    resendAt: string;
    expiresAt: string;
  } | null;
  message: string;
};
export type GetCmsDepositionApiArg = {
  id: string;
};
export type VerifyCmsDepositionApiResponse =
  | /** status 200 Default Response */ {
      billerId: string;
      billerName: string;
      reference: string;
      id: string;
      kind: "cash_pickup";
      amount: number;
      fee: number;
      total: number;
      status: "pending" | "success" | "failed";
      reason: string | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
      challenge: {
        challengeId: string;
        attemptsLeft: number;
        resendsLeft: number;
        resendAt: string;
        expiresAt: string;
      } | null;
      message: string;
    }
  | /** status 202 Default Response */ {
      status: "pending";
      message: string;
      requestId: string;
    };
export type VerifyCmsDepositionApiArg = {
  id: string;
  body: {
    challengeId: string;
    attemptsLeft: number;
    otp: string;
  };
};
export type ResendCmsDepositionOtpApiResponse =
  /** status 200 Default Response */ {
    billerId: string;
    billerName: string;
    reference: string;
    id: string;
    kind: "cash_pickup";
    amount: number;
    fee: number;
    total: number;
    status: "pending" | "success" | "failed";
    reason: string | null;
    providerRef: string | null;
    createdAt: string;
    completedAt: string | null;
    challenge: {
      challengeId: string;
      attemptsLeft: number;
      resendsLeft: number;
      resendAt: string;
      expiresAt: string;
    } | null;
    message: string;
  };
export type ResendCmsDepositionOtpApiArg = {
  id: string;
  body: {
    challengeId: string;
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
    kind?: "cash_pickup";
    amount: number;
    fee: number;
    total: number;
    status: "pending" | "success" | "failed";
    reason: string | null;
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
};
export type PayCmsApiResponse =
  | /** status 200 Default Response */ {
      billerId: string;
      billerName: string;
      reference: string;
      id: string;
      kind?: "cash_pickup";
      amount: number;
      fee: number;
      total: number;
      status: "pending" | "success" | "failed";
      reason: string | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
      message?: string;
    }
  | /** status 201 Default Response */ {
      billerId: string;
      billerName: string;
      reference: string;
      id: string;
      kind?: "cash_pickup";
      amount: number;
      fee: number;
      total: number;
      status: "pending" | "success" | "failed";
      reason: string | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
      message?: string;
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
  kind?: "cash_pickup";
  amount: number;
  fee: number;
  total: number;
  status: "pending" | "success" | "failed";
  reason: string | null;
  providerRef: string | null;
  createdAt: string;
  completedAt: string | null;
  message?: string;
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
    /** Available member balance in paise */
    balance: number;
    reversible: boolean;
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
    kind: "credit" | "inter_network" | "reversal";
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
    kind: "credit" | "inter_network" | "reversal";
    recipientId: string;
    amount: number;
  };
};
export type ListNetworkTransfersApiResponse =
  /** status 200 Default Response */ {
    items: {
      id: string;
      kind: "credit" | "inter_network" | "reversal";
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
      reason: string | null;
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
  kind?: "credit" | "inter_network" | "reversal";
  direction?: "sent" | "received";
  cursor?: string;
  limit?: number;
};
export type CreateNetworkTransferApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      kind: "credit" | "inter_network" | "reversal";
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
      reason: string | null;
      createdAt: string;
      completedAt: string | null;
      message?: string;
    }
  | /** status 201 Default Response */ {
      id: string;
      kind: "credit" | "inter_network" | "reversal";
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
      reason: string | null;
      createdAt: string;
      completedAt: string | null;
      message?: string;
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
  kind: "credit" | "inter_network" | "reversal";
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
  reason: string | null;
  createdAt: string;
  completedAt: string | null;
  message?: string;
};
export type GetNetworkTransferApiArg = {
  id: string;
};
export type GetNetworkReversalApiResponse = /** status 200 Default Response */ {
  id: string;
  kind: "credit" | "inter_network" | "reversal";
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
  reason: string | null;
  createdAt: string;
  completedAt: string | null;
  message?: string;
};
export type GetNetworkReversalApiArg = {
  id: string;
};
export type FindNetworkReversalApiResponse =
  /** status 200 Default Response */ {
    transfer: {
      id: string;
      kind: "credit" | "inter_network" | "reversal";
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
      reason: string | null;
      createdAt: string;
      completedAt: string | null;
      message?: string;
    } | null;
    failed?: {
      message: string;
      requestId: string;
    };
  };
export type FindNetworkReversalApiArg = {
  key: string;
};
export type GetNetworkConsentApiResponse = /** status 200 Default Response */ {
  accepted: boolean;
  termsVersion: string;
  terms: string;
  updatedAt: string | null;
  managerId: string | null;
  reversal: {
    accepted: boolean;
    termsVersion: string;
    terms: string;
    updatedAt: string | null;
  };
};
export type GetNetworkConsentApiArg = void;
export type SetNetworkConsentApiResponse = /** status 200 Default Response */ {
  accepted: boolean;
  termsVersion: string;
  terms: string;
  updatedAt: string | null;
  managerId: string | null;
  reversal: {
    accepted: boolean;
    termsVersion: string;
    terms: string;
    updatedAt: string | null;
  };
};
export type SetNetworkConsentApiArg = {
  body: {
    accepted: boolean;
    termsVersion: string;
    managerId: string;
  };
};
export type SetNetworkReversalConsentApiResponse =
  /** status 200 Default Response */ {
    accepted: boolean;
    termsVersion: string;
    terms: string;
    updatedAt: string | null;
    managerId: string | null;
    reversal: {
      accepted: boolean;
      termsVersion: string;
      terms: string;
      updatedAt: string | null;
    };
  };
export type SetNetworkReversalConsentApiArg = {
  body: {
    accepted: boolean;
    termsVersion: string;
    managerId: string;
    otp?: {
      challengeId: string;
      code: string;
    };
  };
};
export type IssueNetworkConsentOtpApiResponse =
  /** status 200 Default Response */ {
    challengeId: string;
    expiresIn: number;
    resendIn: number | null;
    sendsLeft: number;
  };
export type IssueNetworkConsentOtpApiArg = {
  body: {
    termsVersion: string;
    managerId: string;
  };
};
export type GetNetworkConsentOtpDeliveryApiResponse =
  /** status 200 Default Response */ {
    status: "queued" | "sent" | "failed";
    reason?: "TEST_MODE_NUMBER" | "PROVIDER_UNAVAILABLE" | "DELIVERY_FAILED";
    message?: string;
  };
export type GetNetworkConsentOtpDeliveryApiArg = {
  id: string;
};
export type CreateNetworkReversalApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      kind: "credit" | "inter_network" | "reversal";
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
      reason: string | null;
      createdAt: string;
      completedAt: string | null;
      message?: string;
    }
  | /** status 201 Default Response */ {
      id: string;
      kind: "credit" | "inter_network" | "reversal";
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
      reason: string | null;
      createdAt: string;
      completedAt: string | null;
      message?: string;
    }
  | /** status 202 Default Response */ {
      status: "pending";
      message: string;
      requestId: string;
    };
export type CreateNetworkReversalApiArg = {
  "idempotency-key": string;
  body: {
    quoteId: string;
    expectedTotal: number;
    remarks?: string;
    tpin?: string;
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
      partner: "zopper" | "insurancedekho" | "gibl";
      vehicleNumber: string | null;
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
export type ListInsurancePartnersApiResponse =
  /** status 200 Default Response */ {
    items: {
      code: "zopper" | "insurancedekho" | "gibl";
      name: string;
      countdownSeconds: number;
    }[];
  };
export type ListInsurancePartnersApiArg = void;
export type GetInsuranceRenewalRedirectApiResponse =
  /** status 200 Default Response */ {
    id: string;
    partner: "zopper" | "insurancedekho" | "gibl";
    partnerName: string;
    vehicleNumber: string | null;
    redirectUrl: string;
  };
export type GetInsuranceRenewalRedirectApiArg = {
  id: string;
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
    reason: string | null;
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
};
export type PayLicPremiumApiResponse =
  | /** status 200 Default Response */ {
      id: string;
      amount: number;
      fee: number;
      total: number;
      policyNumber: string;
      status: "pending" | "success" | "failed";
      reason: string | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
      message?: string;
    }
  | /** status 201 Default Response */ {
      id: string;
      amount: number;
      fee: number;
      total: number;
      policyNumber: string;
      status: "pending" | "success" | "failed";
      reason: string | null;
      providerRef: string | null;
      createdAt: string;
      completedAt: string | null;
      message?: string;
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
  reason: string | null;
  providerRef: string | null;
  createdAt: string;
  completedAt: string | null;
  message?: string;
};
export type GetLicPaymentApiArg = {
  id: string;
};
export type GetOnboardingConfigApiResponse =
  /** status 200 Default Response */ {
    version: number;
    config: {
      schemaVersion?: 1 | 2;
      steps: {
        id:
          | "language"
          | "mobile_pan"
          | "mobile_otp"
          | "agent_type"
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
        enabled: boolean;
        when?: {
          agentType: ("agent" | "distributor")[];
        };
      }[];
      fields: {
        "personal.name": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "personal.dob": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "personal.email": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "personal.gender": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "personal.education": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "personal.maritalStatus": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "personal.religion": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "personal.referralCode": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "personal.employeeCode": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "address.line1": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "address.line2": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "address.pincode": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "address.state": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "address.district": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "address.tehsil": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "address.city": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "address.entryMode": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "declarations.politicallyExposed": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "declarations.selfDeclared": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "business.name": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "business.category": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "business.areaType": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "business.gstin": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "bank.accountType": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "bank.accountNumber": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "bank.ifsc": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
        "bank.holderName": {
          visible: boolean;
          required: boolean;
          label: {
            en: string;
            hi: string;
          };
          placeholder?: {
            en: string;
            hi: string;
          };
          minLength?: number;
          maxLength?: number;
          pattern?: string;
          minAgeYears?: number;
          maxAgeYears?: number;
          options?: {
            code: string;
            label: {
              en: string;
              hi: string;
            };
          }[];
          allowOther?: boolean;
          otherMaxLength?: number;
          masked?: boolean;
          revealSeconds?: number;
        };
      };
      formSteps?: {
        personal?: {
          [key: string]: any;
        };
        address?: {
          [key: string]: any;
        };
        business?: {
          [key: string]: any;
        };
        bank?: {
          [key: string]: any;
        };
      };
      documents: {
        requiredByAgentType: {
          agent: (
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
            | "bank_proof"
          )[];
          distributor: (
            | "pan_card"
            | "aadhaar_front"
            | "aadhaar_back"
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
            | "bank_proof"
          )[];
        };
        businessProofSubtypes: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
          exampleImage?: string;
        }[];
      };
      deepLinks: {
        [key: string]:
          | "language"
          | "mobile_pan"
          | "mobile_otp"
          | "agent_type"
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
      };
      meta: {
        minSdkVersion?: string;
      };
    };
  };
export type GetOnboardingConfigApiArg = {
  schemaVersion?: "1" | "2";
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
};
export type StartOnboardingSessionApiResponse =
  /** status 200 Default Response */ {
    challengeId: string;
    expiresIn: number;
    resendIn: number | null;
    sendsLeft: number;
    sessionId: string;
    message?: string;
    policy: {
      blockMockLocation: boolean;
    };
  };
export type StartOnboardingSessionApiArg = {
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    mobile: string;
    pan: string;
    locale: "en" | "hi";
    agentType?: any;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
export type StartRekycSessionApiResponse = /** status 200 Default Response */ {
  challengeId: string;
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
  sessionId: string;
  message?: string;
  policy: {
    blockMockLocation: boolean;
  };
};
export type StartRekycSessionApiArg = {
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    sourceReviewId?: string;
    mobile: string;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
export type StartResumeSessionApiResponse = /** status 200 Default Response */ {
  challengeId: string;
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
  sessionId: string;
  policy: {
    blockMockLocation: boolean;
  };
  message: string;
};
export type StartResumeSessionApiArg = {
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    identifier: string;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
export type ResendOnboardingOtpApiResponse =
  /** status 200 Default Response */ {
    challengeId: string;
    expiresIn: number;
    resendIn: number | null;
    sendsLeft: number;
    sessionId: string;
    message?: string;
  };
export type ResendOnboardingOtpApiArg = {
  id: string;
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
export type GetOnboardingOtpDeliveryApiResponse =
  /** status 200 Default Response */ {
    status: "queued" | "sent" | "failed";
    reason?: "TEST_MODE_NUMBER" | "PROVIDER_UNAVAILABLE" | "DELIVERY_FAILED";
    message?: string;
  };
export type GetOnboardingOtpDeliveryApiArg = {
  id: string;
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
};
export type VerifyOnboardingOtpApiResponse =
  | /** status 200 Default Response */ {
      accessToken: string;
      tokenType: "Bearer";
      expiresIn: number;
      state: "new";
      policy: {
        blockMockLocation: boolean;
      };
    }
  | {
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
                | "aadhaar_photo"
                | "business_proof"
                | "business_goods_photo"
                | "shop_photo"
                | "selfie_with_store"
                | "employee_photo_with_owner"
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
            city?: string;
            entryMode?: "lookup" | "manual";
          };
          declarations?: {
            politicallyExposed: boolean;
            selfDeclared: true;
          };
          business?: {
            name: string;
            category: string;
            areaType?: "urban" | "rural";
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
            | "bank_proof"
            | "signed_agreement";
          subtype?: string;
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
            city?: string;
            entryMode?: "lookup" | "manual";
          };
          photoPresent: boolean;
        } | null;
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
                  accountType?: "savings" | "current";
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
                  accountType?: "savings" | "current";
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
                  accountType?: "savings" | "current";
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
                    accountType?: "savings" | "current";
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
        wallet:
          | (
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "pending";
                  failureCode: null | null;
                  identity: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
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
                      city?: string;
                      entryMode?: "lookup" | "manual";
                    };
                    photoPresent: boolean;
                  };
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "failed";
                  failureCode: "WALLET_DECLINED";
                  identity: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "cancelled";
                  failureCode: "CANCELLED";
                  identity: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
            )
          | null;
        esign:
          | (
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "pending";
                  failureCode: null | null;
                  signedDocument: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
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
                    subtype?: string;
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
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "failed";
                  failureCode: "ESIGN_FAILED";
                  signedDocument: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "cancelled";
                  failureCode: "CANCELLED";
                  signedDocument: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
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
          | "aadhaar_photo"
          | "business_proof"
          | "business_goods_photo"
          | "shop_photo"
          | "selfie_with_store"
          | "employee_photo_with_owner"
          | "bank_proof"
        )[];
        requiredDocumentTypes: (
          | "pan_card"
          | "aadhaar_front"
          | "aadhaar_back"
          | "aadhaar_photo"
          | "business_proof"
          | "business_goods_photo"
          | "shop_photo"
          | "selfie_with_store"
          | "employee_photo_with_owner"
          | "bank_proof"
        )[];
        readyToSubmit: boolean;
        support?: {
          phone?: string;
          email?: string;
        };
      };
      policy: {
        blockMockLocation: boolean;
      };
      state: "draft";
    }
  | {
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
                | "aadhaar_photo"
                | "business_proof"
                | "business_goods_photo"
                | "shop_photo"
                | "selfie_with_store"
                | "employee_photo_with_owner"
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
            city?: string;
            entryMode?: "lookup" | "manual";
          };
          declarations?: {
            politicallyExposed: boolean;
            selfDeclared: true;
          };
          business?: {
            name: string;
            category: string;
            areaType?: "urban" | "rural";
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
            | "bank_proof"
            | "signed_agreement";
          subtype?: string;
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
            city?: string;
            entryMode?: "lookup" | "manual";
          };
          photoPresent: boolean;
        } | null;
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
                  accountType?: "savings" | "current";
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
                  accountType?: "savings" | "current";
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
                  accountType?: "savings" | "current";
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
                    accountType?: "savings" | "current";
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
        wallet:
          | (
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "pending";
                  failureCode: null | null;
                  identity: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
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
                      city?: string;
                      entryMode?: "lookup" | "manual";
                    };
                    photoPresent: boolean;
                  };
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "failed";
                  failureCode: "WALLET_DECLINED";
                  identity: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "cancelled";
                  failureCode: "CANCELLED";
                  identity: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
            )
          | null;
        esign:
          | (
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "pending";
                  failureCode: null | null;
                  signedDocument: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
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
                    subtype?: string;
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
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "failed";
                  failureCode: "ESIGN_FAILED";
                  signedDocument: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
                } | null)
              | ({
                  attemptId: string;
                  redirectUrl: string;
                  openInBrowser: boolean;
                  status: "cancelled";
                  failureCode: "CANCELLED";
                  signedDocument: null | null;
                  allowedOrigins: string[];
                  returnUrl: string;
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
          | "aadhaar_photo"
          | "business_proof"
          | "business_goods_photo"
          | "shop_photo"
          | "selfie_with_store"
          | "employee_photo_with_owner"
          | "bank_proof"
        )[];
        requiredDocumentTypes: (
          | "pan_card"
          | "aadhaar_front"
          | "aadhaar_back"
          | "aadhaar_photo"
          | "business_proof"
          | "business_goods_photo"
          | "shop_photo"
          | "selfie_with_store"
          | "employee_photo_with_owner"
          | "bank_proof"
        )[];
        readyToSubmit: boolean;
        support?: {
          phone?: string;
          email?: string;
        };
      };
      policy: {
        blockMockLocation: boolean;
      };
      state: "rejected";
    }
  | {
      accessToken?: string;
      tokenType?: "Bearer";
      expiresIn?: number;
      state: "submitted";
      policy: {
        blockMockLocation: boolean;
      };
      reference: string;
      submittedAt?: string;
    }
  | {
      state: "registered";
      policy: {
        blockMockLocation: boolean;
      };
    };
export type VerifyOnboardingOtpApiArg = {
  id: string;
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    otp: string;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
export type LogoutOnboardingApplicantApiResponse =
  /** status 200 Default Response */ {
    status: "ok";
  };
export type LogoutOnboardingApplicantApiArg = {
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
export type CreateOnboardingApplicationApiResponse =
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
              | "aadhaar_photo"
              | "business_proof"
              | "business_goods_photo"
              | "shop_photo"
              | "selfie_with_store"
              | "employee_photo_with_owner"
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
          city?: string;
          entryMode?: "lookup" | "manual";
        };
        declarations?: {
          politicallyExposed: boolean;
          selfDeclared: true;
        };
        business?: {
          name: string;
          category: string;
          areaType?: "urban" | "rural";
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
          | "aadhaar_photo"
          | "business_proof"
          | "business_goods_photo"
          | "shop_photo"
          | "selfie_with_store"
          | "employee_photo_with_owner"
          | "bank_proof"
          | "signed_agreement";
        subtype?: string;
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
          city?: string;
          entryMode?: "lookup" | "manual";
        };
        photoPresent: boolean;
      } | null;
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
                accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
                  accountType?: "savings" | "current";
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
      wallet:
        | (
            | ({
                attemptId: string;
                redirectUrl: string;
                openInBrowser: boolean;
                status: "pending";
                failureCode: null | null;
                identity: null | null;
                allowedOrigins: string[];
                returnUrl: string;
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                openInBrowser: boolean;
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
                    city?: string;
                    entryMode?: "lookup" | "manual";
                  };
                  photoPresent: boolean;
                };
                allowedOrigins: string[];
                returnUrl: string;
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                openInBrowser: boolean;
                status: "failed";
                failureCode: "WALLET_DECLINED";
                identity: null | null;
                allowedOrigins: string[];
                returnUrl: string;
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                openInBrowser: boolean;
                status: "cancelled";
                failureCode: "CANCELLED";
                identity: null | null;
                allowedOrigins: string[];
                returnUrl: string;
              } | null)
          )
        | null;
      esign:
        | (
            | ({
                attemptId: string;
                redirectUrl: string;
                openInBrowser: boolean;
                status: "pending";
                failureCode: null | null;
                signedDocument: null | null;
                allowedOrigins: string[];
                returnUrl: string;
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                openInBrowser: boolean;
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
                  subtype?: string;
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
                allowedOrigins: string[];
                returnUrl: string;
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                openInBrowser: boolean;
                status: "failed";
                failureCode: "ESIGN_FAILED";
                signedDocument: null | null;
                allowedOrigins: string[];
                returnUrl: string;
              } | null)
            | ({
                attemptId: string;
                redirectUrl: string;
                openInBrowser: boolean;
                status: "cancelled";
                failureCode: "CANCELLED";
                signedDocument: null | null;
                allowedOrigins: string[];
                returnUrl: string;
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
      )[];
      requiredDocumentTypes: (
        | "pan_card"
        | "aadhaar_front"
        | "aadhaar_back"
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
      )[];
      readyToSubmit: boolean;
      support?: {
        phone?: string;
        email?: string;
      };
    };
    policy: {
      blockMockLocation: boolean;
    };
  };
export type CreateOnboardingApplicationApiArg = {
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    agentType: "agent" | "distributor";
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type GetOnboardingApplicationApiArg = {
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
};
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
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
export type GetOnboardingStatusApiArg = {
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
};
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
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
        context?: {
          device?: {
            androidId: string;
            installId: string;
            manufacturer: string;
            model: string;
          };
          app?: {
            package: string;
            version: string;
            sdkVersion: string;
          };
          os?: {
            name: "android";
            release: string;
            apiLevel: number;
          };
          network?: {
            type: "wifi" | "cellular" | "none" | "other";
            carrier: string | null;
          };
          geo?: {
            latitude: number;
            longitude: number;
            accuracyM: number;
            fixAt: string;
            mock: boolean;
            precision: "precise" | "approximate";
          } | null;
          geocode?: {
            line: string | null;
            subLocality: string | null;
            locality: string | null;
            district: string | null;
            state: string | null;
            pincode: string | null;
            country: string | null;
          } | null;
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
          city?: string;
          entryMode?: "lookup" | "manual";
        };
        context?: {
          device?: {
            androidId: string;
            installId: string;
            manufacturer: string;
            model: string;
          };
          app?: {
            package: string;
            version: string;
            sdkVersion: string;
          };
          os?: {
            name: "android";
            release: string;
            apiLevel: number;
          };
          network?: {
            type: "wifi" | "cellular" | "none" | "other";
            carrier: string | null;
          };
          geo?: {
            latitude: number;
            longitude: number;
            accuracyM: number;
            fixAt: string;
            mock: boolean;
            precision: "precise" | "approximate";
          } | null;
          geocode?: {
            line: string | null;
            subLocality: string | null;
            locality: string | null;
            district: string | null;
            state: string | null;
            pincode: string | null;
            country: string | null;
          } | null;
        };
      }
    | {
        expectedVersion: number;
        data: {
          politicallyExposed: boolean;
          selfDeclared: true;
        };
        context?: {
          device?: {
            androidId: string;
            installId: string;
            manufacturer: string;
            model: string;
          };
          app?: {
            package: string;
            version: string;
            sdkVersion: string;
          };
          os?: {
            name: "android";
            release: string;
            apiLevel: number;
          };
          network?: {
            type: "wifi" | "cellular" | "none" | "other";
            carrier: string | null;
          };
          geo?: {
            latitude: number;
            longitude: number;
            accuracyM: number;
            fixAt: string;
            mock: boolean;
            precision: "precise" | "approximate";
          } | null;
          geocode?: {
            line: string | null;
            subLocality: string | null;
            locality: string | null;
            district: string | null;
            state: string | null;
            pincode: string | null;
            country: string | null;
          } | null;
        };
      }
    | {
        expectedVersion: number;
        data: {
          name: string;
          category: string;
          areaType?: "urban" | "rural";
          gstin?: string;
        };
        context?: {
          device?: {
            androidId: string;
            installId: string;
            manufacturer: string;
            model: string;
          };
          app?: {
            package: string;
            version: string;
            sdkVersion: string;
          };
          os?: {
            name: "android";
            release: string;
            apiLevel: number;
          };
          network?: {
            type: "wifi" | "cellular" | "none" | "other";
            carrier: string | null;
          };
          geo?: {
            latitude: number;
            longitude: number;
            accuracyM: number;
            fixAt: string;
            mock: boolean;
            precision: "precise" | "approximate";
          } | null;
          geocode?: {
            line: string | null;
            subLocality: string | null;
            locality: string | null;
            district: string | null;
            state: string | null;
            pincode: string | null;
            country: string | null;
          } | null;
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    email: string;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    readyToSubmit: boolean;
    support?: {
      phone?: string;
      email?: string;
    };
  };
export type VerifyOnboardingEmailOtpApiArg = {
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    otp: string;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
};
export type LookupOnboardingIfscApiResponse =
  /** status 200 Default Response */ {
    ifsc: string;
    bank: string;
    branch: string;
  };
export type LookupOnboardingIfscApiArg = {
  ifsc: string;
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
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
          | "aadhaar_photo"
          | "business_proof"
          | "business_goods_photo"
          | "shop_photo"
          | "selfie_with_store"
          | "employee_photo_with_owner"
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
      city?: string;
      entryMode?: "lookup" | "manual";
    };
    declarations?: {
      politicallyExposed: boolean;
      selfDeclared: true;
    };
    business?: {
      name: string;
      category: string;
      areaType?: "urban" | "rural";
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
      | "signed_agreement";
    subtype?: string;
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
      city?: string;
      entryMode?: "lookup" | "manual";
    };
    photoPresent: boolean;
  } | null;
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
            accountType?: "savings" | "current";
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
            accountType?: "savings" | "current";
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
            accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
  wallet:
    | (
        | ({
            attemptId: string;
            redirectUrl: string;
            openInBrowser: boolean;
            status: "pending";
            failureCode: null | null;
            identity: null | null;
            allowedOrigins: string[];
            returnUrl: string;
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            openInBrowser: boolean;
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
                city?: string;
                entryMode?: "lookup" | "manual";
              };
              photoPresent: boolean;
            };
            allowedOrigins: string[];
            returnUrl: string;
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            openInBrowser: boolean;
            status: "failed";
            failureCode: "WALLET_DECLINED";
            identity: null | null;
            allowedOrigins: string[];
            returnUrl: string;
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            openInBrowser: boolean;
            status: "cancelled";
            failureCode: "CANCELLED";
            identity: null | null;
            allowedOrigins: string[];
            returnUrl: string;
          } | null)
      )
    | null;
  esign:
    | (
        | ({
            attemptId: string;
            redirectUrl: string;
            openInBrowser: boolean;
            status: "pending";
            failureCode: null | null;
            signedDocument: null | null;
            allowedOrigins: string[];
            returnUrl: string;
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            openInBrowser: boolean;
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
              subtype?: string;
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
            allowedOrigins: string[];
            returnUrl: string;
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            openInBrowser: boolean;
            status: "failed";
            failureCode: "ESIGN_FAILED";
            signedDocument: null | null;
            allowedOrigins: string[];
            returnUrl: string;
          } | null)
        | ({
            attemptId: string;
            redirectUrl: string;
            openInBrowser: boolean;
            status: "cancelled";
            failureCode: "CANCELLED";
            signedDocument: null | null;
            allowedOrigins: string[];
            returnUrl: string;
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
    | "aadhaar_photo"
    | "business_proof"
    | "business_goods_photo"
    | "shop_photo"
    | "selfie_with_store"
    | "employee_photo_with_owner"
    | "bank_proof"
  )[];
  requiredDocumentTypes: (
    | "pan_card"
    | "aadhaar_front"
    | "aadhaar_back"
    | "aadhaar_photo"
    | "business_proof"
    | "business_goods_photo"
    | "shop_photo"
    | "selfie_with_store"
    | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    name: string;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    name: string;
    consent: true;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    aadhaar: string;
    consent: true;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    sessionRef: string;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    sessionRef: string;
    otp: string;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    consent: true;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
export type GetOnboardingWalletApiResponse =
  | /** status 200 Default Response */ {
      attemptId: string;
      redirectUrl: string;
      openInBrowser: boolean;
      status: "pending";
      failureCode: null | null;
      identity: null | null;
      allowedOrigins: string[];
      returnUrl: string;
    }
  | {
      attemptId: string;
      redirectUrl: string;
      openInBrowser: boolean;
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
          city?: string;
          entryMode?: "lookup" | "manual";
        };
        photoPresent: boolean;
      };
      allowedOrigins: string[];
      returnUrl: string;
    }
  | {
      attemptId: string;
      redirectUrl: string;
      openInBrowser: boolean;
      status: "failed";
      failureCode: "WALLET_DECLINED";
      identity: null | null;
      allowedOrigins: string[];
      returnUrl: string;
    }
  | {
      attemptId: string;
      redirectUrl: string;
      openInBrowser: boolean;
      status: "cancelled";
      failureCode: "CANCELLED";
      identity: null | null;
      allowedOrigins: string[];
      returnUrl: string;
    };
export type GetOnboardingWalletApiArg = {
  attemptId: string;
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    accountType?: "savings" | "current";
    accountNumber: string;
    ifsc: string;
    holderName: string;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
export type GetOnboardingBankCheckApiResponse =
  | /** status 200 Default Response */ {
      attemptId: string;
      accountType?: "savings" | "current";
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
      accountType?: "savings" | "current";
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
      accountType?: "savings" | "current";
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    attemptId: string;
    consent: true;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    documentId: string;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    termsVersion: string;
    consent: true;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
export type DownloadOnboardingAgreementApiResponse =
  /** status 200 The file with its own content type */ Blob;
export type DownloadOnboardingAgreementApiArg = {
  documentId: string;
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
  };
};
export type GetOnboardingEsignApiResponse =
  | /** status 200 Default Response */ {
      attemptId: string;
      redirectUrl: string;
      openInBrowser: boolean;
      status: "pending";
      failureCode: null | null;
      signedDocument: null | null;
      allowedOrigins: string[];
      returnUrl: string;
    }
  | {
      attemptId: string;
      redirectUrl: string;
      openInBrowser: boolean;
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
        subtype?: string;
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
      allowedOrigins: string[];
      returnUrl: string;
    }
  | {
      attemptId: string;
      redirectUrl: string;
      openInBrowser: boolean;
      status: "failed";
      failureCode: "ESIGN_FAILED";
      signedDocument: null | null;
      allowedOrigins: string[];
      returnUrl: string;
    }
  | {
      attemptId: string;
      redirectUrl: string;
      openInBrowser: boolean;
      status: "cancelled";
      failureCode: "CANCELLED";
      signedDocument: null | null;
      allowedOrigins: string[];
      returnUrl: string;
    };
export type GetOnboardingEsignApiArg = {
  attemptId: string;
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
    | "aadhaar_photo"
    | "business_proof"
    | "business_goods_photo"
    | "shop_photo"
    | "selfie_with_store"
    | "employee_photo_with_owner"
    | "bank_proof";
  expectedVersion: number;
  subtype?: string;
  "idempotency-key": string;
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: Blob;
};
export type DownloadOnboardingDocumentApiResponse =
  /** status 200 The file with its own content type */ Blob;
export type DownloadOnboardingDocumentApiArg = {
  documentId: string;
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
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
            | "aadhaar_photo"
            | "business_proof"
            | "business_goods_photo"
            | "shop_photo"
            | "selfie_with_store"
            | "employee_photo_with_owner"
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      declarations?: {
        politicallyExposed: boolean;
        selfDeclared: true;
      };
      business?: {
        name: string;
        category: string;
        areaType?: "urban" | "rural";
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
        | "aadhaar_photo"
        | "business_proof"
        | "business_goods_photo"
        | "shop_photo"
        | "selfie_with_store"
        | "employee_photo_with_owner"
        | "bank_proof"
        | "signed_agreement";
      subtype?: string;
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
        city?: string;
        entryMode?: "lookup" | "manual";
      };
      photoPresent: boolean;
    } | null;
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
              accountType?: "savings" | "current";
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
                accountType?: "savings" | "current";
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
    wallet:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                  city?: string;
                  entryMode?: "lookup" | "manual";
                };
                photoPresent: boolean;
              };
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "WALLET_DECLINED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              identity: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
        )
      | null;
    esign:
      | (
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "pending";
              failureCode: null | null;
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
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
                subtype?: string;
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
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "failed";
              failureCode: "ESIGN_FAILED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
            } | null)
          | ({
              attemptId: string;
              redirectUrl: string;
              openInBrowser: boolean;
              status: "cancelled";
              failureCode: "CANCELLED";
              signedDocument: null | null;
              allowedOrigins: string[];
              returnUrl: string;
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
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
      | "bank_proof"
    )[];
    requiredDocumentTypes: (
      | "pan_card"
      | "aadhaar_front"
      | "aadhaar_back"
      | "aadhaar_photo"
      | "business_proof"
      | "business_goods_photo"
      | "shop_photo"
      | "selfie_with_store"
      | "employee_photo_with_owner"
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
  /** Android ID using ASCII letters, digits, underscores and hyphens */
  "x-device-id"?: string;
  /** Installation UUID */
  "x-install-id"?: string;
  /** <package>@<versionName>+<versionCode>;sdk=<sdkVersion> */
  "x-app"?: string;
  /** <manufacturer>;<model>, with each part percent-encoded */
  "x-device"?: string;
  /** android;<release>;<apiLevel> */
  "x-os"?: string;
  /** <wifi|cellular|none|other>;<percent-encoded carrier or empty> */
  "x-network"?: string;
  /** <lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate> */
  "x-geo"?: string;
  /** Percent-encoded formatted address, up to 500 characters after decoding */
  "x-geo-address"?: string;
  body: {
    expectedVersion: number;
    context?: {
      device?: {
        androidId: string;
        installId: string;
        manufacturer: string;
        model: string;
      };
      app?: {
        package: string;
        version: string;
        sdkVersion: string;
      };
      os?: {
        name: "android";
        release: string;
        apiLevel: number;
      };
      network?: {
        type: "wifi" | "cellular" | "none" | "other";
        carrier: string | null;
      };
      geo?: {
        latitude: number;
        longitude: number;
        accuracyM: number;
        fixAt: string;
        mock: boolean;
        precision: "precise" | "approximate";
      } | null;
      geocode?: {
        line: string | null;
        subLocality: string | null;
        locality: string | null;
        district: string | null;
        state: string | null;
        pincode: string | null;
        country: string | null;
      } | null;
    };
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
    depositDateWindowDays: number;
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
      utr: string | null;
      depositDate: string;
      branch: string | null;
      branchName: string | null;
      branchCode: string | null;
      remarks: string | null;
      hasSlip: boolean;
      slipId: string | null;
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
      message?: string;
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
      utr: string | null;
      depositDate: string;
      branch: string | null;
      branchName: string | null;
      branchCode: string | null;
      remarks: string | null;
      hasSlip: boolean;
      slipId: string | null;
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
      message?: string;
    };
export type CreateCreditRequestApiArg = {
  "idempotency-key": string;
  traceparent?: string;
  body:
    | {
        depositDate: string;
        branchName: string;
        branchCode: string;
        remarks: string;
        slipId: string;
        accountId: string;
        amount: number;
        mode: "neft" | "rtgs" | "imps";
        utr: string;
        tpin: string;
      }
    | {
        depositDate: string;
        branchName: string;
        branchCode: string;
        remarks: string;
        slipId: string;
        accountId: string;
        amount: number;
        mode: "cash";
        utr?: string;
        tpin: string;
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
    utr: string | null;
    depositDate: string;
    branch: string | null;
    branchName: string | null;
    branchCode: string | null;
    remarks: string | null;
    hasSlip: boolean;
    slipId: string | null;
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
    message?: string;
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
  utr: string | null;
  depositDate: string;
  branch: string | null;
  branchName: string | null;
  branchCode: string | null;
  remarks: string | null;
  hasSlip: boolean;
  slipId: string | null;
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
  message?: string;
};
export type GetCreditRequestApiArg = {
  id: string;
};
export type EditCreditRequestApiResponse = /** status 200 Default Response */ {
  id: string;
  account: {
    bankName: string;
    accountLast4: string;
  };
  mode: "neft" | "rtgs" | "imps" | "cash";
  amount: number;
  utrLast4: string | null;
  utr: string | null;
  depositDate: string;
  branch: string | null;
  branchName: string | null;
  branchCode: string | null;
  remarks: string | null;
  hasSlip: boolean;
  slipId: string | null;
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
  message?: string;
};
export type EditCreditRequestApiArg = {
  id: string;
  "idempotency-key": string;
  traceparent?: string;
  body: {
    depositDate?: string;
    branchName?: string;
    branchCode?: string;
    remarks?: string;
    slipId?: string;
    utr?: string | null;
    tpin: string;
  };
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
    utr: string | null;
    depositDate: string;
    branch: string | null;
    branchName: string | null;
    branchCode: string | null;
    remarks: string | null;
    hasSlip: boolean;
    slipId: string | null;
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
    message?: string;
  };
export type CancelCreditRequestApiArg = {
  id: string;
  body: {
    remarks: string;
  };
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
    };
    yesterday: {
      volume: number;
      count: number;
    };
    last7Days: {
      volume: number;
      count: number;
      date: string;
    }[];
    serviceMix: {
      volume: number;
      count: number;
      service: "recharge" | "bbps" | "bc" | "settlement" | "aeps";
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
export type GetPortalBrandConfigApiResponse =
  /** status 200 Default Response */ {
    palette: string;
    overrides?: {
      light?: {
        [key: string]: string;
      };
      dark?: {
        [key: string]: string;
      };
    };
    colors?: {
      light: {
        [key: string]: string;
      };
      dark: {
        [key: string]: string;
      };
    };
    chrome: {
      surfaces: "neutral" | "tinted";
      navigation: "neutral" | "brand";
    };
    typography: {
      font: any;
    };
    app: {
      name: string;
      appName: {
        en: string;
        hi: string;
      };
      legalName: string;
      address: {
        en: string;
        hi: string;
      };
      support: {
        phone: string;
        email: string;
        hours: {
          en: string;
          hi: string;
        };
        paymentsEmail: string;
        paymentsEscalationEmail: string;
        walletEmail: string;
        grievanceEmail: string;
      };
      urls: {
        portalOrigin: string;
        website: string;
        faqUrl: string;
        agentAppUrl: string;
        privacyPolicyUrl: string;
        cancellationRefundPolicyUrl: string;
        aboutUsUrl: string;
        contactUsUrl: string;
      };
    };
  };
export type GetPortalBrandConfigApiArg = void;
export type ListPortalI18NLocalesApiResponse =
  /** status 200 Default Response */ {
    tag: string;
    englishName: string;
    nativeName: string;
    script: string;
    direction: "ltr" | "rtl";
    fallbackChain: string[];
    status: "enabled";
  }[];
export type ListPortalI18NLocalesApiArg = void;
export type GetPortalI18NPackApiResponse = /** status 200 Default Response */ {
  namespace: string;
  locale: string;
  version: number;
  messages: {
    [key: string]: string;
  };
};
export type GetPortalI18NPackApiArg = {
  ns?: string;
  locale: string;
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
  useLookupSupportTransactionQuery,
  useListSupportTicketsQuery,
  useCreateSupportTicketMutation,
  useGetSupportTicketQuery,
  useAddSupportRemarkMutation,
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
  useGetRechargeSuggestionsQuery,
  useListRechargePlansQuery,
  useListOttPlansQuery,
  useGetDthCustomerInfoMutation,
  useListBbpsCategoriesQuery,
  useListBbpsBillersQuery,
  useQuoteBbpsPaymentMutation,
  useFetchBbpsBillMutation,
  useGetBbpsConsentQuery,
  useSubmitBbpsConsentMutation,
  useListBbpsComplaintReasonsQuery,
  useRaiseBbpsComplaintMutation,
  useListBbpsComplaintsQuery,
  useGetDmtSenderQuery,
  useGetDmtConfigQuery,
  useListDmtBanksQuery,
  useGetDmtChunkQuery,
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
  useUploadSettlementSlipMutation,
  useAddManualSettlementAccountMutation,
  useListSettlementBanksQuery,
  useListSettlementBankStatesQuery,
  useListSettlementBankDistrictsQuery,
  useListSettlementBankBranchesQuery,
  useDeleteSettlementAccountMutation,
  useQuoteSettlementMutation,
  useLookupSettlementIfscQuery,
  useGetAepsLimitsQuery,
  useStartAepsIntentMutation,
  useProveAepsIntentMutation,
  useListAepsBanksQuery,
  useGetAepsAuthenticationQuery,
  useAuthenticateAepsAgentMutation,
  useListRegistrationsQuery,
  useGetRegistrationStepQuery,
  useSubmitRegistrationStepMutation,
  useListDeviceCatalogueQuery,
  useListDeviceBookingsQuery,
  useCreateDeviceBookingMutation,
  useGetDeviceBookingQuery,
  useListDeviceSubscriptionsQuery,
  useLookupDispatchRecipientMutation,
  useListDeviceDispatchesQuery,
  useDispatchDevicesMutation,
  useGetDeviceDispatchQuery,
  useFindDeviceDispatchQuery,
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
  useGetDynamicQrLimitsQuery,
  useListDynamicQrQuery,
  useCreateDynamicQrMutation,
  useGetDynamicQrQuery,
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
  useLookupPgIfscMutation,
  useVerifyPgBankAccountMutation,
  useLookupPgCustomerMutation,
  useSendPgCustomerOtpMutation,
  useVerifyPgCustomerOtpMutation,
  useStartPgCustomerKycMutation,
  useGetPgCustomerKycQuery,
  useUpdatePgCustomerProfileMutation,
  useListPgCustomerAccountsQuery,
  useAddPgCustomerAccountMutation,
  useVerifyPgCustomerBankAccountMutation,
  useGetPgWalletQuery,
  useQuotePgSettlementMutation,
  useGetPgStatsQuery,
  useListPgReportsQuery,
  useGetPgReportQuery,
  useExportPgReportQuery,
  useCreatePgSettlementMutation,
  useGetPgTransferConfigQuery,
  useLookupPgImpsSenderMutation,
  useLookupPgImpsPincodeMutation,
  useRegisterPgImpsSenderMutation,
  useSendPgImpsOtpMutation,
  useVerifyPgImpsOtpMutation,
  useListPgImpsBanksQuery,
  useQuotePgImpsPennyDropMutation,
  useVerifyPgImpsBeneficiaryMutation,
  useConfirmPgImpsBeneficiaryMutation,
  useDeactivatePgImpsBeneficiaryMutation,
  useQuotePgImpsTransferMutation,
  useCreatePgImpsTransferMutation,
  useListPgImpsTransfersQuery,
  useGetPgImpsTransferQuery,
  useLookupPgIntraRecipientMutation,
  useQuotePgIntraTransferMutation,
  useCreatePgIntraTransferMutation,
  useListPgInterAgentsQuery,
  useSearchPgInterAgentMutation,
  useCreatePgInterTransferMutation,
  useCreatePgTopUpMutation,
  useGetPgTopUpQuery,
  useListPgCreditAccountsQuery,
  useUploadPgCreditSlipMutation,
  useCreatePgCreditRequestMutation,
  useGetPgCreditRequestQuery,
  useLookupCmsEmployeeQuery,
  useQuoteCmsDepositionMutation,
  useInitiateCmsDepositionMutation,
  useFindCmsDepositionQuery,
  useGetCmsDepositionQuery,
  useVerifyCmsDepositionMutation,
  useResendCmsDepositionOtpMutation,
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
  useGetNetworkReversalQuery,
  useFindNetworkReversalQuery,
  useGetNetworkConsentQuery,
  useSetNetworkConsentMutation,
  useSetNetworkReversalConsentMutation,
  useIssueNetworkConsentOtpMutation,
  useGetNetworkConsentOtpDeliveryQuery,
  useCreateNetworkReversalMutation,
  useListInsuranceRenewalsQuery,
  useListInsurancePartnersQuery,
  useGetInsuranceRenewalRedirectMutation,
  useFetchLicPolicyMutation,
  useQuoteLicPremiumMutation,
  useListLicPaymentsQuery,
  usePayLicPremiumMutation,
  useGetLicPaymentQuery,
  useGetOnboardingConfigQuery,
  useStartOnboardingSessionMutation,
  useStartRekycSessionMutation,
  useStartResumeSessionMutation,
  useResendOnboardingOtpMutation,
  useGetOnboardingOtpDeliveryQuery,
  useVerifyOnboardingOtpMutation,
  useLogoutOnboardingApplicantMutation,
  useCreateOnboardingApplicationMutation,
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
  useEditCreditRequestMutation,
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
  useGetPortalBrandConfigQuery,
  useListPortalI18NLocalesQuery,
  useGetPortalI18NPackQuery,
} = injectedRtkApi;
