import { LogController, type FastifyReply, type FastifyRequest } from "fastify";
import pino, { type DestinationStream } from "pino";
import { parseClientHeader } from "@rd/server-kit/client-header";
import type { Config } from "./config.js";
import { ConfigurationError } from "./config.js";
import { LogFile } from "@rd/server-kit/log-file";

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
  "captureContext",
  "*.captureContext",
  "*.body.captureContext",
  "authorization",
  "cookie",
  "password",
  "currentPassword",
  "newPassword",
  "pan",
  "*.pan",
  "agentPan",
  "*.agentPan",
  "dob",
  "panHmac",
  "dobHmac",
  "aadhaar",
  "otp",
  "*.aadhaar",
  "*.otp",
  "token",
  "*.token",
  "*.authorization",
  "*.cookie",
  "IDENTITY_PEPPER_V1",
  "IDENTITY_PEPPER_V2",
  "DATA_KEY_V1",
  "DATA_KEY_V2",
  "ADMIN_SESSION_PEPPER",
  "ADMIN_BOOTSTRAP_TOKEN",
  "temporaryPassword",
  "passwordHash",
  "pinHash",
  "tpinHash",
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

type ActorKind = "staff" | "anonymous";

function getRequestActor(request: FastifyRequest): { actorKind: ActorKind; actorId?: string } {
  return request.staff
    ? { actorKind: "staff", actorId: request.staff.user.id }
    : { actorKind: "anonymous" };
}

class RequestLogController extends LogController {
  override requestCompleted(
    error: Error | null | undefined,
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    if (this.isLogDisabled(request)) return;
    const { actorKind, actorId } = getRequestActor(request);
    const client = parseClientHeader(request.headers["x-client"]);
    const fields = {
      res: reply,
      method: request.method,
      route: request.routeOptions.url ?? "unmatched",
      status: reply.statusCode,
      ms: Math.round(reply.elapsedTime * 100) / 100,
      responseTime: reply.elapsedTime,
      actorKind,
      ...(actorId ? { actorId } : {}),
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
    const { actorKind, actorId } = getRequestActor(request);
    const client = parseClientHeader(request.headers["x-client"]);
    request.log.info(
      {
        method: request.method,
        route: "unmatched",
        actorKind,
        ...(actorId ? { actorId } : {}),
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
