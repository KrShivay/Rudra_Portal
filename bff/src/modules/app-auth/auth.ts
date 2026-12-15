import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { Redis } from "ioredis";
import { ApplicationError } from "../../platform/errors.js";
import { setRequestActor } from "../../platform/logger.js";
import type { AppAccess, AppRepository, AppSession } from "./repository.js";
import { hash, sessionExpired } from "./crypto.js";

declare module "fastify" {
  interface FastifyRequest {
    appSession: AppSession | null;
  }
}

const tokenPattern = /^Bearer\s+(app_[A-Za-z0-9_-]{43,})$/i;
export const accessKey = (token: string) => `app:access:${hash(token)}`;

export function createAppAuthGuard(
  redis: Pick<Redis, "get">,
  repository: Pick<AppRepository, "liveSession"> | undefined,
): preHandlerHookHandler {
  return async (request: FastifyRequest) => {
    const token = tokenPattern.exec(request.headers.authorization ?? "")?.[1];
    if (!token?.startsWith("app_")) throw sessionExpired();
    const raw = await redis.get(accessKey(token));
    if (!raw || !repository) throw sessionExpired();
    const access = JSON.parse(raw) as AppAccess;
    if (!(await repository.liveSession(access))) throw sessionExpired();
    request.appSession = access;
    setRequestActor("agent", access.agentId);
  };
}

export function rejectAppTokensOutsideApp(app: FastifyInstance) {
  app.addHook("onRequest", async (request) => {
    const path = request.url.split("?", 1)[0] ?? "";
    if (!path.startsWith("/app/") && /^Bearer\s+app_/i.test(request.headers.authorization ?? ""))
      throw new ApplicationError(401, "APP_TOKEN_WRONG_SURFACE", "APP_TOKEN_WRONG_SURFACE");
  });
}
