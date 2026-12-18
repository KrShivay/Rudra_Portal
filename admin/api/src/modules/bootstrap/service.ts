import { createHash, timingSafeEqual } from "node:crypto";
import type { AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import { bootstrapFirstAdmin } from "./repository.js";

const digest = (value: string) => createHash("sha256").update(value).digest();

export function createBootstrapService(db: Database["db"], token: string) {
  const expected = digest(`Bearer ${token}`);
  return {
    authorize(authorization = "") {
      const presented = authorization.replace(/^bearer /i, "Bearer ");
      if (!timingSafeEqual(digest(presented), expected))
        throw new ApplicationError(401, "INVALID_CREDENTIALS", "Invalid credentials", undefined, {
          reason: "STAFF_BOOTSTRAP_BEARER_MISMATCH",
        });
    },
    create: (context: AuditContext, input: Parameters<typeof bootstrapFirstAdmin>[2]) =>
      bootstrapFirstAdmin(db, context, input),
  };
}
