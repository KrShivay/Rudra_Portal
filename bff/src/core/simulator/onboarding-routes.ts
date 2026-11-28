import type { FastifyInstance } from "fastify";
import type { z } from "zod";
import { kycDocumentMaxBytes } from "../contract/kyc.js";
import {
  onboardingOperations,
  type OnboardingOperationId,
} from "../contract/onboarding-operations.js";
import type { CoreOperation } from "../contract/paths.js";
import { lookupIfsc } from "./bc.js";
import { KycRetryError } from "./kyc.js";
import * as checks from "./onboarding-checks.js";
import * as onboarding from "./onboarding.js";
import {
  changeApplication,
  createApplication,
  getApplication,
  type Sql,
  type State,
  type Tx,
  type WriteContext,
} from "./onboarding-store.js";

type Operations = typeof onboardingOperations;
type Handlers = {
  [K in OnboardingOperationId]: (
    params: Operations[K] extends { params: infer P extends z.ZodType }
      ? z.output<P>
      : Record<string, never>,
    body: Operations[K] extends { body: infer B extends z.ZodType } ? z.output<B> : undefined,
    context: WriteContext,
  ) => unknown;
};

export function registerOnboardingRoutes(app: FastifyInstance, sql: Sql) {
  const change =
    <K extends OnboardingOperationId, Body extends { clientRef: string; expectedVersion: number }>(
      id: K,
      mutate: (
        tx: Tx,
        state: State,
        body: Body,
      ) => ReturnType<Parameters<typeof changeApplication>[5]>,
    ) =>
    ({ applicationId }: { applicationId: string }, body: Body, context: WriteContext) =>
      changeApplication(sql, id, applicationId, body, context, (tx, state) =>
        mutate(tx, state, body),
      );

  const handlers: Handlers = {
    createOnboardingApplication: (_params, body, context) =>
      createApplication(sql, "createOnboardingApplication", body, context, () =>
        onboarding.newApplication(body),
      ),
    createRekycApplication: (_params, body, context) =>
      createApplication(sql, "createRekycApplication", body, context, (tx) =>
        onboarding.newRekyc(tx, body),
      ),
    getOnboardingApplication: ({ applicationId }) => getApplication(sql, applicationId),
    updateOnboardingSection: change(
      "updateOnboardingSection",
      (_tx, state, body: Parameters<typeof onboarding.updateSection>[1]) =>
        onboarding.updateSection(state, body),
    ),
    registerOnboardingDocument: change("registerOnboardingDocument", onboarding.registerDocument),
    checkOnboardingPan: change(
      "checkOnboardingPan",
      (_tx, state, body: Parameters<typeof checks.checkPan>[1]) => checks.checkPan(state, body),
    ),
    declareOnboardingPanName: change(
      "declareOnboardingPanName",
      (_tx, state, body: Parameters<typeof checks.declarePanName>[1]) =>
        checks.declarePanName(state, body),
    ),
    startOnboardingAadhaarOtp: change(
      "startOnboardingAadhaarOtp",
      (_tx, state, body: Parameters<typeof checks.startOtp>[1]) => checks.startOtp(state, body),
    ),
    resendOnboardingAadhaarOtp: change(
      "resendOnboardingAadhaarOtp",
      (_tx, state, body: Parameters<typeof checks.resendOtp>[1]) => checks.resendOtp(state, body),
    ),
    verifyOnboardingAadhaarOtp: change(
      "verifyOnboardingAadhaarOtp",
      (_tx, state, body: Parameters<typeof checks.verifyOtp>[1]) => checks.verifyOtp(state, body),
    ),
    startOnboardingWallet: change("startOnboardingWallet", checks.startWallet),
    getOnboardingWallet: ({ applicationId, attemptId }) =>
      checks.pollAttempt(sql, applicationId, attemptId, "wallet"),
    checkOnboardingGstin: change("checkOnboardingGstin", (_tx, state) =>
      onboarding.checkGstin(state),
    ),
    lookupOnboardingPincode: ({ pincode }) => checks.lookupPincode(pincode),
    lookupOnboardingIfsc: ({ ifsc }) => lookupIfsc(ifsc),
    startOnboardingBankCheck: change("startOnboardingBankCheck", checks.startBank),
    getOnboardingBankCheck: ({ applicationId, attemptId }) =>
      checks.pollAttempt(sql, applicationId, attemptId, "bankCheck"),
    acceptOnboardingBankMismatch: change("acceptOnboardingBankMismatch", checks.acceptBankMismatch),
    runOnboardingBankOcr: change(
      "runOnboardingBankOcr",
      (
        _tx,
        state,
        { documentId }: { clientRef: string; expectedVersion: number; documentId: string },
      ) => onboarding.bankOcr(state, documentId),
    ),
    consentOnboardingAgreement: change(
      "consentOnboardingAgreement",
      (
        _tx,
        state,
        { termsVersion }: { clientRef: string; expectedVersion: number; termsVersion: string },
      ) => onboarding.consentAgreement(state, termsVersion),
    ),
    generateOnboardingAgreement: change(
      "generateOnboardingAgreement",
      onboarding.generateAgreement,
    ),
    getOnboardingAgreement: ({ applicationId, documentId }) =>
      onboarding.getAgreement(sql, applicationId, documentId),
    startOnboardingEsign: change("startOnboardingEsign", checks.startEsign),
    getOnboardingEsign: ({ applicationId, attemptId }) =>
      checks.pollAttempt(sql, applicationId, attemptId, "esign"),
    submitOnboardingApplication: change("submitOnboardingApplication", onboarding.submit),
  };
  for (const [id, operation] of Object.entries(onboardingOperations) as [
    OnboardingOperationId,
    CoreOperation,
  ][]) {
    app.route({
      method: operation.method,
      url: operation.path,
      ...(id === "registerOnboardingDocument" && {
        bodyLimit: Math.ceil((kycDocumentMaxBytes * 4) / 3) + 1024,
      }),
      schema: {
        ...(operation.params && { params: operation.params }),
        ...(operation.body && { body: operation.body }),
        response: operation.responses,
      },
      async handler(request, reply) {
        reply.header("Cache-Control", "no-store");
        try {
          // Fastify validated params and body against this operation's schemas.
          const result = await handlers[id](request.params as never, request.body as never, {
            key: request.headers["idempotency-key"],
            requestId: request.headers["x-request-id"],
          });
          if (id === "createOnboardingApplication" || id === "createRekycApplication") {
            const { app: created, replayed } = result as { app: unknown; replayed: boolean };
            return await reply.code(replayed ? 200 : 201).send(created);
          }
          return result;
        } catch (error) {
          if (error instanceof KycRetryError) reply.header("Retry-After", error.retryAfter);
          throw error;
        }
      },
    });
  }
}
