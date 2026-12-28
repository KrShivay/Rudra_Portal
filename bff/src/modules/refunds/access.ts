import type { FastifyRequest } from "fastify";
import {
  CoreOutcomeUnknownError,
  CoreProblemError,
  CoreUnavailableError,
} from "../../core/contract/client.js";
import { paymentServiceCodes } from "../../core/contract/schemas.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { resolveCurrentFor, type createFactorService } from "../auth/factors.js";

export type ReportFactors = Pick<ReturnType<typeof createFactorService>, "current"> &
  Partial<Pick<ReturnType<typeof createFactorService>, "currentFor">>;
export const reportErrors = {
  401: problemSchema,
  403: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
export const reportUnavailable = (reason: string) =>
  new ApplicationError(503, "SERVICE_UNAVAILABLE", "Service unavailable", { reason });

export async function requireReportAccess(request: FastifyRequest, factors: ReportFactors) {
  const currentFor = resolveCurrentFor(factors.current, factors.currentFor);
  const { session, profile } = await currentFor(request, true);
  const services = paymentServiceCodes.filter((code) =>
    profile.entitlements.some(({ serviceCode, enabled }) => enabled && serviceCode === code),
  );
  // Includes services switched off since: earlier records stay readable.
  const pastServices = paymentServiceCodes.filter((code) =>
    profile.entitlements.some(({ serviceCode }) => serviceCode === code),
  );
  const traceparent = request.headers.traceparent;
  return {
    agentId: session.agentId,
    services,
    pastServices,
    context: { requestId: request.id, ...(typeof traceparent === "string" ? { traceparent } : {}) },
  };
}

export async function readCoreReport<T>(read: () => Promise<T>, missing?: string): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (missing && error instanceof CoreProblemError && error.status === 404)
      throw new ApplicationError(404, "NOT_FOUND", missing, {
        reason: "REFUNDS_CORE_REPORT_RECORD_MISSING",
      });
    if (error instanceof CoreProblemError && error.status === 422)
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid report filters or cursor", {
        reason: "REFUNDS_CORE_FILTER_OR_CURSOR_REJECTED",
      });
    if (
      error instanceof CoreUnavailableError ||
      error instanceof CoreOutcomeUnknownError ||
      error instanceof CoreProblemError
    )
      throw reportUnavailable("REFUND_REPORT_SOURCE_UNAVAILABLE");
    throw error;
  }
}
