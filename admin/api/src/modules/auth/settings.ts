import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { appendAudit, auditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { authSettings } from "../../platform/db-schema.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors } from "../../platform/schemas.js";
import type { AuthService } from "./routes.js";

const path = "/settings/auth";
const field = "password_reset_cool_off_minutes";
const minutes = z.number().int().min(0).max(4320);
const input = z.strictObject({ passwordResetCoolOffMinutes: minutes });
const settings = input.extend({
  passwordResetCoolOffMinutes: minutes
    .nullable()
    .describe("Null uses the BFF environment default."),
});

export function registerAuthSettingsRoutes(
  app: FastifyInstance,
  db: Database["db"],
  auth: AuthService,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.auth-settings.read");
  const edit = auth.requirePermission("admin.auth-settings.edit");
  api.get(
    path,
    {
      preHandler: read,
      schema: { response: { 200: settings, ...authenticatedErrors } },
    },
    async (request) => {
      const [row] = await db.select().from(authSettings).where(eq(authSettings.id, 1));
      await appendAudit(
        db,
        auditContext(request, request.staff!.user),
        "auth_settings.read",
        field,
      );
      return { passwordResetCoolOffMinutes: row?.passwordResetCoolOffMinutes ?? null };
    },
  );
  api.put(
    path,
    {
      preHandler: edit,
      schema: { body: input, response: { 200: input, ...authenticatedErrors, 422: problemSchema } },
    },
    async (request) =>
      db.transaction(async (tx) => {
        const { passwordResetCoolOffMinutes } = request.body;
        await tx
          .insert(authSettings)
          .values({ id: 1, passwordResetCoolOffMinutes })
          .onConflictDoUpdate({ target: authSettings.id, set: { passwordResetCoolOffMinutes } });
        await appendAudit(
          tx,
          auditContext(request, request.staff!.user),
          "auth_settings.update",
          field,
          `Minutes: ${passwordResetCoolOffMinutes}`,
        );
        return { passwordResetCoolOffMinutes };
      }),
  );
}
