import { onboardingSchemas } from "../src/core/contract/onboarding-operations.js";
import {
  networkMembersQuerySchema,
  networkMembersSchema,
  networkLookupSchema,
  networkRecipientSchema,
  networkQuoteRequestSchema,
  networkQuoteSchema,
  coreNetworkTransferSchema,
  networkTransferSchema,
  coreNetworkIdSchema,
  networkHistoryQuerySchema,
  networkHistorySchema,
  networkConsentInputSchema,
  networkConsentSchema,
} from "../src/core/contract/network.js";
import {
  cmsBillersSchema,
  cmsFetchRequestSchema,
  cmsReferenceSchema,
  cmsQuoteRequestSchema,
  cmsQuoteSchema,
  coreCmsPaySchema,
  cmsPaymentSchema,
  cmsHistoryQuerySchema,
  cmsHistorySchema,
  coreCmsPaymentIdSchema,
} from "../src/core/contract/cms.js";
import {
  insuranceRenewalQuerySchema,
  insuranceRenewalsSchema,
  licFetchRequestSchema,
  licPolicySchema,
  licQuoteRequestSchema,
  licQuoteSchema,
  coreLicPaySchema,
  licPaymentSchema,
  licHistoryQuerySchema,
  licHistorySchema,
  coreLicPaymentIdSchema,
} from "../src/core/contract/insurance.js";
import {
  corePgIdSchema,
  pgConfigSchema,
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
  pgVerifyAccountSchema,
  pgAccountStatusSchema,
} from "../src/core/contract/pg.js";
import {
  coreDeviceBookingParamsSchema,
  createDeviceBookingSchema,
  deviceAddressSchema,
  deviceBookingDetailSchema,
  deviceBookingEventSchema,
  deviceBookingInputSchema,
  deviceBookingPageSchema,
  deviceBookingParamsSchema,
  deviceBookingPaymentSchema,
  deviceBookingQuerySchema,
  deviceBookingStatusSchema,
  deviceBookingSummarySchema,
  deviceCatalogueSchema,
  deviceModelSchema,
  deviceQuantitySchema,
  deviceSubscriptionSchema,
} from "../src/core/contract/devices.js";
import {
  agentKycRecordSchema,
  agentKycSchema,
  kycCapturedFieldSchema,
  kycCapturedSectionSchema,
  kycDocumentFileSchema,
  classifyKycReviewDocumentSchema,
  decideKycReviewSchema,
  correctKycProfileSchema,
  kycCorrectionResultSchema,
  kycReviewClassificationSchema,
  kycReviewDetailSchema,
  kycReviewDocumentSchema,
  kycReviewDecisionSchema,
  kycReviewReasonsSchema,
  kycReviewSummarySchema,
  kycReviewsPageSchema,
  kycReviewChangesPageSchema,
  kycReviewDecidedSchema,
  kycDocumentSchema,
  kycBiometricSchema,
  kycOtpResendSchema,
  kycOtpStartSchema,
  kycOtpVerifySchema,
  kycPartnerSchema,
  kycReasonSchema,
  kycSessionSchema,
  kycStatusSchema,
  partnerKycItemSchema,
  partnerKycPageSchema,
  partnerKycQuerySchema,
  partnerKycStatusSchema,
} from "../src/core/contract/kyc.js";
import {
  coreSubAgentParamsSchema,
  createSubAgentSchema,
  subAgentDetailSchema,
  subAgentInputSchema,
  subAgentPageSchema,
  subAgentQuerySchema,
  subAgentServiceSchema,
  subAgentServicesInputSchema,
  subAgentStateSchema,
  subAgentStatesSchema,
  subAgentStatusInputSchema,
  subAgentStatusSchema,
  subAgentSummarySchema,
} from "../src/core/contract/subagents.js";
import {
  coreUpiCollectionParamsSchema,
  createUpiCollectionSchema,
  upiCollectionPageSchema,
  upiCollectionParamsSchema,
  upiCollectionQuerySchema,
  upiCollectionSchema,
  upiCollectionStatusSchema,
  upiLimitsSchema,
  upiQuoteRequestSchema,
  upiQuoteSchema,
} from "../src/core/contract/upi.js";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";
import { coreOperations, type CoreOperation } from "../src/core/contract/paths.js";
import {
  aepsAuthenticateSchema,
  aepsAuthenticatedSchema,
  aepsAuthenticationSchema,
  aepsBanksSchema,
  aepsDetailsSchema,
  aepsResultSchema,
  changesPageSchema,
  commissionEarningsSchema,
  commissionPlanSchema,
  coreContractVersion,
  coreProblemSchema,
  createTransactionSchema,
  creditDetailsSchema,
  bcDetailsSchema,
  bcResultSchema,
  decideTransactionSchema,
  dmtAddBeneficiarySchema,
  dmtBeneficiariesSchema,
  dmtBeneficiarySchema,
  dmtIfscInfoSchema,
  dmtKycBiometricSchema,
  dmtKycOtpRequestSchema,
  dmtKycOtpVerifySchema,
  dmtKycRefSchema,
  dmtOtpRefSchema,
  dmtQuoteRequestSchema,
  dmtQuoteSchema,
  dmtRegisterSenderSchema,
  dmtSenderSchema,
  dmtVerifySenderSchema,
  paymentServiceCodeSchema,
  bbpsDetailsSchema,
  bbpsResultSchema,
  bbpsCategoriesSchema,
  bbpsBillersSchema,
  bbpsFetchRequestSchema,
  bbpsFetchSchema,
  rechargeDetailsSchema,
  rechargeResultSchema,
  rechargeOperatorsSchema,
  rechargeCirclesSchema,
  rechargeLookupSchema,
  rechargePlansSchema,
  reasonSchema,
  refundDetailSchema,
  refundPageSchema,
  serviceCodeSchema,
  settlementAccountSchema,
  settlementAccountsSchema,
  settlementAddAccountSchema,
  settlementDetailsSchema,
  settlementQuoteRequestSchema,
  settlementQuoteSchema,
  settlementResultSchema,
  statementEntrySchema,
  statementPageSchema,
  transactionDetailsSchema,
  transactionListPageSchema,
  transactionSchema,
  transactionStateSchema,
  walletSchema,
} from "../src/core/contract/schemas.js";

const outputPath = fileURLToPath(new URL("../../contracts/core-api/openapi.json", import.meta.url));
const namedSchemas = {
  RefundPage: refundPageSchema,
  RefundDetail: refundDetailSchema,
  CommissionPlan: commissionPlanSchema,
  CommissionEarnings: commissionEarningsSchema,
  Wallet: walletSchema,
  StatementEntry: statementEntrySchema,
  StatementPage: statementPageSchema,
  CreateTransaction: createTransactionSchema,
  CreditDetails: creditDetailsSchema,
  BbpsDetails: bbpsDetailsSchema,
  BbpsResult: bbpsResultSchema,
  BbpsCategories: bbpsCategoriesSchema,
  BbpsBillers: bbpsBillersSchema,
  BbpsFetchRequest: bbpsFetchRequestSchema,
  BbpsFetch: bbpsFetchSchema,
  AepsAuthenticate: aepsAuthenticateSchema,
  AepsAuthenticated: aepsAuthenticatedSchema,
  AepsAuthentication: aepsAuthenticationSchema,
  AepsBanks: aepsBanksSchema,
  AepsDetails: aepsDetailsSchema,
  AepsResult: aepsResultSchema,
  BcDetails: bcDetailsSchema,
  BcResult: bcResultSchema,
  DmtSender: dmtSenderSchema,
  DmtRegisterSender: dmtRegisterSenderSchema,
  DmtOtpRef: dmtOtpRefSchema,
  DmtVerifySender: dmtVerifySenderSchema,
  DmtKycOtpRequest: dmtKycOtpRequestSchema,
  DmtKycRef: dmtKycRefSchema,
  DmtKycOtpVerify: dmtKycOtpVerifySchema,
  DmtKycBiometric: dmtKycBiometricSchema,
  DmtBeneficiary: dmtBeneficiarySchema,
  DmtBeneficiaries: dmtBeneficiariesSchema,
  DmtAddBeneficiary: dmtAddBeneficiarySchema,
  DmtIfscInfo: dmtIfscInfoSchema,
  DmtQuoteRequest: dmtQuoteRequestSchema,
  DmtQuote: dmtQuoteSchema,
  AgentKyc: agentKycSchema,
  AgentKycRecord: agentKycRecordSchema,
  KycCapturedField: kycCapturedFieldSchema,
  KycCapturedSection: kycCapturedSectionSchema,
  KycDocument: kycDocumentSchema,
  KycDocumentFile: kycDocumentFileSchema,
  ClassifyKycReviewDocument: classifyKycReviewDocumentSchema,
  DecideKycReview: decideKycReviewSchema,
  CorrectKycProfile: correctKycProfileSchema,
  KycCorrectionResult: kycCorrectionResultSchema,
  KycReviewClassification: kycReviewClassificationSchema,
  KycReviewDetail: kycReviewDetailSchema,
  KycReviewDocument: kycReviewDocumentSchema,
  KycReviewDecision: kycReviewDecisionSchema,
  KycReviewReasons: kycReviewReasonsSchema,
  KycReviewSummary: kycReviewSummarySchema,
  KycReviewDecided: kycReviewDecidedSchema,
  KycReviewChangesPage: kycReviewChangesPageSchema,
  KycReviewsPage: kycReviewsPageSchema,
  KycBiometric: kycBiometricSchema,
  KycOtpResend: kycOtpResendSchema,
  KycOtpStart: kycOtpStartSchema,
  KycOtpVerify: kycOtpVerifySchema,
  KycPartner: kycPartnerSchema,
  KycReason: kycReasonSchema,
  KycSession: kycSessionSchema,
  KycStatus: kycStatusSchema,
  PartnerKycItem: partnerKycItemSchema,
  PartnerKycPage: partnerKycPageSchema,
  PartnerKycQuery: partnerKycQuerySchema,
  PartnerKycStatus: partnerKycStatusSchema,
  CoreSubAgentParams: coreSubAgentParamsSchema,
  CreateSubAgent: createSubAgentSchema,
  SubAgentDetail: subAgentDetailSchema,
  SubAgentInput: subAgentInputSchema,
  SubAgentPage: subAgentPageSchema,
  SubAgentQuery: subAgentQuerySchema,
  SubAgentService: subAgentServiceSchema,
  SubAgentServicesInput: subAgentServicesInputSchema,
  SubAgentState: subAgentStateSchema,
  SubAgentStates: subAgentStatesSchema,
  SubAgentStatus: subAgentStatusSchema,
  SubAgentStatusInput: subAgentStatusInputSchema,
  SubAgentSummary: subAgentSummarySchema,
  NetworkMembersQuery: networkMembersQuerySchema,
  NetworkMembers: networkMembersSchema,
  NetworkLookup: networkLookupSchema,
  NetworkRecipient: networkRecipientSchema,
  NetworkQuoteRequest: networkQuoteRequestSchema,
  NetworkQuote: networkQuoteSchema,
  CoreNetworkTransfer: coreNetworkTransferSchema,
  NetworkTransfer: networkTransferSchema,
  CoreNetworkId: coreNetworkIdSchema,
  NetworkHistoryQuery: networkHistoryQuerySchema,
  NetworkHistory: networkHistorySchema,
  NetworkConsentInput: networkConsentInputSchema,
  NetworkConsent: networkConsentSchema,
  CmsBillers: cmsBillersSchema,
  CmsFetchRequest: cmsFetchRequestSchema,
  CmsReference: cmsReferenceSchema,
  CmsQuoteRequest: cmsQuoteRequestSchema,
  CmsQuote: cmsQuoteSchema,
  CoreCmsPay: coreCmsPaySchema,
  CmsPayment: cmsPaymentSchema,
  CmsHistoryQuery: cmsHistoryQuerySchema,
  CmsHistory: cmsHistorySchema,
  CoreCmsPaymentId: coreCmsPaymentIdSchema,
  InsuranceRenewalQuery: insuranceRenewalQuerySchema,
  InsuranceRenewals: insuranceRenewalsSchema,
  LicFetchRequest: licFetchRequestSchema,
  LicPolicy: licPolicySchema,
  LicQuoteRequest: licQuoteRequestSchema,
  LicQuote: licQuoteSchema,
  CoreLicPay: coreLicPaySchema,
  LicPayment: licPaymentSchema,
  LicHistoryQuery: licHistoryQuerySchema,
  LicHistory: licHistorySchema,
  CoreLicPaymentId: coreLicPaymentIdSchema,
  CorePgId: corePgIdSchema,
  PgConfig: pgConfigSchema,
  PgBinRequest: pgBinRequestSchema,
  PgCard: pgCardSchema,
  PgQuoteRequest: pgQuoteRequestSchema,
  PgQuote: pgQuoteSchema,
  CreatePgSession: createPgSessionSchema,
  PgSession: pgSessionSchema,
  PgHistoryQuery: pgHistoryQuerySchema,
  PgHistory: pgHistorySchema,
  PgPayment: pgPaymentSchema,
  PgAccounts: pgAccountsSchema,
  PgAddAccount: pgAddAccountSchema,
  PgAccount: pgAccountSchema,
  PgVerifyAccount: pgVerifyAccountSchema,
  PgAccountStatus: pgAccountStatusSchema,
  CoreUpiCollectionParams: coreUpiCollectionParamsSchema,
  CreateUpiCollection: createUpiCollectionSchema,
  UpiCollection: upiCollectionSchema,
  UpiCollectionPage: upiCollectionPageSchema,
  UpiCollectionParams: upiCollectionParamsSchema,
  UpiCollectionQuery: upiCollectionQuerySchema,
  UpiCollectionStatus: upiCollectionStatusSchema,
  UpiLimits: upiLimitsSchema,
  UpiQuoteRequest: upiQuoteRequestSchema,
  UpiQuote: upiQuoteSchema,
  CoreDeviceBookingParams: coreDeviceBookingParamsSchema,
  CreateDeviceBooking: createDeviceBookingSchema,
  DeviceAddress: deviceAddressSchema,
  DeviceBookingDetail: deviceBookingDetailSchema,
  DeviceBookingEvent: deviceBookingEventSchema,
  DeviceBookingInput: deviceBookingInputSchema,
  DeviceBookingPage: deviceBookingPageSchema,
  DeviceBookingParams: deviceBookingParamsSchema,
  DeviceBookingPayment: deviceBookingPaymentSchema,
  DeviceBookingQuery: deviceBookingQuerySchema,
  DeviceBookingStatus: deviceBookingStatusSchema,
  DeviceBookingSummary: deviceBookingSummarySchema,
  DeviceCatalogue: deviceCatalogueSchema,
  DeviceModel: deviceModelSchema,
  DeviceQuantity: deviceQuantitySchema,
  DeviceSubscription: deviceSubscriptionSchema,
  SettlementAccount: settlementAccountSchema,
  SettlementAccounts: settlementAccountsSchema,
  SettlementAddAccount: settlementAddAccountSchema,
  SettlementDetails: settlementDetailsSchema,
  SettlementQuoteRequest: settlementQuoteRequestSchema,
  SettlementQuote: settlementQuoteSchema,
  SettlementResult: settlementResultSchema,
  RechargeDetails: rechargeDetailsSchema,
  RechargeResult: rechargeResultSchema,
  RechargeOperators: rechargeOperatorsSchema,
  RechargeCircles: rechargeCirclesSchema,
  RechargeLookup: rechargeLookupSchema,
  RechargePlans: rechargePlansSchema,
  DecideTransaction: decideTransactionSchema,
  Transaction: transactionSchema,
  TransactionListPage: transactionListPageSchema,
  TransactionReason: reasonSchema,
  ChangesPage: changesPageSchema,
  Problem: coreProblemSchema,
  ServiceCode: serviceCodeSchema,
  PaymentServiceCode: paymentServiceCodeSchema,
  TransactionState: transactionStateSchema,
  TransactionDetails: transactionDetailsSchema,
  ...onboardingSchemas,
};

function parameters(schema: z.ZodObject | undefined, location: "path" | "query") {
  if (!schema) return [];
  // Query parameters are strings on the wire, but their decoded values follow these numeric schemas.
  const json = z.toJSONSchema(schema, { io: "input" });
  const properties = json.properties ?? {};
  const required = json.required ?? [];
  return Object.entries(properties).map(([name, property]) => ({
    name,
    in: location,
    required: location === "path" || required.includes(name),
    schema: property,
  }));
}

export function buildCoreOpenApi() {
  const registry = z.registry<{ id: string }>();
  for (const [id, schema] of Object.entries(namedSchemas)) registry.add(schema, { id });
  const schemas = z.toJSONSchema(registry, { uri: (id) => `#/components/schemas/${id}` }).schemas;
  const names = new Map<z.ZodType, string>(
    Object.entries(namedSchemas).map(([name, schema]) => [schema, name]),
  );
  const ref = (schema: z.ZodType) => {
    const name = names.get(schema);
    if (!name) throw new Error("Operation uses an unregistered schema");
    return { $ref: `#/components/schemas/${name}` };
  };
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [operationId, entry] of Object.entries(coreOperations)) {
    const operation: CoreOperation = entry;
    const path = operation.path.replace(/:([^/]+)/g, "{$1}");
    const headers = [
      { name: "X-Request-ID", in: "header", required: true, schema: { type: "string" } },
      { name: "traceparent", in: "header", required: false, schema: { type: "string" } },
    ];
    if (operation.requiresIdempotencyKey)
      headers.push({
        name: "Idempotency-Key",
        in: "header",
        required: true,
        schema: { type: "string", format: "uuid" },
        description: "Must equal body.clientRef.",
      } as (typeof headers)[number]);
    const responses = Object.fromEntries(
      Object.entries(operation.responses).map(([status, schema]) => [
        status,
        {
          description:
            status === "503"
              ? "Service unavailable; nothing was created."
              : Number(status) >= 400
                ? "Problem response"
                : "Successful response",
          ...(status === "503" || status === "429"
            ? {
                headers: {
                  "Retry-After": {
                    description: "Seconds before retrying",
                    schema: { type: "integer", minimum: 0 },
                  },
                },
              }
            : {}),
          ...(status === "204"
            ? {}
            : {
                content: {
                  [Number(status) >= 400 ? "application/problem+json" : "application/json"]: {
                    schema: ref(schema),
                  },
                },
              }),
        },
      ]),
    );
    paths[path] ??= {};
    paths[path][operation.method.toLowerCase()] = {
      operationId,
      summary: operation.summary,
      description: operation.summary,
      parameters: [
        ...parameters(operation.params, "path"),
        ...parameters(operation.query, "query"),
        ...headers,
      ],
      ...(operation.body
        ? {
            requestBody: {
              required: true,
              content: { "application/json": { schema: ref(operation.body) } },
            },
          }
        : {}),
      responses,
    };
  }
  return {
    openapi: "3.1.0",
    info: { title: "Core API", version: coreContractVersion },
    paths,
    components: {
      schemas,
      securitySchemes: {
        serviceAuth: {
          type: "http",
          scheme: "bearer",
          description:
            "to be agreed (mTLS or service token, open item: Core service authentication)",
        },
      },
    },
    security: [{ serviceAuth: [] }],
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const generated = `${JSON.stringify(buildCoreOpenApi(), null, 2)}\n`;
  if (process.argv.includes("--check")) {
    let current = "";
    try {
      current = readFileSync(outputPath, "utf8");
    } catch {
      /* Missing file is stale. */
    }
    if (current !== generated) {
      console.error("Core OpenAPI is stale; regenerate it.");
      process.exitCode = 1;
    }
  } else {
    writeFileSync(outputPath, generated);
  }
}
