import {
  hasPermission,
  mergePermissionGrants,
  permissionsForGrants,
  permissionsForRole,
  type EffectivePermission,
} from "@rd/server-kit/permissions";
import type { FastifyRequest } from "fastify";
import { auditContext } from "../../platform/audit.js";
import { ApplicationError } from "../../platform/errors.js";
import { createSessionStore, sessionCookie, type Session } from "../../platform/session.js";
import { hasKycAccess, staffProfile } from "../../platform/schemas.js";
import type { createAuthRepository } from "./repository.js";
import type { z } from "zod";

type Staff = z.infer<typeof staffProfile>;
declare module "fastify" {
  interface FastifyRequest {
    staff: { user: Staff; session: Session } | null;
  }
}

function effectivePermissions(user: Staff): readonly EffectivePermission[] {
  if (user.permissions !== undefined) return user.permissions;
  const grantEntries: EffectivePermission[] = permissionsForGrants(user.grants, user.role);
  return mergePermissionGrants([...permissionsForRole(user.role), ...grantEntries]);
}

const unauthenticated = (reason: string) =>
  new ApplicationError(401, "UNAUTHENTICATED", "Sign-in required", undefined, { reason });
const verifyResult = (
  result: Awaited<ReturnType<ReturnType<typeof createAuthRepository>["authenticate"]>>,
) => {
  if (!("reason" in result) || !result.reason) return result.user!;
  switch (result.reason) {
    case "INVALID_CREDENTIALS":
      throw new ApplicationError(401, "INVALID_CREDENTIALS", "Invalid credentials", undefined, {
        reason: "STAFF_CREDENTIAL_VERIFICATION_FAILED",
      });
    case "TEMPORARY_PASSWORD_EXPIRED":
      throw new ApplicationError(
        401,
        "TEMPORARY_PASSWORD_EXPIRED",
        "Temporary password expired. Ask support to reissue it.",
        undefined,
        { reason: "STAFF_TEMPORARY_PASSWORD_DEADLINE_PASSED" },
      );
    case "FORBIDDEN":
      throw new ApplicationError(403, "FORBIDDEN", "Access forbidden", undefined, {
        reason: "STAFF_CREDENTIAL_POLICY_ACCESS_DENIED",
      });
    case "ACCOUNT_LOCKED":
      throw new ApplicationError(423, "ACCOUNT_LOCKED", "Account locked", undefined, {
        reason: "STAFF_CREDENTIAL_ACCOUNT_LOCK_ACTIVE",
      });
    case "UNAUTHENTICATED":
      throw unauthenticated("STAFF_AUTHENTICATION_STATE_MISSING");
    case "WEAK_PASSWORD":
      throw new ApplicationError(
        422,
        "WEAK_PASSWORD",
        "Choose a less predictable password.",
        ["newPassword"],
        { reason: "STAFF_PASSWORD_CHANGE_PREDICTABILITY_CHECK_FAILED" },
      );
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
    if (!session) throw unauthenticated("STAFF_SESSION_MISSING");
    const user = await repository.findUser(session.userId);
    if (!user || user.disabledAt || user.generation !== session.generation)
      throw unauthenticated("STAFF_SESSION_IDENTITY_CHANGED");
    if (fromKyc(request) && !hasKycAccess(user))
      throw new ApplicationError(403, "FORBIDDEN", "Access forbidden", undefined, {
        reason: "STAFF_KYC_SESSION_ACCESS_GRANT_MISSING",
      });
    request.staff = {
      user: staffProfile.parse({ ...user, grants: user.grants?.length ? user.grants : undefined }),
      session,
    };
  }

  function requireAccess(allowed: (user: Staff, request: FastifyRequest) => boolean) {
    return async (request: FastifyRequest) => {
      await authenticateRequest(request);
      const { user } = request.staff!;
      if (user.mustChange)
        throw new ApplicationError(
          403,
          "PASSWORD_CHANGE_REQUIRED",
          "Change your password first",
          undefined,
          { reason: "STAFF_ROUTE_PASSWORD_CHANGE_PENDING" },
        );
      if (!allowed(user, request))
        throw new ApplicationError(403, "FORBIDDEN", "Access forbidden", undefined, {
          reason: "STAFF_ROUTE_REQUIRED_GRANT_MISSING",
        });
      if (request.validationError) throw request.validationError;
    };
  }

  return {
    async requireStaff(request: FastifyRequest) {
      await authenticateRequest(request);
      if (request.validationError) throw request.validationError;
    },
    requirePermission(
      permission: string,
      scopeFrom?: (request: FastifyRequest) => string | undefined,
    ) {
      return requireAccess((user, request) =>
        hasPermission(effectivePermissions(user), permission, scopeFrom?.(request)),
      );
    },
    requireAnyPermission(...permissions: string[]) {
      return requireAccess((user) => {
        const granted = effectivePermissions(user);
        return permissions.some((permission) => hasPermission(granted, permission));
      });
    },
    async login(request: FastifyRequest, email: string, password: string) {
      const user = verifyResult(
        await repository.authenticate(auditContext(request), password, {
          email,
          kycOrigin: fromKyc(request),
        }),
      );
      const id = await sessions.login(request.cookies[sessionCookie], user.id, user.generation);
      if (!id) throw unauthenticated("STAFF_LOGIN_SESSION_ISSUE_FAILED");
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
      if (!id) throw unauthenticated("STAFF_PASSWORD_CHANGE_SESSION_ROTATION_FAILED");
      return { id, user: staffProfile.parse(updated) };
    },
  };
}
