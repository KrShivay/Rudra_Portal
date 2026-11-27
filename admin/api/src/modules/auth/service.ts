import type { FastifyRequest } from "fastify";
import type { Role } from "../../platform/audit.js";
import { auditContext } from "../../platform/audit.js";
import { ApplicationError } from "../../platform/errors.js";
import { createSessionStore, sessionCookie, type Session } from "../../platform/session.js";
import { hasKycAccess, staffProfile, type grantSchema } from "../../platform/schemas.js";
import type { createAuthRepository } from "./repository.js";
import type { z } from "zod";

type Staff = z.infer<typeof staffProfile>;
declare module "fastify" {
  interface FastifyRequest {
    staff: { user: Staff; session: Session } | null;
  }
}

const unauthenticated = () => new ApplicationError(401, "UNAUTHENTICATED", "Sign-in required");
const verifyResult = (
  result: Awaited<ReturnType<ReturnType<typeof createAuthRepository>["authenticate"]>>,
) => {
  switch (result.reason) {
    case "INVALID_CREDENTIALS":
      throw new ApplicationError(401, "INVALID_CREDENTIALS", "Invalid credentials");
    case "TEMPORARY_PASSWORD_EXPIRED":
      throw new ApplicationError(
        401,
        "TEMPORARY_PASSWORD_EXPIRED",
        "Temporary password expired. Ask support to reissue it.",
      );
    case "FORBIDDEN":
      throw new ApplicationError(403, "FORBIDDEN", "Access forbidden");
    case "ACCOUNT_LOCKED":
      throw new ApplicationError(423, "ACCOUNT_LOCKED", "Account locked");
    case "UNAUTHENTICATED":
      throw unauthenticated();
    case "WEAK_PASSWORD":
      throw new ApplicationError(422, "WEAK_PASSWORD", "Choose a less predictable password.", [
        "newPassword",
      ]);
    default:
      return result.user;
  }
};

export function createAuthService(
  repository: ReturnType<typeof createAuthRepository>,
  sessions: ReturnType<typeof createSessionStore>,
  kycOrigin?: string,
) {
  const fromKyc = (request: FastifyRequest) =>
    Boolean(kycOrigin && request.headers.origin === kycOrigin);

  async function authenticateRequest(request: FastifyRequest) {
    const session = await sessions.read(request.cookies[sessionCookie]);
    if (!session) throw unauthenticated();
    const user = await repository.findUser(session.userId);
    if (!user || user.disabledAt || user.generation !== session.generation) throw unauthenticated();
    if (fromKyc(request) && !hasKycAccess(user))
      throw new ApplicationError(403, "FORBIDDEN", "Access forbidden");
    request.staff = {
      user: staffProfile.parse({ ...user, grants: user.grants?.length ? user.grants : undefined }),
      session,
    };
  }

  function requireAccess(allowed: (user: Staff) => boolean) {
    return async (request: FastifyRequest) => {
      await authenticateRequest(request);
      const { user } = request.staff!;
      if (user.mustChange)
        throw new ApplicationError(403, "PASSWORD_CHANGE_REQUIRED", "Change your password first");
      if (!allowed(user)) throw new ApplicationError(403, "FORBIDDEN", "Access forbidden");
      if (request.validationError) throw request.validationError;
    };
  }

  return {
    async requireStaff(request: FastifyRequest) {
      await authenticateRequest(request);
      if (request.validationError) throw request.validationError;
    },
    requireRole(...roles: Role[]) {
      return requireAccess((user) => roles.includes(user.role));
    },
    requireGrant(grant: z.infer<typeof grantSchema>, ...roles: Role[]) {
      return requireAccess(
        (user) =>
          Boolean(user.grants?.includes(grant)) && (!roles.length || roles.includes(user.role)),
      );
    },
    async login(request: FastifyRequest, email: string, password: string) {
      const user = verifyResult(
        await repository.authenticate(auditContext(request), password, {
          email,
          kycOrigin: fromKyc(request),
        }),
      );
      const id = await sessions.login(request.cookies[sessionCookie], user.id, user.generation);
      if (!id) throw unauthenticated();
      return { id, user: staffProfile.parse(user) };
    },
    async logout(request: FastifyRequest) {
      const { user } = request.staff!;
      await repository.auditLogout(auditContext(request, user), user.id);
      await sessions.revoke(request.cookies[sessionCookie]);
    },
    async changePassword(request: FastifyRequest, currentPassword: string, newPassword: string) {
      const { user, session } = request.staff!;
      const updated = verifyResult(
        await repository.authenticate(auditContext(request, user), currentPassword, {
          session,
          newPassword,
        }),
      );
      const id = await sessions.rotate(
        request.cookies[sessionCookie]!,
        session,
        updated.generation,
      );
      if (!id) throw unauthenticated();
      return { id, user: staffProfile.parse(updated) };
    },
  };
}
