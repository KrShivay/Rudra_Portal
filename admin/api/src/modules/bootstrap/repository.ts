import { sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { backofficeUsers } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { hashPassword } from "@rd/server-kit/password";
import { passwordProblem } from "@rd/server-kit/password-policy";
import { syncSystemUserRole } from "../roles/sync.js";

export function bootstrapFirstAdmin(
  db: Database["db"],
  context: AuditContext,
  { email, name, password }: { email: string; name: string; password: string },
) {
  return db.transaction(
    async (tx) => {
      // Reserved for first-admin provisioning across all API processes.
      await tx.execute(sql`select pg_advisory_xact_lock(331001)`);
      const [existing] = await tx.select({ id: backofficeUsers.id }).from(backofficeUsers).limit(1);
      if (existing)
        throw new ApplicationError(404, "NOT_FOUND", "Not Found", undefined, {
          reason: "STAFF_BOOTSTRAP_STAFF_ALREADY_EXISTS",
        });
      if (passwordProblem(password, { name }))
        throw new ApplicationError(
          422,
          "WEAK_PASSWORD",
          "Choose a less predictable password.",
          ["password"],
          { reason: "STAFF_BOOTSTRAP_PASSWORD_PREDICTABILITY_CHECK_FAILED" },
        );
      const [user] = await tx
        .insert(backofficeUsers)
        .values({
          email,
          name,
          role: "admin",
          mustChange: false,
          passwordHash: await hashPassword(password),
        })
        .returning({ id: backofficeUsers.id, email: backofficeUsers.email });
      const created = { ...user!, role: "admin" } as const;
      await syncSystemUserRole(tx, {
        userId: created.id,
        role: created.role,
        actorId: created.id,
      });
      await appendAudit(tx, { ...context, actor: created }, "bootstrap.created", created.id);
      return created;
    },
    { isolationLevel: "read committed" },
  );
}
