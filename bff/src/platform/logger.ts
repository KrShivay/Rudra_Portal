import { AsyncLocalStorage } from "node:async_hooks";
import { LogController, type FastifyReply, type FastifyRequest } from "fastify";
import pino, { type DestinationStream } from "pino";
import { parseClientHeader } from "@rd/server-kit/client-header";
import type { Config } from "./config.js";
import { ConfigurationError } from "./config.js";
import { LogFile } from "@rd/server-kit/log-file";
import { onboardingContextHeaders } from "../modules/onboarding/device-context.js";
import { traceLogFields } from "./tracing.js";

export function startupDiagnostic(error: unknown): string {
  if (error instanceof ConfigurationError) return error.message;
  const fields = error !== null && typeof error === "object" ? error : {};
  return JSON.stringify({
    name: "name" in fields && typeof fields.name === "string" ? fields.name : "UnknownError",
    code:
      "code" in fields && (typeof fields.code === "string" || typeof fields.code === "number")
        ? fields.code
        : undefined,
  });
}

const redactionPaths = [
  ...[
    ...onboardingContextHeaders,
    "x-agent-geo",
    "X-Geo",
    "X-Agent-Geo",
    "x-integrity",
    "X-Integrity",
  ].flatMap((name) => [
    `['${name}']`,
    `headers['${name}']`,
    `*.headers['${name}']`,
    `*['${name}']`,
  ]),
  "geo",
  "location.geo",
  "record.geo",
  "latitude",
  "longitude",
  "*.latitude",
  "*.longitude",
  "context",
  "*.context",
  "*.body.context",
  "captureContext",
  "*.captureContext",
  "*.body.captureContext",
  "authorization",
  "cookie",
  "password",
  "pin",
  "tpin",
  "*.pin",
  "*.tpin",
  "currentPassword",
  "newPassword",
  "currentPin",
  "secret",
  "*.secret",
  "*.body.secret",
  "resetToken",
  "*.resetToken",
  "newPin",
  "newTpin",
  "proof",
  "pan",
  "*.pan",
  "agentPan",
  "*.agentPan",
  "dob",
  "panHmac",
  "dobHmac",
  "token",
  "*.token",
  "*.authorization",
  "*.cookie",
  "IDENTITY_PEPPER_V1",
  "IDENTITY_PEPPER_V2",
  "SESSION_PEPPER",
  "SESSION_PEPPER_V2",
  "DATA_KEY_V1",
  "DATA_KEY_V2",
  "DATABASE_URL",
  "REDIS_URL",
  "mobile",
  "mobileNumber",
  "agentMobile",
  "account",
  "accountNumber",
  "*.mobile",
  "*.mobileNumber",
  "*.agentMobile",
  "*.account",
  "*.accountNumber",
  "payload",
  "*.payload",
  "*.body.payload",
  "body.payload",
  "aadhaar",
  "pidData",
  "otp",
  "kycRef",
  "otpRef",
  "*.aadhaar",
  "*.pidData",
  "*.otp",
  "*.kycRef",
  "*.otpRef",
  "req.headers.authorization",
  "req.headers.cookie",
  "res.headers['set-cookie']",
  "err.query",
  "err.parameters",
  "err.detail",
  "err.args",
  "err.command",
  "err.where",
  "err.internal_query",
  "err.cause.args",
  "err.cause.command",
  "err.cause.query",
  "err.cause.parameters",
  "err.cause.detail",
];

export function createLogger(
  config: Pick<Config, "LOG_LEVEL" | "LOG_FILE" | "LOG_FILE_MAX_BYTES" | "LOG_FILE_KEEP">,
  destination?: DestinationStream,
) {
  const file =
    !destination && config.LOG_FILE
      ? new LogFile(config.LOG_FILE, config.LOG_FILE_MAX_BYTES, config.LOG_FILE_KEEP)
      : undefined;
  const logger = pino(
    {
      level: config.LOG_LEVEL,
      mixin: traceLogFields,
      redact: { paths: redactionPaths, censor: "[REDACTED]" },
      serializers: {
        // Deliberately omit URL/query, bodies and arbitrary headers.
        req: (req: { id: string; method: string }) => ({ id: req.id, method: req.method }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    },
    destination ?? file,
  );
  return Object.assign(logger, { closeLogFile: async () => file?.close() });
}

export type ActorKind = "agent" | "applicant" | "sales" | "anonymous";

type RequestContextState = {
  actorKind: ActorKind;
  actorId?: string;
  deviceId?: string;
  client?: string;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const contextStorage = new AsyncLocalStorage<RequestContextState>();
const contextStates = new WeakMap<FastifyRequest, RequestContextState>();

export function runWithRequestActor(request: FastifyRequest, done: () => void) {
  const state: RequestContextState = {
    actorKind: "anonymous",
    client: parseClientHeader(request.headers["x-client"]),
  };
  contextStates.set(request, state);
  contextStorage.run(state, done);
}

export function setRequestActor(
  kind: Exclude<ActorKind, "anonymous">,
  actorId: string,
  request?: FastifyRequest,
  options?: { deviceId?: string },
) {
  const state = request ? contextStates.get(request) : contextStorage.getStore();
  if (!state) return;
  state.actorKind = kind;
  if (uuidPattern.test(actorId)) state.actorId = actorId;
  if (options?.deviceId && uuidPattern.test(options.deviceId)) {
    state.deviceId = options.deviceId;
  }
}

function getRequestActor(request: FastifyRequest): {
  actorKind: ActorKind;
  actorId?: string;
  deviceId?: string;
} {
  const state = contextStates.get(request);
  return state
    ? { actorKind: state.actorKind, actorId: state.actorId, deviceId: state.deviceId }
    : { actorKind: "anonymous" };
}

function hasIdempotencyHeaderSchema(headersSchema: unknown): boolean {
  if (!headersSchema || typeof headersSchema !== "object") return false;
  if (
    "shape" in headersSchema &&
    headersSchema.shape &&
    typeof headersSchema.shape === "object" &&
    "idempotency-key" in headersSchema.shape
  ) {
    return true;
  }
  if (
    "properties" in headersSchema &&
    headersSchema.properties &&
    typeof headersSchema.properties === "object" &&
    "idempotency-key" in headersSchema.properties
  ) {
    return true;
  }
  return false;
}

function getRequestIdempotencyKey(request: FastifyRequest): string | undefined {
  if (!hasIdempotencyHeaderSchema(request.routeOptions.schema?.headers)) return undefined;
  const raw = request.headers["idempotency-key"];
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().toLowerCase();
  return uuidPattern.test(trimmed) ? trimmed : undefined;
}

export function getRequestClient(request?: FastifyRequest): string | undefined {
  return request ? contextStates.get(request)?.client : contextStorage.getStore()?.client;
}

class RequestLogController extends LogController {
  override requestCompleted(
    error: Error | null | undefined,
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    if (this.isLogDisabled(request)) return;
    const { actorKind, actorId, deviceId } = getRequestActor(request);
    const agentId = actorKind === "agent" ? actorId : undefined;
    const idempotencyKey = getRequestIdempotencyKey(request);
    const client = getRequestClient(request) ?? parseClientHeader(request.headers["x-client"]);
    const fields = {
      res: reply,
      method: request.method,
      route: request.routeOptions.url ?? "unmatched",
      status: reply.statusCode,
      ms: Math.round(reply.elapsedTime * 100) / 100,
      responseTime: reply.elapsedTime,
      actorKind,
      ...(actorId ? { actorId } : {}),
      ...(agentId ? { agentId } : {}),
      ...(deviceId ? { deviceId } : {}),
      ...(idempotencyKey ? { idempotencyKey } : {}),
      ...(client ? { client } : {}),
      requestId: request.id,
    };
    if (error) {
      reply.log.error({ ...fields, err: error }, "request errored");
    } else {
      reply.log.info(fields, "request completed");
    }
  }

  override routeNotFound(request: FastifyRequest) {
    if (this.isLogDisabled(request)) return;
    const { actorKind, actorId, deviceId } = getRequestActor(request);
    const agentId = actorKind === "agent" ? actorId : undefined;
    const client = getRequestClient(request) ?? parseClientHeader(request.headers["x-client"]);
    request.log.info(
      {
        method: request.method,
        route: "unmatched",
        actorKind,
        ...(actorId ? { actorId } : {}),
        ...(agentId ? { agentId } : {}),
        ...(deviceId ? { deviceId } : {}),
        ...(client ? { client } : {}),
        requestId: request.id,
      },
      "Route not found",
    );
  }
}

export function createRequestLogController() {
  return new RequestLogController();
}
