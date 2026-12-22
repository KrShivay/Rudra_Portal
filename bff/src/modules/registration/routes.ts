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
  unsupportedRegistrationFieldTypes,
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

const REGISTRATION_BOOTSTRAP_DEADLINE_MS = 800;

export function createRegistrationBootstrap(
  core: Pick<RegistrationCore, "listRegistrations">,
  deadlineMs = REGISTRATION_BOOTSTRAP_DEADLINE_MS,
) {
  return async (request: FastifyRequest, agentId: string, appSurface: boolean) => {
    // A Core outage or slow read must not invalidate or delay an otherwise active session.
    if (!core.listRegistrations) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new DOMException("Timeout", "TimeoutError")),
      deadlineMs,
    );
    const timedOut = new Promise<undefined>((resolve) => {
      controller.signal.addEventListener("abort", () => resolve(undefined), { once: true });
    });
    try {
      const result = await Promise.race([
        core.listRegistrations(agentId, { ...requestContext(request), signal: controller.signal }),
        timedOut,
      ]);
      return result ? surfaceRedirect(result.redirect, appSurface) : undefined;
    } catch (error) {
      if (
        controller.signal.aborted ||
        error instanceof CoreUnavailableError ||
        error instanceof CoreOutcomeUnknownError ||
        error instanceof CoreProblemError
      )
        return undefined;
      throw error;
    } finally {
      clearTimeout(timer);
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

  const loggedUnsupported = new Set<string>();
  const assertSupportedStep = (
    request: FastifyRequest,
    option: string,
    step: Awaited<ReturnType<RegistrationCore["getRegistrationStep"]>>,
  ) => {
    if (step.kind !== "form") return;
    const unsupported = unsupportedRegistrationFieldTypes(step.fields);
    if (!unsupported.length) return;
    if (!loggedUnsupported.has(option)) {
      loggedUnsupported.add(option);
      request.log.warn(
        { option, types: unsupported },
        "Skipping registration option with unsupported field types",
      );
    }
    throw new ApplicationError(404, "REGISTRATION_NOT_FOUND", "Registration option unavailable", {
      reason: "BFF_REGISTRATION_OPTION_UNSUPPORTED",
    });
  };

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
      const items = result.items
        .filter((item) => !loggedUnsupported.has(item.option))
        .map((item) => ({
          ...item,
          title: item.title ?? translations(item.titleCode),
        }));
      const redirect =
        result.redirect &&
        loggedUnsupported.has(result.redirect.target.replace(/^(?:\/|rd:\/\/)registration\//, ""))
          ? undefined
          : result.redirect;
      return present({ ...result, items, redirect });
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
    async (r) => {
      const step = await coreCall(() =>
        core.getRegistrationStep(agents.get(r)!, r.params.option, requestContext(r)),
      );
      assertSupportedStep(r, r.params.option, step);
      return presentStep(step);
    },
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
      let step: Awaited<ReturnType<RegistrationCore["getRegistrationStep"]>> | undefined;
      try {
        step = await core.getRegistrationStep(agentId, option, context);
      } catch (error) {
        if (!(error instanceof CoreUnavailableError || error instanceof CoreOutcomeUnknownError)) {
          await coreCall(() => Promise.reject(error));
        }
      }
      if (step?.kind === "form") {
        assertSupportedStep(r, option, step);
        if (step.stepId === r.body.stepId) {
          const fieldErrors = registrationFieldErrors(
            step,
            r.body.payload,
            new Date().toISOString(),
          );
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
      }
      // Core resolves old step IDs and idempotency replays even when the step read is unavailable.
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
