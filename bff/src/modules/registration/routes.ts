import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
  type CoreClient,
} from "../../core/contract/client.js";
import { registrationFieldErrors } from "../../core/contract/registration-fields.js";
import {
  redirectSchema,
  registrationInputSchema,
  registrationListSchema,
  registrationOption,
  registrationStepSchema,
} from "../../core/contract/registration.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { userMessage } from "../../platform/messages/index.js";
import { normalizeIdempotencyKey } from "../../platform/idempotency.js";
import { type createFactorService } from "../auth/factors.js";
import type { AuditWriter } from "../auth/service.js";
import {
  createCoreCaller,
  idempotencyHeadersSchema,
  requestContext,
  routeErrors,
} from "../bill-collect/routes.js";

const coreCall = createCoreCaller(
  new Map([
    ["REGISTRATION_NOT_FOUND", "Registration option unavailable"],
    ["REGISTRATION_STEP_STALE", "Registration step changed"],
    ["REGISTRATION_RETRY_REFUSED", "Registration cannot be retried"],
    ["REGISTRATION_OTP_COOLDOWN", "Wait before resending"],
    ["REGISTRATION_OTP_EXPIRED", "Registration OTP expired"],
    ["REGISTRATION_OTP_INVALID", "Incorrect registration OTP"],
    ["REGISTRATION_INPUT_INVALID", "Invalid registration input"],
  ]),
);

type RegistrationCore = Pick<
  CoreClient,
  "listRegistrations" | "getRegistrationStep" | "submitRegistrationStep"
>;
const params = z.object({ option: registrationOption });
const errors = { ...routeErrors, 400: problemSchema };

function surfaceRedirect(value: unknown, appSurface: boolean) {
  const parsed = redirectSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const route = parsed.data.target.replace(/^rd:\/\//, "/");
  return { ...parsed.data, target: appSurface ? `rd://${route.slice(1)}` : route };
}

export function createRegistrationBootstrap(core: Pick<RegistrationCore, "listRegistrations">) {
  return async (request: FastifyRequest, agentId: string, appSurface: boolean) => {
    // A Core outage must not invalidate an otherwise active session.
    if (!core.listRegistrations) return undefined;
    try {
      const result = await core.listRegistrations(agentId, requestContext(request));
      return surfaceRedirect(result.redirect, appSurface);
    } catch (error) {
      if (
        error instanceof CoreUnavailableError ||
        error instanceof CoreOutcomeUnknownError ||
        error instanceof CoreProblemError
      )
        return undefined;
      throw error;
    }
  };
}

export async function registerRegistrationRoutes(
  app: FastifyInstance,
  core: RegistrationCore,
  factors: Pick<ReturnType<typeof createFactorService>, "currentFor">,
  audit: AuditWriter,
  appSurface: boolean,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const agents = new WeakMap<FastifyRequest, string>();
  api.addHook("preValidation", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const { session } = await factors.currentFor(request, true, true);
    agents.set(request, session.agentId);
    if (request.method === "POST") {
      await audit({
        actorId: session.agentId,
        ip: request.ip,
        requestId: request.id,
        action: "registration.step.submit",
      });
    }
  });

  const translations = (code: string) => ({
    en: userMessage(code, "en"),
    hi: userMessage(code, "hi"),
  });
  const present = <T extends { redirect?: unknown }>(result: T) => ({
    ...result,
    redirect: surfaceRedirect(result.redirect, appSurface),
  });

  const presentStep = (step: Awaited<ReturnType<RegistrationCore["getRegistrationStep"]>>) => {
    if (step.kind === "info") return present({ ...step, message: translations(step.messageCode) });
    if (step.kind === "done" && step.reasonCode)
      return present({ ...step, message: translations(step.reasonCode) });
    return present(step);
  };

  api.get(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      schema: {
        operationId: "listRegistrations",
        response: { 200: registrationListSchema, ...errors },
      },
    },
    async (r) => {
      const result = await coreCall(() =>
        core.listRegistrations(agents.get(r)!, requestContext(r)),
      );
      return present({
        ...result,
        items: result.items.map((item) => ({
          ...item,
          title: item.title ?? translations(item.titleCode),
        })),
      });
    },
  );

  api.get(
    "/:option",
    {
      schema: {
        operationId: "getRegistrationStep",
        params,
        response: { 200: registrationStepSchema, ...errors },
      },
    },
    async (r) =>
      presentStep(
        await coreCall(() =>
          core.getRegistrationStep(agents.get(r)!, r.params.option, requestContext(r)),
        ),
      ),
  );

  api.post(
    "/:option",
    {
      bodyLimit: 256 * 1024,
      schema: {
        operationId: "submitRegistrationStep",
        params,
        headers: idempotencyHeadersSchema,
        body: registrationInputSchema,
        response: { 200: registrationStepSchema, ...errors },
      },
    },
    async (r) => {
      const agentId = agents.get(r)!;
      const { option } = r.params;
      const context = requestContext(r);
      const step = await coreCall(() => core.getRegistrationStep(agentId, option, context));
      if (step.kind === "form" && step.stepId === r.body.stepId) {
        const fieldErrors = registrationFieldErrors(step, r.body.payload, new Date().toISOString());
        if (Object.keys(fieldErrors).length)
          throw new ApplicationError(
            400,
            "REGISTRATION_FORM_INVALID",
            "Check the registration fields",
            {
              reason: "BFF_REGISTRATION_FORM_FIELDS_INVALID",
              fieldErrorCodes: fieldErrors,
            },
          );
      }
      // Core resolves old step IDs after checking the idempotency record.
      return presentStep(
        await coreCall(() =>
          core.submitRegistrationStep(
            agentId,
            option,
            r.body,
            normalizeIdempotencyKey(r.headers["idempotency-key"]),
            context,
          ),
        ),
      );
    },
  );
}
