import type { moneyParityOperations } from "./money-parity-operations.js";
import type { PgTransferOperation, PgTransferResponse } from "./pg-transfers.js";
import type * as onboarding from "./onboarding.js";
import type { OnboardingApplication } from "./onboarding.js";
import type {
  networkMembersQuerySchema,
  networkMembersSchema,
  networkLookupSchema,
  networkRecipientSchema,
  networkQuoteRequestSchema,
  networkQuoteSchema,
  coreNetworkTransferSchema,
  networkTransferSchema,
  networkHistoryQuerySchema,
  networkHistorySchema,
  networkConsentInputSchema,
  networkConsentSchema,
} from "./network.js";
import type {
  cmsEmployeeSchema,
  cmsDepositionQuoteRequestSchema,
  cmsDepositionQuoteSchema,
  coreCmsDepositionRequestSchema,
  cmsDepositionVerifySchema,
  cmsDepositionResendSchema,
  cmsDepositionSchema,
  cmsBillersSchema,
  cmsFetchRequestSchema,
  cmsReferenceSchema,
  cmsQuoteRequestSchema,
  cmsQuoteSchema,
  coreCmsPaySchema,
  cmsPaymentSchema,
  cmsHistoryQuerySchema,
  cmsHistorySchema,
} from "./cms.js";
import type {
  insurancePartnersSchema,
  insuranceRenewalQuerySchema,
  insuranceRenewalRedirectSchema,
  insuranceRenewalsSchema,
  licFetchRequestSchema,
  licPolicySchema,
  licQuoteRequestSchema,
  licQuoteSchema,
  coreLicPaySchema,
  licPaymentSchema,
  licHistoryQuerySchema,
  licHistorySchema,
} from "./insurance.js";
import type {
  pgConfigSchema,
  pgBillersSchema,
  pgBillFetchRequestSchema,
  pgBillFetchSchema,
  pgBinRequestSchema,
  pgCardSchema,
  pgQuoteRequestSchema,
  pgQuoteSchema,
  createPgSessionSchema,
  pgSessionSchema,
  pgHistoryQuerySchema,
  pgHistorySchema,
  pgPaymentSchema,
  pgAccountsSchema,
  pgAddAccountSchema,
  pgAccountSchema,
  pgBankVerificationSchema,
  pgCreateSettlementSchema,
  pgCustomerLookupSchema,
  pgCustomerSchema,
  pgIfscRequestSchema,
  pgIfscSchemaResponse,
  pgKycSessionSchema,
  pgKycStartSchema,
  pgOtpChallengeSchema,
  pgOtpResultSchema,
  pgOtpSendSchema,
  pgOtpVerifySchema,
  pgPennyDropSchema,
  pgProfileSchema,
  pgReportCatalogueSchema,
  pgReportDataSchema,
  pgReportExportQuerySchema,
  pgReportExportSchema,
  pgReportQuerySchema,
  pgSettlementQuoteSchema,
  pgSettlementRequestSchema,
  pgSettlementSchema,
  pgStatsQuerySchema,
  pgStatsSchema,
  pgWalletSchema,
  pgVerifyAccountSchema,
  pgAccountStatusSchema,
} from "./pg.js";
import type {
  CreateDeviceBooking,
  DeviceBookingDetail,
  DeviceBookingQuery,
  deviceBookingPageSchema,
  deviceCatalogueSchema,
} from "./devices.js";
import type {
  CreateDeviceDispatch,
  deviceDispatchMobileSchema,
  deviceDispatchRecipientSchema,
  deviceDispatchSchema,
  deviceDispatchPageSchema,
  deviceSubscriptionPageSchema,
} from "./device-dispatch.js";
import type {
  AgentKyc,
  AgentKycRecord,
  AgentLookup,
  AgentLookupRequest,
  KycBiometric,
  KycDocumentFile,
  ClassifyKycReviewDocument,
  DecideKycReview,
  CorrectKycProfile,
  kycCorrectionResultSchema,
  KycReviewClassification,
  KycReviewDetail,
  KycReviewSummary,
  KycReviewsQuery,
  kycReviewReasonsSchema,
  kycReviewReasonItemSchema,
  KycReviewReasonsQuery,
  CreateKycReviewReason,
  UpdateKycReviewReason,
  KycReviewReasonStateWrite,
  kycReviewsPageSchema,
  kycReviewChangesPageSchema,
  KycSession,
  PartnerKycPage,
  PartnerKycQuery,
} from "./kyc.js";
import type {
  CreateSubAgent,
  SubAgentDetail,
  SubAgentPage,
  SubAgentQuery,
  SubAgentServicesInput,
  SubAgentStates,
  SubAgentStatusInput,
} from "./subagents.js";
import type {
  CreateUpiCollection,
  UpiCollection,
  UpiCollectionPage,
  UpiCollectionQuery,
  UpiLimits,
  UpiQuote,
  UpiQuoteRequest,
} from "./upi.js";
// The BFF depends only on this interface. `createHttpCoreClient` (bff/src/core/http-client.ts)
// implements it for both the simulator process and the Java service.
import type { z } from "zod";
import type {
  aepsAuthenticateSchema,
  aepsAuthenticatedSchema,
  aepsAuthenticationSchema,
  aepsBanksSchema,
  BbpsBillersQuery,
  BbpsFetch,
  BbpsFetchRequest,
  bbpsBillersSchema,
  BbpsCoreQuoteRequest,
  BbpsQuote,
  bbpsCategoriesSchema,
  bbpsComplaintReasonsSchema,
  bbpsComplaintsQuerySchema,
  bbpsComplaintsSchema,
  bbpsComplaintSchema,
  bbpsConsentStatusSchema,
  bbpsConsentSubmitSchema,
  bbpsRaiseComplaintRequestSchema,
  ChangesPage,
  ChangesQuery,
  CommissionEarnings,
  CommissionEarningsQuery,
  CommissionPlan,
  CoreErrorCode,
  CreateTransaction,
  DecideTransaction,
  DmtBeneficiary,
  DmtIfscInfo,
  DmtQuote,
  DmtSender,
  dmtAddBeneficiarySchema,
  dmtBeneficiariesSchema,
  dmtKycBiometricSchema,
  dmtKycOtpRequestSchema,
  dmtKycOtpVerifySchema,
  dmtKycRefSchema,
  dmtOtpRefSchema,
  dmtQuoteRequestSchema,
  dmtRegisterSenderSchema,
  dmtVerifySenderSchema,
  paymentServiceCodeSchema,
  ListTransactionsQuery,
  RefundDetail,
  RefundPage,
  RefundsQuery,
  StatementPage,
  SettlementAccount,
  SettlementAddAccount,
  SettlementQuote,
  SettlementQuoteRequest,
  settlementAccountsSchema,
  settlementAccountCheckSchema,
  settlementBranchesSchema,
  settlementCheckAccountSchema,
  settlementDirectorySchema,
  settlementManualAccountSchema,
  updateCreditRequestSchema,
  StatementQuery,
  Transaction,
  TransactionListPage,
  dthCustomerInfoRequestSchema,
  dthCustomerInfoSchema,
  ottPlansQuerySchema,
  rechargeOperatorsQuerySchema,
  rechargeOperatorsSchema,
  rechargeCirclesSchema,
  rechargeLookupQuerySchema,
  rechargeLookupSchema,
  rechargePlansQuerySchema,
  rechargePlansSchema,
  Wallet,
} from "./schemas.js";

export interface CoreCallContext {
  geo?: NonNullable<import("./capture-context.js").CaptureContext["geo"]>;
  requestId: string;
  traceparent?: string;
  signal?: AbortSignal;
}

// The BFF payment service passes the route-validated details as a generic record.
type CreateCoreInput =
  | CreateTransaction
  | (Omit<CreateTransaction, "service" | "details"> & {
      service: z.infer<typeof paymentServiceCodeSchema>;
      details: Record<string, unknown>;
    });

type MoneyResponse<K extends keyof typeof moneyParityOperations> = z.infer<
  (typeof moneyParityOperations)[K]["responses"][200]
>;
type MoneyBody<K extends "startAepsIntent" | "proveAepsIntent" | "createDynamicQr"> = z.infer<
  (typeof moneyParityOperations)[K]["body"]
>;

import type { RegistrationInput, RegistrationList, RegistrationStep } from "./registration.js";

export interface CoreClient {
  listRegistrations(agentId: string, context: CoreCallContext): Promise<RegistrationList>;
  getRegistrationStep(
    agentId: string,
    option: string,
    context: CoreCallContext,
  ): Promise<RegistrationStep>;
  submitRegistrationStep(
    agentId: string,
    option: string,
    input: RegistrationInput,
    key: string,
    context: CoreCallContext,
  ): Promise<RegistrationStep>;
  getDmtConfig(context: CoreCallContext): Promise<MoneyResponse<"getDmtConfig">>;
  listDmtBanks(context: CoreCallContext): Promise<MoneyResponse<"listDmtBanks">>;
  getDmtChunk(
    agentId: string,
    clientRef: string,
    chunkId: string,
    context: CoreCallContext,
  ): Promise<MoneyResponse<"getDmtChunk">>;
  getAepsLimits(context: CoreCallContext): Promise<MoneyResponse<"getAepsLimits">>;
  startAepsIntent(
    agentId: string,
    body: MoneyBody<"startAepsIntent">,
    context: CoreCallContext,
  ): Promise<MoneyResponse<"startAepsIntent">>;
  proveAepsIntent(
    agentId: string,
    intentId: string,
    body: MoneyBody<"proveAepsIntent">,
    context: CoreCallContext,
  ): Promise<MoneyResponse<"proveAepsIntent">>;
  getDynamicQrLimits(
    agentId: string,
    context: CoreCallContext,
  ): Promise<MoneyResponse<"getDynamicQrLimits">>;
  createDynamicQr(
    agentId: string,
    body: MoneyBody<"createDynamicQr">,
    context: CoreCallContext,
  ): Promise<{ collection: MoneyResponse<"createDynamicQr">; replayed: boolean }>;
  getDynamicQr(
    agentId: string,
    id: string,
    context: CoreCallContext,
  ): Promise<MoneyResponse<"getDynamicQr">>;
  listDynamicQr(
    agentId: string,
    query: UpiCollectionQuery,
    context: CoreCallContext,
  ): Promise<MoneyResponse<"listDynamicQr">>;

  pgTransfer<K extends PgTransferOperation>(
    operation: K,
    context: CoreCallContext,
    params: Record<string, string>,
    query?: object,
    body?: object,
  ): Promise<{ value: PgTransferResponse<K>; replayed: boolean }>;

  createOnboardingApplication(
    body: z.infer<typeof onboarding.onboardingCreateSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  createRekycApplication(
    body: z.infer<typeof onboarding.onboardingCreateRekycSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  getOnboardingApplication(
    applicationId: string,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  updateOnboardingSection(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingUpdateSectionSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  registerOnboardingDocument(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingRegisterDocumentSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  checkOnboardingPan(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingPanCheckSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  declareOnboardingPanName(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingPanDeclarationSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  startOnboardingAadhaarOtp(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingAadhaarOtpStartSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  resendOnboardingAadhaarOtp(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingAadhaarOtpResendSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  verifyOnboardingAadhaarOtp(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingAadhaarOtpVerifySchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  startOnboardingWallet(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingWalletStartSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  getOnboardingWallet(
    applicationId: string,
    attemptId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof onboarding.onboardingWalletSchema>>;
  checkOnboardingGstin(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingWriteSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  lookupOnboardingPincode(
    pincode: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof onboarding.onboardingPincodeSchema>>;
  lookupOnboardingIfsc(ifsc: string, context: CoreCallContext): Promise<DmtIfscInfo>;
  startOnboardingBankCheck(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingBankStartSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  getOnboardingBankCheck(
    applicationId: string,
    attemptId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof onboarding.onboardingBankSchema>>;
  acceptOnboardingBankMismatch(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingBankConsentSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  runOnboardingBankOcr(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingOcrSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  consentOnboardingAgreement(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingAgreementConsentSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  generateOnboardingAgreement(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingWriteSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  getOnboardingAgreement(
    applicationId: string,
    documentId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof onboarding.onboardingAgreementFileSchema>>;
  startOnboardingEsign(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingEsignStartSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  getOnboardingEsign(
    applicationId: string,
    attemptId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof onboarding.onboardingEsignSchema>>;
  submitOnboardingApplication(
    applicationId: string,
    body: z.infer<typeof onboarding.onboardingSubmitSchema>,
    context: CoreCallContext,
  ): Promise<OnboardingApplication>;
  listKycReviewChanges(
    query: ChangesQuery,
    context: CoreCallContext,
  ): Promise<z.infer<typeof kycReviewChangesPageSchema>>;
  listKycReviews(
    query: Partial<KycReviewsQuery>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof kycReviewsPageSchema>>;
  getKycReview(reviewId: string, context: CoreCallContext): Promise<KycReviewDetail>;
  getKycReviewDocument(
    reviewId: string,
    documentId: string,
    context: CoreCallContext,
  ): Promise<KycDocumentFile>;
  classifyKycReviewDocument(
    reviewId: string,
    documentId: string,
    body: ClassifyKycReviewDocument,
    context: CoreCallContext,
  ): Promise<KycReviewClassification>;
  decideKycReview(
    reviewId: string,
    body: DecideKycReview,
    context: CoreCallContext,
  ): Promise<KycReviewSummary>;
  correctKycProfile(
    reviewId: string,
    body: CorrectKycProfile,
    context: CoreCallContext,
  ): Promise<z.infer<typeof kycCorrectionResultSchema>>;
  listKycReviewReasons(
    context: CoreCallContext,
    query?: KycReviewReasonsQuery,
  ): Promise<z.infer<typeof kycReviewReasonsSchema>>;
  createKycReviewReason(
    body: CreateKycReviewReason,
    context: CoreCallContext,
  ): Promise<z.infer<typeof kycReviewReasonItemSchema>>;
  updateKycReviewReason(
    code: string,
    body: UpdateKycReviewReason,
    context: CoreCallContext,
  ): Promise<z.infer<typeof kycReviewReasonItemSchema>>;
  retireKycReviewReason(
    code: string,
    body: KycReviewReasonStateWrite,
    context: CoreCallContext,
  ): Promise<z.infer<typeof kycReviewReasonItemSchema>>;
  restoreKycReviewReason(
    code: string,
    body: KycReviewReasonStateWrite,
    context: CoreCallContext,
  ): Promise<z.infer<typeof kycReviewReasonItemSchema>>;

  getAgentKyc(agentId: string, context: CoreCallContext): Promise<AgentKyc>;
  lookupAgent(body: AgentLookupRequest, context: CoreCallContext): Promise<AgentLookup>;
  startAgentKycOtp(
    agentId: string,
    body: { aadhaar: string; consent: true },
    context: CoreCallContext,
  ): Promise<KycSession>;
  resendAgentKycOtp(
    agentId: string,
    body: { sessionRef: string },
    context: CoreCallContext,
  ): Promise<KycSession>;
  verifyAgentKycOtp(
    agentId: string,
    body: { sessionRef: string; otp: string },
    context: CoreCallContext,
  ): Promise<KycSession>;
  submitAgentKycBiometric(
    agentId: string,
    body: KycBiometric,
    context: CoreCallContext,
  ): Promise<AgentKyc>;
  listPartnerKyc(
    agentId: string,
    query: Partial<PartnerKycQuery>,
    context: CoreCallContext,
  ): Promise<PartnerKycPage>;
  getAgentKycRecord(agentId: string, context: CoreCallContext): Promise<AgentKycRecord>;
  getAgentKycDocument(
    agentId: string,
    documentId: string,
    context: CoreCallContext,
  ): Promise<KycDocumentFile>;
  getPartnerKycRecord(
    agentId: string,
    partnerAgentId: string,
    context: CoreCallContext,
  ): Promise<AgentKycRecord>;
  getPartnerKycDocument(
    agentId: string,
    partnerAgentId: string,
    documentId: string,
    context: CoreCallContext,
  ): Promise<KycDocumentFile>;
  listNetworkMembers(
    agentId: string,
    query: z.input<typeof networkMembersQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof networkMembersSchema>>;
  lookupNetworkRecipient(
    agentId: string,
    body: z.infer<typeof networkLookupSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof networkRecipientSchema>>;
  quoteNetworkTransfer(
    agentId: string,
    body: z.infer<typeof networkQuoteRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof networkQuoteSchema>>;
  createNetworkTransfer(
    agentId: string,
    body: z.infer<typeof coreNetworkTransferSchema>,
    context: CoreCallContext,
  ): Promise<{ transfer: z.infer<typeof networkTransferSchema>; replayed: boolean }>;
  createNetworkReversal: CoreClient["createNetworkTransfer"];
  listNetworkTransfers(
    agentId: string,
    query: z.input<typeof networkHistoryQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof networkHistorySchema>>;
  getNetworkTransfer(
    agentId: string,
    id: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof networkTransferSchema>>;
  findNetworkTransfer(
    agentId: string,
    clientRef: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof networkTransferSchema> | null>;
  getNetworkConsent(
    agentId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof networkConsentSchema>>;
  setNetworkConsent(
    agentId: string,
    body: z.infer<typeof networkConsentInputSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof networkConsentSchema>>;
  setNetworkReversalConsent: CoreClient["setNetworkConsent"];
  lookupCmsEmployee(
    agentId: string,
    code: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsEmployeeSchema>>;
  quoteCmsDeposition(
    agentId: string,
    body: z.infer<typeof cmsDepositionQuoteRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsDepositionQuoteSchema>>;
  initiateCmsDeposition(
    agentId: string,
    body: z.infer<typeof coreCmsDepositionRequestSchema>,
    context: CoreCallContext,
  ): Promise<{ deposition: z.infer<typeof cmsDepositionSchema>; replayed: boolean }>;
  getCmsDeposition(
    agentId: string,
    id: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsDepositionSchema>>;
  verifyCmsDeposition(
    agentId: string,
    id: string,
    body: z.infer<typeof cmsDepositionVerifySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsDepositionSchema>>;
  resendCmsDepositionOtp(
    agentId: string,
    id: string,
    body: z.infer<typeof cmsDepositionResendSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsDepositionSchema>>;
  listCmsBillers(
    agentId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsBillersSchema>>;
  fetchCmsReference(
    agentId: string,
    body: z.infer<typeof cmsFetchRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsReferenceSchema>>;
  quoteCmsPayment(
    agentId: string,
    body: z.infer<typeof cmsQuoteRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsQuoteSchema>>;
  payCms(
    agentId: string,
    body: z.infer<typeof coreCmsPaySchema>,
    context: CoreCallContext,
  ): Promise<{ payment: z.infer<typeof cmsPaymentSchema>; replayed: boolean }>;
  listCmsPayments(
    agentId: string,
    query: z.input<typeof cmsHistoryQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsHistorySchema>>;
  getCmsPayment(
    agentId: string,
    id: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsPaymentSchema>>;
  findCmsPayment(
    agentId: string,
    clientRef: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof cmsPaymentSchema> | null>;
  listInsuranceRenewals(
    agentId: string,
    query: z.input<typeof insuranceRenewalQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof insuranceRenewalsSchema>>;
  listInsurancePartners(context: CoreCallContext): Promise<z.infer<typeof insurancePartnersSchema>>;
  getInsuranceRenewalRedirect(
    agentId: string,
    id: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof insuranceRenewalRedirectSchema>>;
  fetchLicPolicy(
    agentId: string,
    body: z.infer<typeof licFetchRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof licPolicySchema>>;
  quoteLicPremium(
    agentId: string,
    body: z.infer<typeof licQuoteRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof licQuoteSchema>>;
  payLicPremium(
    agentId: string,
    body: z.infer<typeof coreLicPaySchema>,
    context: CoreCallContext,
  ): Promise<{ payment: z.infer<typeof licPaymentSchema>; replayed: boolean }>;
  listLicPayments(
    agentId: string,
    query: z.input<typeof licHistoryQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof licHistorySchema>>;
  getLicPayment(
    agentId: string,
    id: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof licPaymentSchema>>;
  findLicPayment(
    agentId: string,
    clientRef: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof licPaymentSchema> | null>;
  getPgConfig(agentId: string, context: CoreCallContext): Promise<z.infer<typeof pgConfigSchema>>;
  listPgBillers(
    agentId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgBillersSchema>>;
  fetchPgBill(
    agentId: string,
    body: z.infer<typeof pgBillFetchRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgBillFetchSchema>>;
  lookupPgBin(
    agentId: string,
    body: z.infer<typeof pgBinRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgCardSchema>>;
  quotePg(
    agentId: string,
    body: z.infer<typeof pgQuoteRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgQuoteSchema>>;
  createPgSession(
    agentId: string,
    body: z.infer<typeof createPgSessionSchema>,
    context: CoreCallContext,
  ): Promise<{ session: z.infer<typeof pgSessionSchema>; replayed: boolean }>;
  listPgPayments(
    agentId: string,
    query: z.input<typeof pgHistoryQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgHistorySchema>>;
  getPgPayment(
    agentId: string,
    id: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgPaymentSchema>>;
  findPgPayment(
    agentId: string,
    clientRef: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgPaymentSchema> | null>;
  listPgAccounts(
    agentId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgAccountsSchema>>;
  addPgAccount(
    agentId: string,
    body: z.infer<typeof pgAddAccountSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgAccountSchema>>;
  verifyPgAccount(
    agentId: string,
    id: string,
    body: z.infer<typeof pgVerifyAccountSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgAccountSchema>>;
  setPgAccountStatus(
    agentId: string,
    id: string,
    body: z.infer<typeof pgAccountStatusSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgAccountSchema>>;
  lookupPgIfsc(
    agentId: string,
    body: z.infer<typeof pgIfscRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgIfscSchemaResponse>>;
  verifyPgBankAccount(
    agentId: string,
    body: z.infer<typeof pgPennyDropSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgBankVerificationSchema>>;
  lookupPgCustomer(
    agentId: string,
    body: z.infer<typeof pgCustomerLookupSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgCustomerSchema>>;
  sendPgCustomerOtp(
    agentId: string,
    customerId: string,
    body: z.infer<typeof pgOtpSendSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgOtpChallengeSchema>>;
  verifyPgCustomerOtp(
    agentId: string,
    customerId: string,
    body: z.infer<typeof pgOtpVerifySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgOtpResultSchema>>;
  startPgCustomerKyc(
    agentId: string,
    customerId: string,
    body: z.infer<typeof pgKycStartSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgKycSessionSchema>>;
  getPgCustomerKyc(
    agentId: string,
    customerId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgCustomerSchema>>;
  updatePgCustomerProfile(
    agentId: string,
    customerId: string,
    body: z.infer<typeof pgProfileSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgCustomerSchema>>;
  listPgCustomerAccounts(
    agentId: string,
    customerId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgAccountsSchema>>;
  verifyPgCustomerBankAccount(
    agentId: string,
    customerId: string,
    body: z.infer<typeof pgPennyDropSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgBankVerificationSchema>>;
  addPgCustomerAccount(
    agentId: string,
    customerId: string,
    body: z.infer<typeof pgAddAccountSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgAccountSchema>>;
  getPgWallet(agentId: string, context: CoreCallContext): Promise<z.infer<typeof pgWalletSchema>>;
  quotePgSettlement(
    agentId: string,
    body: z.infer<typeof pgSettlementRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgSettlementQuoteSchema>>;
  createPgSettlement(
    agentId: string,
    body: z.infer<typeof pgCreateSettlementSchema>,
    context: CoreCallContext,
  ): Promise<{ settlement: z.infer<typeof pgSettlementSchema>; replayed: boolean }>;
  getPgStats(
    agentId: string,
    query: z.output<typeof pgStatsQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgStatsSchema>>;
  listPgReports(
    agentId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgReportCatalogueSchema>>;
  getPgReport(
    agentId: string,
    reportId: string,
    query: z.output<typeof pgReportQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgReportDataSchema>>;
  exportPgReport(
    agentId: string,
    reportId: string,
    query: z.output<typeof pgReportExportQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof pgReportExportSchema>>;
  getUpiLimits(agentId: string, context: CoreCallContext): Promise<UpiLimits>;
  quoteUpi(agentId: string, body: UpiQuoteRequest, context: CoreCallContext): Promise<UpiQuote>;
  createUpiCollection(
    agentId: string,
    body: CreateUpiCollection,
    context: CoreCallContext,
  ): Promise<{ collection: UpiCollection; replayed: boolean }>;
  listUpiCollections(
    agentId: string,
    query: UpiCollectionQuery,
    context: CoreCallContext,
  ): Promise<UpiCollectionPage>;
  getUpiCollection(agentId: string, id: string, context: CoreCallContext): Promise<UpiCollection>;
  cancelUpiCollection(
    agentId: string,
    id: string,
    context: CoreCallContext,
  ): Promise<UpiCollection>;
  listSubAgentStates(agentId: string, context: CoreCallContext): Promise<SubAgentStates>;
  listSubAgents(
    agentId: string,
    query: Partial<SubAgentQuery>,
    context: CoreCallContext,
  ): Promise<SubAgentPage>;
  createSubAgent(
    agentId: string,
    body: CreateSubAgent,
    context: CoreCallContext,
  ): Promise<{ subAgent: SubAgentDetail; replayed: boolean }>;
  getSubAgent(
    agentId: string,
    subAgentId: string,
    context: CoreCallContext,
  ): Promise<SubAgentDetail>;
  setSubAgentStatus(
    agentId: string,
    subAgentId: string,
    body: SubAgentStatusInput,
    context: CoreCallContext,
  ): Promise<SubAgentDetail>;
  updateSubAgentServices(
    agentId: string,
    subAgentId: string,
    body: SubAgentServicesInput,
    context: CoreCallContext,
  ): Promise<SubAgentDetail>;
  listDeviceSubscriptions(
    agentId: string,
    query: Partial<DeviceBookingQuery>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof deviceSubscriptionPageSchema>>;
  lookupDispatchRecipient(
    agentId: string,
    body: z.infer<typeof deviceDispatchMobileSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof deviceDispatchRecipientSchema>>;
  dispatchDevices(
    agentId: string,
    body: CreateDeviceDispatch,
    context: CoreCallContext,
  ): Promise<{ dispatch: z.infer<typeof deviceDispatchSchema>; replayed: boolean }>;
  listDeviceDispatches(
    agentId: string,
    query: Partial<DeviceBookingQuery>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof deviceDispatchPageSchema>>;
  getDeviceDispatch(
    agentId: string,
    id: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof deviceDispatchSchema>>;
  listDeviceCatalogue(context: CoreCallContext): Promise<z.infer<typeof deviceCatalogueSchema>>;
  createDeviceBooking(
    body: CreateDeviceBooking,
    context: CoreCallContext,
  ): Promise<{
    booking: DeviceBookingDetail;
    replayed: boolean;
  }>;
  listDeviceBookings(
    agentId: string,
    query: Partial<DeviceBookingQuery>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof deviceBookingPageSchema>>;
  getDeviceBooking(
    agentId: string,
    id: string,
    context: CoreCallContext,
  ): Promise<DeviceBookingDetail>;

  listRechargeOperators(
    query: z.infer<typeof rechargeOperatorsQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof rechargeOperatorsSchema>>;
  listRechargeCircles(context: CoreCallContext): Promise<z.infer<typeof rechargeCirclesSchema>>;
  lookupRechargeNumber(
    query: z.infer<typeof rechargeLookupQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof rechargeLookupSchema>>;
  listRechargePlans(
    query: z.infer<typeof rechargePlansQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof rechargePlansSchema>>;
  listOttPlans(
    query: z.infer<typeof ottPlansQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof rechargePlansSchema>>;
  getDthCustomerInfo(
    body: z.infer<typeof dthCustomerInfoRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof dthCustomerInfoSchema>>;

  listBbpsCategories(context: CoreCallContext): Promise<z.infer<typeof bbpsCategoriesSchema>>;
  listBbpsBillers(
    query: BbpsBillersQuery,
    context: CoreCallContext,
  ): Promise<z.infer<typeof bbpsBillersSchema>>;
  fetchBbpsBill(body: BbpsFetchRequest, context: CoreCallContext): Promise<BbpsFetch>;
  quoteBbpsPayment(body: BbpsCoreQuoteRequest, context: CoreCallContext): Promise<BbpsQuote>;
  getBbpsConsent(
    agentId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof bbpsConsentStatusSchema>>;
  submitBbpsConsent(
    agentId: string,
    body: z.infer<typeof bbpsConsentSubmitSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof bbpsConsentStatusSchema>>;
  listBbpsComplaintReasons(
    context: CoreCallContext,
  ): Promise<z.infer<typeof bbpsComplaintReasonsSchema>>;
  raiseBbpsComplaint(
    agentId: string,
    body: z.infer<typeof bbpsRaiseComplaintRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof bbpsComplaintSchema>>;
  listBbpsComplaints(
    agentId: string,
    query: z.input<typeof bbpsComplaintsQuerySchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof bbpsComplaintsSchema>>;

  // BC (money transfer). Aadhaar numbers and PID data pass through: never log them.
  getDmtSender(mobile: string, context: CoreCallContext): Promise<DmtSender>;
  registerDmtSender(
    body: z.infer<typeof dmtRegisterSenderSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof dmtOtpRefSchema>>;
  verifyDmtSender(
    mobile: string,
    body: z.infer<typeof dmtVerifySenderSchema>,
    context: CoreCallContext,
  ): Promise<DmtSender>;
  startDmtKycOtp(
    mobile: string,
    body: z.infer<typeof dmtKycOtpRequestSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof dmtKycRefSchema>>;
  verifyDmtKycOtp(
    mobile: string,
    body: z.infer<typeof dmtKycOtpVerifySchema>,
    context: CoreCallContext,
  ): Promise<DmtSender>;
  submitDmtKycBiometric(
    mobile: string,
    body: z.infer<typeof dmtKycBiometricSchema>,
    context: CoreCallContext,
  ): Promise<DmtSender>;
  listDmtBeneficiaries(
    mobile: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof dmtBeneficiariesSchema>>;
  addDmtBeneficiary(
    mobile: string,
    body: z.infer<typeof dmtAddBeneficiarySchema>,
    context: CoreCallContext,
  ): Promise<DmtBeneficiary>;
  deleteDmtBeneficiary(id: string, context: CoreCallContext): Promise<void>;
  lookupDmtIfsc(ifsc: string, context: CoreCallContext): Promise<DmtIfscInfo>;
  quoteDmt(
    body: z.infer<typeof dmtQuoteRequestSchema>,
    context: CoreCallContext,
  ): Promise<DmtQuote>;

  listSettlementAccounts(
    agentId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof settlementAccountsSchema>>;
  addSettlementAccount(
    body: SettlementAddAccount,
    context: CoreCallContext,
  ): Promise<SettlementAccount>;
  checkSettlementAccount(
    body: z.infer<typeof settlementCheckAccountSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof settlementAccountCheckSchema>>;
  addManualSettlementAccount(
    body: z.infer<typeof settlementManualAccountSchema>,
    context: CoreCallContext,
  ): Promise<SettlementAccount>;
  listSettlementBanks(context: CoreCallContext): Promise<z.infer<typeof settlementDirectorySchema>>;
  listSettlementBankStates(
    bankId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof settlementDirectorySchema>>;
  listSettlementBankDistricts(
    bankId: string,
    stateId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof settlementDirectorySchema>>;
  listSettlementBankBranches(
    bankId: string,
    stateId: string,
    districtId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof settlementBranchesSchema>>;
  deleteSettlementAccount(id: string, agentId: string, context: CoreCallContext): Promise<void>;
  quoteSettlement(body: SettlementQuoteRequest, context: CoreCallContext): Promise<SettlementQuote>;

  listAepsBanks(context: CoreCallContext): Promise<z.infer<typeof aepsBanksSchema>>;
  getAepsAuthentication(
    agentId: string,
    context: CoreCallContext,
  ): Promise<z.infer<typeof aepsAuthenticationSchema>>;
  authenticateAepsAgent(
    agentId: string,
    body: z.infer<typeof aepsAuthenticateSchema>,
    context: CoreCallContext,
  ): Promise<z.infer<typeof aepsAuthenticatedSchema>>;

  getWallet(agentId: string, context: CoreCallContext): Promise<Wallet>;
  getStatement(
    agentId: string,
    query: StatementQuery,
    context: CoreCallContext,
  ): Promise<StatementPage>;
  listRefunds(agentId: string, query: RefundsQuery, context: CoreCallContext): Promise<RefundPage>;
  getRefund(agentId: string, id: string, context: CoreCallContext): Promise<RefundDetail>;
  getCommissionPlan(agentId: string, context: CoreCallContext): Promise<CommissionPlan>;
  getCommissionEarnings(
    agentId: string,
    query: CommissionEarningsQuery,
    context: CoreCallContext,
  ): Promise<CommissionEarnings>;
  // Idempotent on input.clientRef; `replayed` is true when Core returned an existing transaction.
  createTransaction(
    input: CreateCoreInput,
    context: CoreCallContext,
  ): Promise<{ transaction: Transaction; replayed: boolean }>;
  updateCreditRequest(
    id: string,
    body: z.infer<typeof updateCreditRequestSchema>,
    context: CoreCallContext,
  ): Promise<void>;
  decideTransaction(
    id: string,
    body: DecideTransaction,
    context: CoreCallContext,
  ): Promise<Transaction>;
  listTransactions(
    query: ListTransactionsQuery,
    context: CoreCallContext,
  ): Promise<TransactionListPage>;
  getTransaction(id: string, context: CoreCallContext): Promise<Transaction>;
  // Null when Core has no transaction for this clientRef (404 TRANSACTION_NOT_FOUND).
  findTransaction(clientRef: string, context: CoreCallContext): Promise<Transaction | null>;
  listTransactionChanges(query: ChangesQuery, context: CoreCallContext): Promise<ChangesPage>;
  close(): Promise<void>;
}

// Core answered with a problem body (4xx/5xx). The request reached Core and was decided.
export class CoreProblemError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: CoreErrorCode,
    public readonly retryAfterSeconds?: number,
    public readonly availableAt?: string,
    public readonly reason?: string,
  ) {
    super(`Core returned ${status} ${code}`);
    this.name = "CoreProblemError";
  }
}

// Core was not called: circuit open, bulkhead full, or connection refused before sending.
// Safe to report as SERVICE_UNAVAILABLE; nothing was created.
export class CoreUnavailableError extends Error {
  constructor(
    public readonly reason: "circuit_open" | "bulkhead_full" | "connect_failed" | "upstream_503",
    public readonly retryAfterSeconds?: number,
    public readonly coreReason?: string,
  ) {
    super(`Core unavailable: ${reason}`);
    this.name = "CoreUnavailableError";
  }
}

// The request may have reached Core but no decisive answer came back (timeout, reset,
// invalid response). For createTransaction the outcome is unknown: keep the BFF
// transaction pending and resolve it with findTransaction(clientRef).
export class CoreOutcomeUnknownError extends Error {
  constructor(public readonly reason: "timeout" | "network" | "invalid_response") {
    super(`Core outcome unknown: ${reason}`);
    this.name = "CoreOutcomeUnknownError";
  }
}
