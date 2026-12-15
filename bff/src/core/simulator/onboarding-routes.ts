import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { kycDocumentMaxBytes } from "../contract/kyc.js";
import { onboardingHostedOrigin } from "../contract/onboarding.js";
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

export function registerOnboardingRoutes(
  app: FastifyInstance,
  sql: Sql,
  hostedOrigin: string = onboardingHostedOrigin,
) {
  const hostedParams = z.object({
    kind: z.enum(["wallet", "esign"]),
    attemptId: z.uuid(),
  });
  const hostedQuery = z.object({
    outcome: z.enum(["success", "cancelled", "failed"]).default("success"),
  });
  app.route({
    method: ["GET", "POST"],
    url: "/_sim/onboarding/hosted/:kind/:attemptId",
    schema: { params: hostedParams, querystring: hostedQuery },
    async handler(request, reply) {
      const { kind, attemptId } = hostedParams.parse(request.params);
      const { outcome } = hostedQuery.parse(request.query);
      reply
        .header("Cache-Control", "no-store")
        .header("Referrer-Policy", "no-referrer")
        .header("X-Content-Type-Options", "nosniff")
        .header("X-Frame-Options", "DENY");
      if (request.method === "POST") {
        const result = await checks.completeHostedOnboardingAttempt(sql, kind, attemptId, outcome);
        if (result.returnUrl) {
          const target = new URL(result.returnUrl);
          target.searchParams.set("attemptId", attemptId);
          target.searchParams.set("outcome", result.status);
          return reply.redirect(target.href, 303);
        }
        return reply
          .type("text/html; charset=utf-8")
          .send(
            `<!doctype html><html lang="en"><meta charset="utf-8"><title>Done</title><main><p>Completed with status: ${result.status}</p></main></html>`,
          );
      }
      const attempt = await checks.readHostedOnboardingAttempt(sql, kind, attemptId);
      const returnOrigin = attempt.returnUrl ? new URL(attempt.returnUrl).origin : "";
      reply.header(
        "Content-Security-Policy",
        `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'${returnOrigin ? ` ${returnOrigin}` : ""}; frame-ancestors 'none'`,
      );
      const title =
        kind === "wallet" ? "Identity Wallet Verification" : "Electronic Agreement Signing";
      const subtitle =
        kind === "wallet"
          ? "Review your consent and complete identity verification to return automatically."
          : "Review the agreement summary and confirm your Aadhaar eSign to return automatically.";
      const primaryLabel = kind === "wallet" ? "Verify with Wallet" : "Sign Agreement";
      const baseAction = `/_sim/onboarding/hosted/${kind}/${attemptId}`;
      return reply.type("text/html; charset=utf-8").send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 24px 16px; background: #f6f8fa; color: #111827; }
  main { max-width: 440px; margin: 0 auto; background: #fff; border: 1px solid #d0d7de; border-radius: 12px; padding: 20px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { font-size: 14px; line-height: 1.5; color: #4b5563; margin: 0 0 16px; }
  .meta { font-size: 12px; color: #6b7280; margin-bottom: 16px; }
  form { margin: 0 0 10px; }
  button { width: 100%; padding: 12px 16px; border-radius: 8px; font-size: 15px; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
  .primary { background: #1d4ed8; color: #fff; }
  .secondary { background: #fff; color: #111827; border-color: #d1d5db; }
  .danger { background: #fff; color: #b91c1c; border-color: #fecaca; }
</style>
</head>
<body>
<main>
  <h1>${title}</h1>
  <p>${subtitle}</p>
  <div class="meta">Session: ${attemptId.slice(0, 8)}</div>
  <form method="post" action="${baseAction}?outcome=success" enctype="text/plain">
    <button type="submit" id="sim-complete" class="primary">${primaryLabel}</button>
  </form>
  <form method="post" action="${baseAction}?outcome=cancelled" enctype="text/plain">
    <button type="submit" id="sim-cancel" class="secondary">Cancel</button>
  </form>
  <form method="post" action="${baseAction}?outcome=failed" enctype="text/plain">
    <button type="submit" id="sim-fail" class="danger">Simulate failure</button>
  </form>
</main>
</body>
</html>`);
    },
  });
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
    startOnboardingWallet: change("startOnboardingWallet", (tx, state, body) =>
      checks.startWallet(tx, state, body, hostedOrigin),
    ),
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
    startOnboardingEsign: change("startOnboardingEsign", (tx, state, body) =>
      checks.startEsign(tx, state, body, hostedOrigin),
    ),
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
