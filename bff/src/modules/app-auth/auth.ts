import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { Redis } from "ioredis";
import { ApplicationError } from "../../platform/errors.js";
import { setRequestActor } from "../../platform/logger.js";
import { classifyRouteSurface } from "../../platform/surface.js";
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
    const authorization = request.headers.authorization;
    if (!authorization) throw sessionExpired("TOKEN_MISSING");
    const token = tokenPattern.exec(authorization)?.[1];
    if (!token?.startsWith("app_")) throw sessionExpired("TOKEN_MALFORMED");
    const raw = await redis.get(accessKey(token));
    if (!raw) {
      const replaced = await redis.get(`${accessKey(token)}:single_session_replaced`);
      if (replaced) {
        const access = JSON.parse(replaced) as AppAccess;
        throw new ApplicationError(
          401,
          "SESSION_REPLACED",
          "You were signed out because your account signed in on another device.",
          {
            reason: "APP_ACCESS_SINGLE_SESSION_REPLACED",
            session: { agentId: access.agentId, deviceId: access.deviceId },
          },
        );
      }
      throw sessionExpired("TOKEN_EXPIRED");
    }
    const access = JSON.parse(raw) as AppAccess;
    const { agentId, deviceId } = access;
    setRequestActor("agent", agentId, request, { deviceId });
    if (!repository)
      throw sessionExpired("APP_SESSION_REPOSITORY_UNAVAILABLE", { agentId, deviceId });
    const live = await repository.liveSession(access);
    if ("error" in live) throw live.error;
    request.appSession = access;
  };
}

export function rejectAppTokensOutsideApp(app: FastifyInstance) {
  app.addHook("onRequest", async (request) => {
    if (
      classifyRouteSurface(request.url) !== "app" &&
      /^Bearer\s+app_/i.test(request.headers.authorization ?? "")
    )
      throw new ApplicationError(401, "APP_TOKEN_WRONG_SURFACE", "APP_TOKEN_WRONG_SURFACE", {
        reason: "APP_AUTH_TOKEN_WRONG_SURFACE",
      });
  });
}
