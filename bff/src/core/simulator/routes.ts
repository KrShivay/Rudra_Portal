import { defaultCmsDepositionConfig } from "./config.js";
import { defaultDmtConfig, getDmtChunk, listDmtBanks } from "./bc.js";
import { createDynamicQr, getDynamicQr, getDynamicQrLimits, listDynamicQr } from "./upi.js";
import { isPgTransferOperation, runPgTransferOperation } from "./pg-transfer-routes.js";
import { defaultPgTransferConfig } from "./pg-transfer-money.js";
import { hostedPgTopUp } from "./pg-fund-transfers.js";
import { isOnboardingOperation } from "../contract/onboarding-operations.js";
import { registerOnboardingRoutes } from "./onboarding-routes.js";
import { resetOnboardingHostedMode, setOnboardingHostedMode } from "./onboarding-checks.js";
import { resetOnboarding } from "./onboarding-store.js";
import * as reviews from "./kyc-review.js";
import { kycCorrectionBodyLimit, type CorrectKycProfile } from "../contract/kyc.js";
import type {
  AgentLookupRequest,
  ClassifyKycReviewDocument,
  CreateKycReviewReason,
  DecideKycReview,
  KycReviewReasonStateWrite,
  KycReviewReasonsQuery,
  KycReviewsQuery,
  UpdateKycReviewReason,
} from "../contract/kyc.js";
import * as network from "./network.js";
import type {
  coreNetworkTransferSchema,
  networkConsentInputSchema,
  networkLookupSchema,
  networkMembersQuerySchema,
  networkQuoteRequestSchema,
  NetworkHistoryQuery,
} from "../contract/network.js";
import type {
  CoreCmsPay,
  CoreCmsDepositionRequest,
  CmsDepositionQuoteRequest,
  CmsDepositionVerify,
  CmsFetchRequest,
  CmsHistoryQuery,
  CmsQuoteRequest,
} from "../contract/cms.js";
import {
  lookupCmsEmployee,
  quoteCmsDeposition,
  initiateCmsDeposition,
  getCmsDeposition,
  verifyCmsDeposition,
  resendCmsDepositionOtp,
  listCmsBillers,
  fetchCmsReference,
  quoteCmsPayment,
  payCms,
  getCmsPayment,
  findCmsPayment,
  listCmsPayments,
} from "./cms.js";
import type {
  CoreLicPay,
  InsuranceRenewalQuery,
  LicFetchRequest,
  LicHistoryQuery,
} from "../contract/insurance.js";
import {
  listInsuranceRenewals,
  listInsurancePartners,
  getInsuranceRenewalRedirect,
  fetchLicPolicy,
  quoteLicPremium,
  payLicPremium,
  getLicPayment,
  findLicPayment,
  listLicPayments,
} from "./insurance.js";
import {
  pgIdSchema,
  type CreatePgSession,
  type PgAddAccount,
  type PgHistoryQuery,
  type PgQuoteRequest,
} from "../contract/pg.js";
import {
  addPgAccount,
  createPgSession,
  fetchPgBill,
  getPgConfig,
  getPgPayment,
  findPgPayment,
  hostedPgPayment,
  listPgAccounts,
  listPgBillers,
  listPgPayments,
  lookupPgBin,
  quotePg,
  setPgAccountStatus,
  verifyPgAccount,
} from "./pg.js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  getPgCustomerKyc,
  hostedPgKyc,
  lookupPgCustomer,
  sendPgCustomerOtp,
  startPgCustomerKyc,
  updatePgCustomerProfile,
  verifyPgCustomerOtp,
} from "./pg-customers.js";
import { createPgSettlement, getPgWallet, quotePgSettlement } from "./pg-wallet.js";
import { exportPgReport, getPgReport, getPgStats, listPgReports } from "./pg-reports.js";
import { lookupPgIfsc, verifyPgBankAccount } from "./pg.js";
import { coreOperations, type CoreOperation, type CoreOperationId } from "../contract/paths.js";
import {
  aepsAgentAuthResetSchema,
  dmtVerificationResetSchema,
  fixturesResetSchema,
  onboardingHostedControlSchema,
  scenarioRuleSchema,
  settlementAccountControlSchema,
  simulatorControlPaths,
  upiPayControlSchema,
  upiScenarioControlSchema,
  walletSeedSchema,
} from "../contract/simulator-control.js";
import type {
  bbpsComplaintsQuerySchema,
  bbpsRaiseComplaintRequestSchema,
  BbpsBillersQuery,
  BbpsCoreQuoteRequest,
  BbpsFetchRequest,
  ChangesQuery,
  CommissionEarningsQuery,
  CreateTransaction,
  DecideTransaction,
  dthCustomerInfoRequestSchema,
  ottPlansQuerySchema,
  StatementQuery,
  rechargeOperatorsQuerySchema,
  rechargePlansQuerySchema,
  rechargeLookupQuerySchema,
  listTransactionsQuerySchema,
  refundsQuerySchema,
} from "../contract/schemas.js";
import { agentParamsSchema } from "../contract/schemas.js";
import { ApplicationError } from "../../platform/errors.js";
import type { SimulatorConfig } from "./config.js";
import type { SimulatorStore } from "./store.js";

import {
  addBeneficiary,
  createQuote,
  deleteBeneficiary,
  getSender,
  listBeneficiaries,
  lookupIfsc,
  registerSender,
  startKycOtp,
  submitKycBiometric,
  verifyKycOtp,
  verifySender,
} from "./bc.js";
import {
  coreDeviceBookingParamsSchema,
  type CreateDeviceBooking,
  type DeviceBookingQuery,
} from "../contract/devices.js";
import type { CreateDeviceDispatch } from "../contract/device-dispatch.js";
import {
  dispatchDevices,
  getDeviceDispatch,
  listDeviceDispatches,
  listDeviceSubscriptions,
  lookupDispatchRecipient,
  seedDeviceSubscriptions,
} from "./device-dispatch.js";
import {
  advanceDeviceDispatch,
  getDeviceBooking,
  listDeviceBookings,
  simulatorDeviceCatalogue,
} from "./devices.js";
import {
  aepsBanks,
  defaultAepsConfig,
  authenticateAepsAgent,
  getAepsAuthentication,
  proveAepsIntent,
  startAepsIntent,
} from "./aeps.js";
import {
  getCommissionEarnings,
  getCommissionPlan,
  getRefund,
  listRefunds,
  seedAgentReports,
} from "./agent-reports.js";
import {
  getAgentKyc,
  kycControlSchema,
  listPartnerKyc,
  partnerKycSeedSchema,
  resendAgentKyc,
  seedPartnerKyc,
  setKycState,
  startAgentKyc,
  submitAgentKyc,
  verifyAgentKyc,
  KycRetryError,
} from "./kyc.js";
import {
  getAgentKycDocument,
  getAgentKycRecord,
  getPartnerKycDocument,
  getPartnerKycRecord,
} from "./kyc-record.js";
import type { KycBiometric, PartnerKycQuery } from "../contract/kyc.js";
import type {
  CreateSubAgent,
  SubAgentQuery,
  SubAgentServicesInput,
  SubAgentStatusInput,
} from "../contract/subagents.js";
import {
  createSubAgent,
  getSubAgent,
  listSubAgents,
  seedSubAgents,
  setSubAgentStatus,
  simulatorSubAgentStates,
  subAgentSeedSchema,
  updateSubAgentServices,
} from "./subagents.js";
import type {
  CreateUpiCollection,
  UpiCollectionListQuery,
  UpiQuoteRequest,
} from "../contract/upi.js";
import {
  cancelUpiCollection,
  createUpiCollection,
  getUpiCollection,
  getUpiLimits,
  listUpiCollections,
  payUpiCollection,
  quoteUpi,
  setUpiScenario,
} from "./upi.js";
import {
  bbpsCategories,
  fetchBbpsBill,
  getBbpsConsent,
  listBbpsBillers,
  listBbpsComplaintReasons,
  listBbpsComplaints,
  quoteBbpsPayment,
  raiseBbpsComplaint,
  submitBbpsConsent,
} from "./bbps.js";
import {
  dthCustomerInfo,
  lookupRecharge,
  ottPlans,
  rechargeCircles,
  rechargeOperators,
  rechargePlans,
} from "./recharge.js";
import {
  addSettlementAccount,
  addManualSettlementAccount,
  checkSettlementAccount,
  decideSettlementAccount,
  backdateSettlementAccounts,
  deleteSettlementAccount,
  listSettlementAccounts,
  quoteSettlement,
  resetSettlementAccounts,
} from "./settlement.js";

import { settlementDirectory } from "./settlement-directory.js";

import * as registration from "./registration.js";
import type { RegistrationInput } from "../contract/registration.js";

export function registerSimulatorRoutes(
  app: FastifyInstance,
  store: SimulatorStore,
  config: SimulatorConfig,
  delay: (ms: number, request: FastifyRequest) => Promise<void>,
) {
  const hostedOrigin =
    config.SIM_PUBLIC_ORIGIN ??
    `http://${config.SIM_HOST === "::1" ? "[::1]" : config.SIM_HOST}:${config.SIM_PORT}`;
  app.route({
    method: ["GET", "POST"],
    url: "/_sim/pg/:checkout/:id",
    schema: { params: pgIdSchema.extend({ checkout: z.enum(["hosted", "top-up"]) }) },
    async handler(request, reply) {
      const { id, checkout } = pgIdSchema
        .extend({ checkout: z.enum(["hosted", "top-up"]) })
        .parse(request.params);
      const confirm = request.method === "POST";
      const payment = await (checkout === "top-up" ? hostedPgTopUp : hostedPgPayment)(
        store.sql,
        id,
        confirm,
      );
      reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");
      if (confirm) return reply.redirect(payment.returnUrl, 303);
      // Chrome applies form-action to the 303 back to the portal, so allow the return origin.
      reply.header(
        "Content-Security-Policy",
        `default-src 'none'; form-action 'self' ${new URL(payment.returnUrl).origin}; frame-ancestors 'none'`,
      );
      return reply.type("text/html; charset=utf-8").send(`<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Simulated payment gateway</title>
<main><h1>Simulated payment gateway</h1>
<p>Confirm a test payment of ₹${(payment.amount / 100).toFixed(2)}.</p>
<form method="post" enctype="text/plain"><button>Confirm test payment</button></form></main></html>`);
    },
  });
  app.route({
    method: ["GET", "POST"],
    url: "/_sim/pg/digilocker/:id",
    schema: { params: pgIdSchema },
    async handler(request, reply) {
      const { id } = pgIdSchema.parse(request.params);
      const confirm = request.method === "POST";
      const returnUrl = await hostedPgKyc(store.sql, id, confirm);
      reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");
      if (confirm) return reply.redirect(returnUrl, 303);
      reply.header(
        "Content-Security-Policy",
        `default-src 'none'; form-action 'self' ${new URL(returnUrl).origin}; frame-ancestors 'none'`,
      );
      return reply.type("text/html; charset=utf-8").send(`<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Simulated DigiLocker</title>
<main><h1>Simulated DigiLocker</h1>
<form method="post" enctype="text/plain"><button>Complete test KYC</button></form></main></html>`);
    },
  });
  registerOnboardingRoutes(app, store.sql, config.SIM_ONBOARDING_HOSTED_ORIGIN);
  for (const [key, op] of Object.entries(coreOperations) as [CoreOperationId, CoreOperation][]) {
    if (isOnboardingOperation(key)) continue;
    app.route({
      method: op.method,
      url: op.path,
      ...(key === "correctKycProfile" && { bodyLimit: kycCorrectionBodyLimit }),
      schema: {
        ...(op.params && { params: op.params }),
        ...(op.query && { querystring: op.query }),
        ...(op.body && { body: op.body }),
        response: op.responses,
      },
      async handler(request, reply) {
        const params = (request.params as Record<string, string> | undefined) ?? {};
        if (op.path.startsWith("/v1/agents/:agentId/pg/"))
          reply.header("Cache-Control", "no-store");
        if (isPgTransferOperation(key))
          return runPgTransferOperation(
            store.sql,
            key,
            request,
            reply,
            config.SIM_PG_TRANSFER_CONFIG ?? defaultPgTransferConfig,
            hostedOrigin,
          );
        switch (key) {
          case "listRegistrations":
            reply.header("Cache-Control", "no-store");
            return registration.listRegistrations(store.sql, params.agentId!);
          case "getRegistrationStep":
            reply.header("Cache-Control", "no-store");
            return registration.getRegistrationStep(store.sql, params.agentId!, params.option!);
          case "submitRegistrationStep":
            reply.header("Cache-Control", "no-store");
            return registration.submitRegistrationStep(
              store.sql,
              params.agentId!,
              params.option!,
              request.body as RegistrationInput & { clientRef: string },
              request.headers["idempotency-key"],
            );
          case "listKycReviewChanges":
            reply.header("Cache-Control", "no-store");
            return reviews.listKycReviewChanges(store.sql, request.query as ChangesQuery);
          case "listKycReviews":
            reply.header("Cache-Control", "no-store");
            return reviews.listKycReviews(store.sql, request.query as KycReviewsQuery);
          case "getKycReview":
            reply.header("Cache-Control", "no-store");
            return reviews.getKycReview(store.sql, params.reviewId!);
          case "getKycReviewDocument":
            reply.header("Cache-Control", "no-store");
            try {
              return await reviews.getKycReviewDocument(
                store.sql,
                params.reviewId!,
                params.documentId!,
              );
            } catch (error) {
              if (error instanceof ApplicationError && error.status === 503)
                reply.header("Retry-After", "5");
              throw error;
            }
          case "classifyKycReviewDocument":
            return reviews.classifyKycReviewDocument(
              store.sql,
              params.reviewId!,
              params.documentId!,
              request.body as ClassifyKycReviewDocument,
              request.headers["idempotency-key"],
            );
          case "decideKycReview":
            return reviews.decideKycReview(
              store.sql,
              params.reviewId!,
              request.body as DecideKycReview,
              request.headers["idempotency-key"],
            );
          case "correctKycProfile":
            reply.header("Cache-Control", "no-store");
            return reviews.correctKycProfile(
              store.sql,
              params.reviewId!,
              request.body as CorrectKycProfile,
              request.headers["idempotency-key"],
            );
          case "listKycReviewReasons":
            return reviews.listKycReviewReasons(
              store.sql,
              request.query as KycReviewReasonsQuery | undefined,
            );
          case "createKycReviewReason":
            return reviews.createKycReviewReason(
              store.sql,
              request.body as CreateKycReviewReason,
              request.headers["idempotency-key"],
            );
          case "updateKycReviewReason":
            return reviews.updateKycReviewReason(
              store.sql,
              params.code!,
              request.body as UpdateKycReviewReason,
              request.headers["idempotency-key"],
            );
          case "retireKycReviewReason":
            return reviews.retireKycReviewReason(
              store.sql,
              params.code!,
              request.body as KycReviewReasonStateWrite,
              request.headers["idempotency-key"],
            );
          case "restoreKycReviewReason":
            return reviews.restoreKycReviewReason(
              store.sql,
              params.code!,
              request.body as KycReviewReasonStateWrite,
              request.headers["idempotency-key"],
            );
          case "getAgentKyc":
            return getAgentKyc(store.sql, params.agentId!);
          case "lookupAgent":
            reply.header("Cache-Control", "no-store");
            return reviews.lookupAgent(store.sql, request.body as AgentLookupRequest);
          case "getAgentKycRecord":
            return getAgentKycRecord(store.sql, params.agentId!);
          case "getAgentKycDocument":
            return getAgentKycDocument(store.sql, params.agentId!, params.documentId!);
          case "getPartnerKycRecord":
            return getPartnerKycRecord(store.sql, params.agentId!, params.partnerAgentId!);
          case "getPartnerKycDocument":
            return getPartnerKycDocument(
              store.sql,
              params.agentId!,
              params.partnerAgentId!,
              params.documentId!,
            );
          case "listPartnerKyc":
            return listPartnerKyc(store.sql, params.agentId!, request.query as PartnerKycQuery);
          case "startAgentKycOtp":
          case "resendAgentKycOtp":
          case "verifyAgentKycOtp":
          case "submitAgentKycBiometric": {
            const agentId = params.agentId!;
            const body = request.body as never;
            const run = {
              startAgentKycOtp: () => startAgentKyc(store.sql, agentId, body),
              resendAgentKycOtp: () => resendAgentKyc(store.sql, agentId, body),
              verifyAgentKycOtp: () => verifyAgentKyc(store.sql, agentId, body),
              submitAgentKycBiometric: () =>
                submitAgentKyc(store.sql, agentId, body as KycBiometric),
            }[key];
            try {
              return await run();
            } catch (error) {
              if (error instanceof KycRetryError)
                reply.header("Retry-After", String(error.retryAfter));
              else if (error instanceof ApplicationError && error.status === 503)
                reply.header("Retry-After", "5");
              throw error;
            }
          }
          case "listNetworkMembers":
            return network.listNetworkMembers(
              store.sql,
              params.agentId!,
              request.body as z.output<typeof networkMembersQuerySchema>,
            );
          case "lookupNetworkRecipient":
            return network.lookupNetworkRecipient(
              store.sql,
              params.agentId!,
              request.body as z.infer<typeof networkLookupSchema>,
            );
          case "quoteNetworkTransfer":
            return network.quoteNetworkTransfer(
              store.sql,
              params.agentId!,
              request.body as z.infer<typeof networkQuoteRequestSchema>,
            );
          case "createNetworkReversal":
          case "createNetworkTransfer": {
            const body = request.body as z.infer<typeof coreNetworkTransferSchema>;
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_NETWORK_TRANSFER_IDEMPOTENCY_KEY_MISMATCH" },
              );
            const result = await network.createNetworkTransfer(
              store.sql,
              params.agentId!,
              body,
              key === "createNetworkReversal",
            );
            return reply.code(result.replayed ? 200 : 201).send(result.transfer);
          }
          case "listNetworkTransfers":
            return network.listNetworkTransfers(
              store.sql,
              params.agentId!,
              request.query as NetworkHistoryQuery,
            );
          case "getNetworkTransfer":
            return network.getNetworkTransfer(store.sql, params.agentId!, params.id!);
          case "findNetworkTransfer":
            return network.findNetworkTransfer(store.sql, params.agentId!, params.clientRef!);
          case "getNetworkConsent":
            return network.getNetworkConsent(store.sql, params.agentId!);
          case "setNetworkReversalConsent":
          case "setNetworkConsent":
            return network.setNetworkConsent(
              store.sql,
              params.agentId!,
              request.body as z.infer<typeof networkConsentInputSchema>,
              key === "setNetworkReversalConsent",
            );
          case "lookupCmsEmployee":
            return lookupCmsEmployee(params.code!);
          case "quoteCmsDeposition":
            return quoteCmsDeposition(
              request.body as CmsDepositionQuoteRequest,
              config.SIM_CMS_DEPOSITION_CONFIG ?? defaultCmsDepositionConfig,
            );
          case "initiateCmsDeposition": {
            const body = request.body as CoreCmsDepositionRequest;
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                {
                  reason: "SIM_CMS_DEPOSITION_KEY_MISMATCH",
                },
              );
            const result = await initiateCmsDeposition(
              store.sql,
              params.agentId!,
              body,
              config.SIM_CMS_DEPOSITION_CONFIG ?? defaultCmsDepositionConfig,
            );
            return reply.code(result.replayed ? 200 : 201).send(result.deposition);
          }
          case "getCmsDeposition":
            return getCmsDeposition(store.sql, params.agentId!, params.id!);
          case "verifyCmsDeposition":
            return verifyCmsDeposition(
              store.sql,
              params.agentId!,
              params.id!,
              request.body as CmsDepositionVerify,
            );
          case "resendCmsDepositionOtp":
            return resendCmsDepositionOtp(
              store.sql,
              params.agentId!,
              params.id!,
              (request.body as { challengeId: string }).challengeId,
            );
          case "listCmsBillers":
            return listCmsBillers();
          case "fetchCmsReference":
            return fetchCmsReference(store.sql, params.agentId!, request.body as CmsFetchRequest);
          case "quoteCmsPayment":
            return quoteCmsPayment(store.sql, params.agentId!, request.body as CmsQuoteRequest);
          case "payCms": {
            const body = request.body as CoreCmsPay;
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_CMS_PAYMENT_IDEMPOTENCY_KEY_MISMATCH" },
              );
            const result = await payCms(store.sql, params.agentId!, body);
            return reply.code(result.replayed ? 200 : 201).send(result.payment);
          }
          case "listCmsPayments":
            return listCmsPayments(store.sql, params.agentId!, request.query as CmsHistoryQuery);
          case "getCmsPayment":
            return getCmsPayment(store.sql, params.agentId!, params.id!);
          case "findCmsPayment":
            return findCmsPayment(store.sql, params.agentId!, params.clientRef!);
          case "listInsuranceRenewals":
            return listInsuranceRenewals(params.agentId!, request.body as InsuranceRenewalQuery);
          case "listInsurancePartners":
            return listInsurancePartners();
          case "getInsuranceRenewalRedirect":
            return getInsuranceRenewalRedirect(params.agentId!, params.id!);
          case "fetchLicPolicy":
            return fetchLicPolicy(store.sql, params.agentId!, request.body as LicFetchRequest);
          case "quoteLicPremium":
            return quoteLicPremium(
              store.sql,
              params.agentId!,
              (request.body as { fetchRef: string }).fetchRef,
            );
          case "payLicPremium": {
            const body = request.body as CoreLicPay;
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_LIC_PAYMENT_IDEMPOTENCY_KEY_MISMATCH" },
              );
            const result = await payLicPremium(store.sql, params.agentId!, body);
            return reply.code(result.replayed ? 200 : 201).send(result.payment);
          }
          case "listLicPayments":
            return listLicPayments(store.sql, params.agentId!, request.query as LicHistoryQuery);
          case "getLicPayment":
            return getLicPayment(store.sql, params.agentId!, params.id!);
          case "findLicPayment":
            return findLicPayment(store.sql, params.agentId!, params.clientRef!);
          case "getPgConfig":
            return getPgConfig(config.SIM_PG_CONFIG);
          case "listPgBillers":
            return listPgBillers();
          case "fetchPgBill":
            return fetchPgBill(
              store.sql,
              params.agentId!,
              request.body as Parameters<typeof fetchPgBill>[2],
            );
          case "lookupPgBin":
            return lookupPgBin((request.body as { bin: string }).bin);
          case "quotePg":
            return quotePg(request.body as PgQuoteRequest, config.SIM_PG_CONFIG);
          case "createPgSession": {
            const body = request.body as CreatePgSession;
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_PG_SESSION_IDEMPOTENCY_KEY_MISMATCH" },
              );
            const result = await createPgSession(
              store.sql,
              params.agentId!,
              body,
              hostedOrigin,
              config.SIM_PG_CONFIG,
            );
            return reply.code(result.replayed ? 200 : 201).send(result.session);
          }
          case "getPgPayment":
            return getPgPayment(store.sql, params.agentId!, params.id!);
          case "findPgPayment":
            return findPgPayment(store.sql, params.agentId!, params.clientRef!);
          case "listPgPayments":
            return listPgPayments(store.sql, params.agentId!, request.query as PgHistoryQuery);
          case "listPgAccounts":
            return listPgAccounts(store.sql, params.agentId!);
          case "addPgAccount":
            return addPgAccount(store.sql, params.agentId!, request.body as PgAddAccount);
          case "verifyPgAccount":
            return verifyPgAccount(
              store.sql,
              params.agentId!,
              params.id!,
              (request.body as { otp: string }).otp,
            );
          case "setPgAccountStatus":
            return setPgAccountStatus(
              store.sql,
              params.agentId!,
              params.id!,
              (request.body as { status: "active" | "inactive" }).status,
            );
          case "lookupPgIfsc":
            return lookupPgIfsc(coreOperations[key].body.parse(request.body).ifsc);
          case "verifyPgBankAccount":
            return verifyPgBankAccount(
              store.sql,
              params.agentId!,
              coreOperations[key].body.parse(request.body),
            );
          case "lookupPgCustomer":
            return lookupPgCustomer(
              store.sql,
              params.agentId!,
              coreOperations[key].body.parse(request.body).mobile,
            );
          case "sendPgCustomerOtp":
            try {
              return await sendPgCustomerOtp(
                store.sql,
                params.agentId!,
                params.customerId!,
                coreOperations[key].body.parse(request.body),
              );
            } catch (error) {
              if (error instanceof ApplicationError && error.status === 429)
                reply.header("Retry-After", error.code === "PG_OTP_COOLDOWN" ? "30" : "600");
              throw error;
            }
          case "verifyPgCustomerOtp":
            return verifyPgCustomerOtp(
              store.sql,
              params.agentId!,
              params.customerId!,
              coreOperations[key].body.parse(request.body),
            );
          case "startPgCustomerKyc":
            return startPgCustomerKyc(
              store.sql,
              params.agentId!,
              params.customerId!,
              coreOperations[key].body.parse(request.body).returnUrl,
              hostedOrigin,
            );
          case "getPgCustomerKyc":
            return getPgCustomerKyc(store.sql, params.agentId!, params.customerId!);
          case "updatePgCustomerProfile":
            return updatePgCustomerProfile(
              store.sql,
              params.agentId!,
              params.customerId!,
              coreOperations[key].body.parse(request.body).email,
            );
          case "listPgCustomerAccounts":
            return listPgAccounts(store.sql, params.agentId!, params.customerId!);
          case "verifyPgCustomerBankAccount":
            return verifyPgBankAccount(
              store.sql,
              params.agentId!,
              coreOperations[key].body.parse(request.body),
              params.customerId!,
            );
          case "addPgCustomerAccount":
            return addPgAccount(
              store.sql,
              params.agentId!,
              coreOperations[key].body.parse(request.body),
              params.customerId!,
            );
          case "getPgWallet":
            return getPgWallet(store.sql, params.agentId!);
          case "quotePgSettlement":
            return quotePgSettlement(
              store.sql,
              params.agentId!,
              coreOperations[key].body.parse(request.body),
              config.SIM_PG_CONFIG,
            );
          case "createPgSettlement": {
            const body = coreOperations[key].body.parse(request.body);
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_PG_SETTLEMENT_IDEMPOTENCY_KEY_MISMATCH" },
              );
            const result = await createPgSettlement(
              store.sql,
              params.agentId!,
              body,
              config.SIM_PG_CONFIG,
            );
            return reply.code(result.replayed ? 200 : 201).send(result.settlement);
          }
          case "getPgStats":
            return getPgStats(
              store.sql,
              params.agentId!,
              coreOperations[key].query.parse(request.query).period,
              config.SIM_PG_CONFIG,
            );
          case "listPgReports":
            return listPgReports();
          case "getPgReport":
            return getPgReport(
              store.sql,
              params.agentId!,
              params.reportId!,
              coreOperations[key].query.parse(request.query),
            );
          case "exportPgReport":
            return exportPgReport(
              store.sql,
              params.agentId!,
              params.reportId!,
              coreOperations[key].query.parse(request.query),
            );
          case "getUpiLimits":
            return getUpiLimits(store.sql, params.agentId!);
          case "quoteUpi":
            return quoteUpi(store.sql, params.agentId!, request.body as UpiQuoteRequest);
          case "createUpiCollection": {
            const body = request.body as CreateUpiCollection;
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_UPI_COLLECTION_IDEMPOTENCY_KEY_MISMATCH" },
              );
            const result = await createUpiCollection(store.sql, params.agentId!, body);
            return reply.code(result.replayed ? 200 : 201).send(result.collection);
          }
          case "listUpiCollections":
            return listUpiCollections(
              store.sql,
              params.agentId!,
              request.query as UpiCollectionListQuery,
            );
          case "getUpiCollection":
            return getUpiCollection(store.sql, params.agentId!, params.id!);
          case "cancelUpiCollection":
            return cancelUpiCollection(store.sql, params.agentId!, params.id!);
          case "listSubAgentStates":
            return simulatorSubAgentStates;
          case "listSubAgents":
            return listSubAgents(store.sql, params.agentId!, request.query as SubAgentQuery);
          case "getSubAgent":
            return getSubAgent(store.sql, params.agentId!, params.subAgentId!);
          case "createSubAgent": {
            const body = request.body as CreateSubAgent;
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_SUBAGENT_CREATE_IDEMPOTENCY_KEY_MISMATCH" },
              );
            const result = await createSubAgent(store.sql, params.agentId!, body);
            return reply.code(result.replayed ? 200 : 201).send(result.subAgent);
          }
          case "setSubAgentStatus":
            return setSubAgentStatus(
              store.sql,
              params.agentId!,
              params.subAgentId!,
              request.body as SubAgentStatusInput,
            );
          case "updateSubAgentServices":
            return updateSubAgentServices(
              store.sql,
              params.agentId!,
              params.subAgentId!,
              request.body as SubAgentServicesInput,
            );
          case "listDeviceSubscriptions":
            return listDeviceSubscriptions(
              store.sql,
              params.agentId!,
              request.query as DeviceBookingQuery,
            );
          case "lookupDispatchRecipient":
            return lookupDispatchRecipient(
              store.sql,
              params.agentId!,
              (request.body as { mobile: string }).mobile,
            );
          case "dispatchDevices": {
            const { dispatch, replayed } = await dispatchDevices(
              store.sql,
              params.agentId!,
              request.body as CreateDeviceDispatch,
              request.headers["idempotency-key"],
            );
            return reply.code(replayed ? 200 : 201).send(dispatch);
          }
          case "listDeviceDispatches":
            return listDeviceDispatches(
              store.sql,
              params.agentId!,
              request.query as DeviceBookingQuery,
            );
          case "getDeviceDispatch":
            return getDeviceDispatch(store.sql, params.agentId!, params.id!);
          case "listDeviceCatalogue":
            return simulatorDeviceCatalogue;
          case "listDeviceBookings":
            return listDeviceBookings(
              store.sql,
              params.agentId!,
              request.query as DeviceBookingQuery,
            );
          case "getDeviceBooking":
            return getDeviceBooking(store.sql, params.agentId!, params.id!);
          case "createDeviceBooking": {
            const body = request.body as CreateDeviceBooking;
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_DEVICE_BOOKING_IDEMPOTENCY_KEY_MISMATCH" },
              );
            const result = await store.create({
              service: "devices",
              clientRef: body.clientRef,
              agentId: body.agentId.toLowerCase(),
              amount: body.total,
              deadline: body.deadline,
              details: body,
            });
            if ("unavailable" in result) {
              reply.header("Retry-After", "5");
              throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service unavailable", {
                reason: "SIM_DEVICE_BOOKING_UNAVAILABLE",
              });
            }
            if (result.latencyMs) await delay(result.latencyMs, request);
            const booking = await getDeviceBooking(store.sql, body.agentId, result.transaction.id);
            return reply.code(result.replayed ? 200 : 201).send(booking);
          }
          case "listRechargeOperators":
            return rechargeOperators(
              (request.query as z.infer<typeof rechargeOperatorsQuerySchema>).kind,
            );
          case "listRechargeCircles":
            return rechargeCircles;
          case "lookupRechargeNumber": {
            const lookup = lookupRecharge(
              (request.query as z.infer<typeof rechargeLookupQuerySchema>).number,
            );
            if (!lookup)
              throw new ApplicationError(404, "NOT_FOUND", "Operator not found", {
                reason: "SIM_RECHARGE_MOBILE_OPERATOR_LOOKUP_EMPTY",
              });
            return lookup;
          }
          case "listRechargePlans":
            return rechargePlans(request.query as z.infer<typeof rechargePlansQuerySchema>);
          case "listOttPlans":
            return ottPlans(request.query as z.infer<typeof ottPlansQuerySchema>);
          case "getDthCustomerInfo":
            return dthCustomerInfo(request.body as z.infer<typeof dthCustomerInfoRequestSchema>);
          case "listBbpsCategories":
            return bbpsCategories;
          case "listBbpsBillers":
            return listBbpsBillers(request.query as BbpsBillersQuery);
          case "quoteBbpsPayment":
            return quoteBbpsPayment(store.sql, request.body as BbpsCoreQuoteRequest);
          case "fetchBbpsBill":
            return fetchBbpsBill(store.sql, request.body as BbpsFetchRequest);
          case "getBbpsConsent":
            return getBbpsConsent(store.sql, params.agentId!);
          case "submitBbpsConsent":
            return submitBbpsConsent(store.sql, params.agentId!);
          case "listBbpsComplaintReasons":
            return listBbpsComplaintReasons();
          case "raiseBbpsComplaint":
            return reply
              .code(201)
              .send(
                await raiseBbpsComplaint(
                  store.sql,
                  params.agentId!,
                  request.body as z.infer<typeof bbpsRaiseComplaintRequestSchema>,
                ),
              );
          case "listBbpsComplaints":
            return listBbpsComplaints(
              store.sql,
              params.agentId!,
              request.query as z.output<typeof bbpsComplaintsQuerySchema>,
            );
          case "getDmtConfig":
            return config.SIM_DMT_CONFIG ?? defaultDmtConfig;
          case "listDmtBanks":
            return listDmtBanks();
          case "getDmtChunk":
            return getDmtChunk(store.sql, params.agentId!, params.clientRef!, params.chunkId!);
          case "getAepsLimits":
            return (config.SIM_AEPS_CONFIG ?? defaultAepsConfig).limits;
          case "startAepsIntent":
            return startAepsIntent(
              store.sql,
              params.agentId!,
              coreOperations[key].body.parse(request.body),
              config.SIM_AEPS_CONFIG,
            );
          case "proveAepsIntent":
            return proveAepsIntent(
              store.sql,
              params.agentId!,
              params.intentId!,
              coreOperations[key].body.parse(request.body),
              config.SIM_AEPS_CONFIG,
            );
          case "getDynamicQrLimits":
            return getDynamicQrLimits(store.sql, params.agentId!, config.SIM_DYNAMIC_QR_CONFIG);
          case "createDynamicQr": {
            const body = coreOperations[key].body.parse(request.body);
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_DYNAMIC_QR_IDEMPOTENCY_KEY_MISMATCH" },
              );
            const outcome = await createDynamicQr(
              store.sql,
              params.agentId!,
              body,
              config.SIM_DYNAMIC_QR_CONFIG,
            );
            return reply.code(outcome.replayed ? 200 : 201).send(outcome.collection);
          }
          case "getDynamicQr":
            return getDynamicQr(store.sql, params.agentId!, params.id!);
          case "listDynamicQr":
            return listDynamicQr(
              store.sql,
              params.agentId!,
              coreOperations[key].query.parse(request.query),
            );
          case "getDmtSender":
            return getSender(store.sql, params.mobile!);
          case "registerDmtSender":
            return reply
              .code(201)
              .send(
                await registerSender(
                  store.sql,
                  request.body as Parameters<typeof registerSender>[1],
                  config.SIM_DMT_CONFIG,
                ),
              );
          case "verifyDmtSender":
            return verifySender(
              store.sql,
              params.mobile!,
              request.body as Parameters<typeof verifySender>[2],
            );
          case "startDmtKycOtp":
            return startKycOtp(
              store.sql,
              params.mobile!,
              request.body as Parameters<typeof startKycOtp>[2],
            );
          case "verifyDmtKycOtp":
            return verifyKycOtp(
              store.sql,
              params.mobile!,
              request.body as Parameters<typeof verifyKycOtp>[2],
            );
          case "submitDmtKycBiometric":
            return submitKycBiometric(
              store.sql,
              params.mobile!,
              request.body as Parameters<typeof submitKycBiometric>[2],
            );
          case "listDmtBeneficiaries":
            return listBeneficiaries(store.sql, params.mobile!);
          case "addDmtBeneficiary":
            return reply
              .code(201)
              .send(
                await addBeneficiary(
                  store.sql,
                  params.mobile!,
                  request.body as Parameters<typeof addBeneficiary>[2],
                ),
              );
          case "deleteDmtBeneficiary":
            await deleteBeneficiary(store.sql, params.id!);
            return reply.code(204).send();
          case "lookupDmtIfsc":
            return lookupIfsc(params.ifsc!);
          case "quoteDmt":
            return createQuote(
              store.sql,
              request.body as Parameters<typeof createQuote>[1],
              config.SIM_DMT_CONFIG,
            );
          case "listSettlementAccounts":
            return listSettlementAccounts(
              store.sql,
              (request.query as { agentId: string }).agentId,
            );
          case "checkSettlementAccount":
            return checkSettlementAccount(
              store.sql,
              coreOperations.checkSettlementAccount.body.parse(request.body),
            );
          case "addManualSettlementAccount":
            return reply
              .code(201)
              .send(
                await addManualSettlementAccount(
                  store.sql,
                  coreOperations.addManualSettlementAccount.body.parse(request.body),
                ),
              );
          case "listSettlementBanks":
            return settlementDirectory.banks();
          case "listSettlementBankStates":
            return settlementDirectory.states(params.bankId!);
          case "listSettlementBankDistricts":
            return settlementDirectory.districts(params.bankId!, params.stateId!);
          case "listSettlementBankBranches":
            return settlementDirectory.branches(
              params.bankId!,
              params.stateId!,
              params.districtId!,
            );
          case "addSettlementAccount":
            return reply
              .code(201)
              .send(
                await addSettlementAccount(
                  store.sql,
                  request.body as Parameters<typeof addSettlementAccount>[1],
                  config.SETTLEMENT_PAYOUT_WAIT_HOURS,
                ),
              );
          case "deleteSettlementAccount":
            await deleteSettlementAccount(
              store.sql,
              (request.query as { agentId: string }).agentId,
              params.id!,
            );
            return reply.code(204).send();
          case "quoteSettlement":
            return quoteSettlement(
              store.sql,
              request.body as Parameters<typeof quoteSettlement>[1],
            );
          case "listAepsBanks":
            return aepsBanks;
          case "getAepsAuthentication":
            return getAepsAuthentication(store.sql, params.agentId!);
          case "authenticateAepsAgent":
            return authenticateAepsAgent(
              store.sql,
              params.agentId!,
              request.body as Parameters<typeof authenticateAepsAgent>[2],
            );
          case "getWallet":
            return store.getWallet(params.agentId!);
          case "getStatement":
            return store.statement(params.agentId!, request.query as StatementQuery);
          case "listRefunds":
            return listRefunds(
              store.sql,
              params.agentId!,
              request.query as z.output<typeof refundsQuerySchema>,
            );
          case "getRefund":
            return getRefund(store.sql, params.agentId!, params.id!);
          case "getCommissionPlan":
            return getCommissionPlan(params.agentId!);
          case "getCommissionEarnings":
            return getCommissionEarnings(
              store.sql,
              params.agentId!,
              request.query as CommissionEarningsQuery,
            );
          case "getTransaction":
            return store.lookup("id", params.id!);
          case "findTransaction":
            return store.lookup("client_ref", params.clientRef!);
          case "updateCreditRequest": {
            const body = coreOperations.updateCreditRequest.body.parse(request.body);
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_CREDIT_DECISION_IDEMPOTENCY_KEY_MISMATCH" },
              );
            await store.updateCredit(params.id!, body);
            return reply.code(204).send();
          }
          case "decideTransaction":
            return store.decide(params.id!, request.body as DecideTransaction);
          case "listTransactions":
            return store.list(request.query as z.output<typeof listTransactionsQuerySchema>);
          case "listTransactionChanges": {
            const q = request.query as ChangesQuery;
            return store.changes(q.after, q.limit);
          }
          case "createTransaction": {
            const body = request.body as CreateTransaction;
            if (request.headers["idempotency-key"] !== body.clientRef)
              throw new ApplicationError(
                422,
                "VALIDATION_ERROR",
                "Idempotency key must match clientRef",
                { reason: "SIM_TRANSACTION_CREATE_IDEMPOTENCY_KEY_MISMATCH" },
              );
            const result = await store.create(body);
            if ("unavailable" in result) {
              reply.header("Retry-After", "5");
              throw new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service unavailable", {
                reason: "SIM_TRANSACTION_CREATE_UNAVAILABLE",
              });
            }
            if (result.latencyMs) await delay(result.latencyMs, request);
            return reply.code(result.replayed ? 200 : 201).send(result.transaction);
          }
        }
      },
    });
  }
  app.post(
    simulatorControlPaths.scenarios,
    { schema: { body: scenarioRuleSchema, response: { 201: z.object({ id: z.number() }) } } },
    async (req, reply) => {
      const rule = scenarioRuleSchema.parse(req.body);
      const [r] =
        await store.sql`insert into scenario_rules (agent_id,service,scenario,remaining,pending_ms,latency_ms) values (${rule.agentId ?? null},${rule.service ?? null},${rule.scenario},${rule.remaining ?? null},${rule.pendingMs},${rule.latencyMs}) returning id`;
      return reply.code(201).send({ id: Number(r?.id) });
    },
  );
  app.delete(simulatorControlPaths.scenarios, async (_req, reply) => {
    await store.sql`delete from scenario_rules`;
    return reply.code(204).send();
  });
  app.post(simulatorControlPaths.wallets, { schema: { body: walletSeedSchema } }, async (req) => {
    const body = walletSeedSchema.parse(req.body);
    return store.seed(body.agentId, body.balance);
  });
  app.post(
    simulatorControlPaths.agentReportsSeed,
    { schema: { body: agentParamsSchema } },
    async (req, reply) => {
      if (!["local", "test"].includes(config.DEPLOY_ENV))
        throw new ApplicationError(404, "NOT_FOUND", "Not found", {
          reason: "SIM_REPORT_FIXTURE_SEED_ENVIRONMENT_DENIED",
        });
      const { agentId } = agentParamsSchema.parse(req.body);
      await seedAgentReports(store, agentId);
      return reply.code(204).send();
    },
  );
  app.post(
    simulatorControlPaths.fixturesReset,
    { schema: { body: fixturesResetSchema } },
    async (req, reply) => {
      if (!["local", "test"].includes(config.DEPLOY_ENV))
        throw new ApplicationError(404, "NOT_FOUND", "Not found", {
          reason: "SIM_FIXTURE_RESET_ENVIRONMENT_DENIED",
        });
      const { agentIds } = fixturesResetSchema.parse(req.body);
      const ids = store.sql.array(agentIds);
      await store.sql.begin(async (tx) => {
        await resetOnboarding(tx, agentIds);
        await reviews.resetKycReviews(tx, agentIds);
        await tx`delete from scenario_rules where agent_id = any(${ids}::uuid[])`;
        await tx`delete from upi_scenarios where agent_id = any(${ids}::uuid[])`;
        await tx`delete from upi_collections where agent_id = any(${ids}::uuid[])`;
        await tx`delete from pg_payments where agent_id = any(${ids}::uuid[])`;
        await tx`update pg_bank_verifications set account_id=null,expires_at=timestamptz 'epoch'
          where agent_id = any(${ids}::uuid[])`;
        await tx`delete from pg_accounts where agent_id = any(${ids}::uuid[])`;
        await tx`delete from lic_payments where agent_id = any(${ids}::uuid[])`;
        await tx`delete from lic_fetches where agent_id = any(${ids}::uuid[])`;
        await tx`delete from cms_payments where agent_id = any(${ids}::uuid[])`;
        await tx`delete from cms_fetches where agent_id = any(${ids}::uuid[])`;
        await tx`delete from network_quotes where sender_id = any(${ids}::uuid[])`;
        await tx`delete from network_transfers where sender_id = any(${ids}::uuid[]) or recipient_id = any(${ids}::uuid[])`;
        await tx`delete from network_consents where agent_id = any(${ids}::uuid[])`;
        // Holds of the pending rows deleted above would otherwise stay on the wallet.
        await tx`update wallets set held = 0, updated_at = now() where agent_id = any(${ids}::uuid[])`;
      });
      return reply.code(204).send();
    },
  );
  app.post(
    simulatorControlPaths.aepsAgentAuthReset,
    { schema: { body: aepsAgentAuthResetSchema } },
    async (req, reply) => {
      const { agentIds } = aepsAgentAuthResetSchema.parse(req.body);
      await store.sql`delete from aeps_agent_auth where agent_id = any(${store.sql.array(agentIds)}::uuid[])`;
      return reply.code(204).send();
    },
  );
  app.post(
    simulatorControlPaths.dmtVerificationReset,
    { schema: { body: dmtVerificationResetSchema } },
    async (req, reply) => {
      const { agentIds } = dmtVerificationResetSchema.parse(req.body);
      await store.sql`update dmt_transfers d set verification_used_at=now() from dmt_senders s
        where s.mobile=d.sender_mobile and s.agent_id = any(${store.sql.array(agentIds)}::uuid[])
        and d.kind='verify' and d.account_hash is not null and d.verification_used_at is null`;
      return reply.code(204).send();
    },
  );
  for (const [path, operation] of [
    [simulatorControlPaths.settlementAccountsBackdate, backdateSettlementAccounts],
    [simulatorControlPaths.settlementAccountsReset, resetSettlementAccounts],
  ] as const) {
    app.post(path, { schema: { body: settlementAccountControlSchema } }, async (req, reply) => {
      const { agentIds } = settlementAccountControlSchema.parse(req.body);
      await operation(store.sql, agentIds);
      return reply.code(204).send();
    });
  }
  const settlementDecision = z.strictObject({
    agentId: z.uuid(),
    decision: z.enum(["approve", "deny"]),
    remarks: z.string().trim().min(1).max(140).optional(),
  });
  app.post(
    simulatorControlPaths.settlementAccountDecision,
    { schema: { params: coreOperations.deleteSettlementAccount.params, body: settlementDecision } },
    (req) =>
      decideSettlementAccount(
        store.sql,
        coreOperations.deleteSettlementAccount.params.parse(req.params).id,
        settlementDecision.parse(req.body),
        config.SETTLEMENT_PAYOUT_WAIT_HOURS,
      ),
  );
  const dispatchBody = coreDeviceBookingParamsSchema.extend({
    status: z.enum(["dispatched", "delivered"]),
  });
  app.post(
    simulatorControlPaths.deviceDispatch,
    { schema: { body: dispatchBody } },
    async (req, reply) => {
      const { agentId, id, status } = dispatchBody.parse(req.body);
      await advanceDeviceDispatch(store.sql, agentId, id, status);
      return reply.code(204).send();
    },
  );
  app.post(
    simulatorControlPaths.kycState,
    { schema: { body: kycControlSchema } },
    async (req, reply) => {
      await setKycState(store.sql, kycControlSchema.parse(req.body));
      return reply.code(204).send();
    },
  );
  app.post(
    simulatorControlPaths.kycReviewSeed,
    { schema: { body: reviews.kycReviewSeedSchema } },
    async (req, reply) => {
      if (!["local", "test"].includes(config.DEPLOY_ENV))
        throw new ApplicationError(404, "NOT_FOUND", "Not found", {
          reason: "SIM_KYC_REVIEW_FIXTURE_SEED_ENVIRONMENT_DENIED",
        });
      await reviews.seedKycReviews(store.sql, reviews.kycReviewSeedSchema.parse(req.body));
      return reply.code(204).send();
    },
  );
  app.post(
    simulatorControlPaths.kycPartners,
    { schema: { body: partnerKycSeedSchema } },
    async (req, reply) => {
      await seedPartnerKyc(store.sql, partnerKycSeedSchema.parse(req.body).agentId);
      return reply.code(204).send();
    },
  );
  app.post(
    simulatorControlPaths.subAgentsSeed,
    { schema: { body: subAgentSeedSchema } },
    async (req, reply) => {
      const seed = subAgentSeedSchema.parse(req.body);
      await seedSubAgents(store.sql, seed);
      await seedDeviceSubscriptions(store.sql, seed.agentId);
      return reply.code(204).send();
    },
  );
  app.post(
    simulatorControlPaths.upiScenario,
    { schema: { body: upiScenarioControlSchema } },
    async (req, reply) => {
      await setUpiScenario(store.sql, upiScenarioControlSchema.parse(req.body));
      return reply.code(204).send();
    },
  );
  app.post(
    simulatorControlPaths.upiPay,
    { schema: { body: upiPayControlSchema } },
    async (req, reply) => {
      const { agentId, id } = upiPayControlSchema.parse(req.body);
      await payUpiCollection(store.sql, agentId.toLowerCase(), id);
      return reply.code(204).send();
    },
  );
  app.post(
    simulatorControlPaths.onboardingHostedMode,
    { schema: { body: onboardingHostedControlSchema } },
    async (req, reply) => {
      setOnboardingHostedMode(onboardingHostedControlSchema.parse(req.body));
      return reply.code(204).send();
    },
  );
  app.post(simulatorControlPaths.reset, async (_req, reply) => {
    resetOnboardingHostedMode();
    if (!["local", "test"].includes(config.DEPLOY_ENV))
      throw new ApplicationError(404, "NOT_FOUND", "Not found", {
        reason: "SIM_DATABASE_RESET_ENVIRONMENT_DENIED",
      });
    // Ordered deletes (the runtime role has no TRUNCATE); sequences keep counting so a stored
    // change-feed cursor never points past newer rows.
    await store.sql.begin(async (tx) => {
      await tx`delete from changes`;
      await tx`delete from aeps_agent_auth`;
      await tx`delete from settlement_quotes`;
      await tx`delete from settlement_verifications`;
      await tx`delete from settlement_accounts`;
      await tx`delete from dmt_transfers`;
      await tx`delete from dmt_quotes`;
      await tx`delete from dmt_beneficiaries`;
      await tx`delete from dmt_otp_requests`;
      await tx`delete from dmt_senders`;
      await tx`delete from bbps_fetches`;
      await tx`delete from bbps_quotes`;
      await tx`delete from device_bookings`;
      await resetOnboarding(tx);
      await tx`delete from kyc_review_changes`;
      await tx`delete from kyc_reviews`;
      await tx`delete from agent_kyc_sessions`;
      await tx`delete from agent_kyc`;
      await tx`delete from partner_kyc_items`;
      await tx`delete from network_transfers`;
      await tx`delete from network_quotes`;
      await tx`delete from network_consents`;
      await tx`delete from cms_payments`;
      await tx`delete from cms_fetches`;
      await tx`delete from lic_payments`;
      await tx`delete from lic_fetches`;
      await tx`delete from pg_bill_fetches`;
      await tx`delete from pg_payments`;
      await tx`update pg_bank_verifications set account_id=null,expires_at=timestamptz 'epoch'`;
      await tx`delete from pg_accounts`;
      await tx`delete from upi_collections`;
      await tx`delete from upi_scenarios`;
      await tx`delete from sub_agents`;
      await tx`delete from subagent_managers`;
      await tx`delete from ledger_entries`;
      await tx`delete from transactions`;
      await tx`delete from wallets`;
      await tx`delete from scenario_rules`;
    });
    return reply.code(204).send();
  });
  app.get("/healthz", async () => ({ status: "ok" }));
  app.get("/readyz", async () => {
    await store.sql`select 1`;
    return { status: "ok" };
  });
}
