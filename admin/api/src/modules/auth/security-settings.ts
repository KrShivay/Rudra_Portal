import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { eq } from "drizzle-orm";
import type { Redis } from "ioredis";
import { z } from "zod";
import { appendAudit, auditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { securitySettings } from "../../platform/db-schema.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors } from "../../platform/schemas.js";
import type { AuthService } from "./routes.js";

const path = "/settings/security";

const securitySettingsSchema = z.strictObject({
  integrityEnforcement: z.enum(["off", "log_only", "enforce"]),
  integrityRequireLicensed: z.boolean(),
  locationMoneyMaxAccuracyM: z.number().int().min(10).max(5000),
  locationMoneyMaxAgeS: z.number().int().min(10).max(300),
  locationMoneyMaxSpeedKmh: z.number().int().min(10).max(1000),
  locationMoneyMinTravelKm: z.number().int().min(1).max(500),
  locationMoneyBaselineResetH: z.number().int().min(1).max(720),
  locationMoneyAllowApproximate: z.boolean(),
  locationMoneyIndiaBounds: z.boolean(),
  singleSession: z.enum(["off", "web_and_app_each", "one_total"]),
});

const updateInputSchema = securitySettingsSchema.extend({
  reason: z.string().trim().min(3).max(500),
});

const defaults: z.infer<typeof securitySettingsSchema> = {
  integrityEnforcement: "off",
  integrityRequireLicensed: true,
  locationMoneyMaxAccuracyM: 200,
  locationMoneyMaxAgeS: 120,
  locationMoneyMaxSpeedKmh: 250,
  locationMoneyMinTravelKm: 5,
  locationMoneyBaselineResetH: 24,
  locationMoneyAllowApproximate: false,
  locationMoneyIndiaBounds: true,
  singleSession: "off",
};

export function registerSecuritySettingsRoutes(
  app: FastifyInstance,
  db: Database["db"],
  auth: AuthService,
  redis: Pick<Redis, "publish">,
  deployEnv: string,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.security-settings.read");
  const edit = auth.requirePermission("admin.security-settings.edit");

  api.get(
    path,
    {
      preHandler: read,
      schema: {
        operationId: "getV1SettingsSecurity",
        response: { 200: securitySettingsSchema, ...authenticatedErrors },
      },
    },
    async (request) => {
      const [row] = await db.select().from(securitySettings).where(eq(securitySettings.id, 1));
      await appendAudit(
        db,
        auditContext(request, request.staff!.user),
        "security_settings.read",
        "security_settings",
      );
      if (!row) return defaults;
      return {
        integrityEnforcement: row.integrityEnforcement,
        integrityRequireLicensed: row.integrityRequireLicensed,
        locationMoneyMaxAccuracyM: row.locationMoneyMaxAccuracyM,
        locationMoneyMaxAgeS: row.locationMoneyMaxAgeS,
        locationMoneyMaxSpeedKmh: row.locationMoneyMaxSpeedKmh,
        locationMoneyMinTravelKm: row.locationMoneyMinTravelKm,
        locationMoneyBaselineResetH: row.locationMoneyBaselineResetH,
        locationMoneyAllowApproximate: row.locationMoneyAllowApproximate,
        locationMoneyIndiaBounds: row.locationMoneyIndiaBounds,
        singleSession: row.singleSession,
      };
    },
  );

  api.put(
    path,
    {
      preHandler: edit,
      schema: {
        operationId: "putV1SettingsSecurity",
        body: updateInputSchema,
        response: {
          200: securitySettingsSchema,
          ...authenticatedErrors,
          422: problemSchema,
        },
      },
    },
    async (request) => {
      const { reason, ...values } = request.body;
      const result = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(securitySettings)
          .where(eq(securitySettings.id, 1));
        const previous: z.infer<typeof securitySettingsSchema> = existing
          ? {
              integrityEnforcement: existing.integrityEnforcement,
              integrityRequireLicensed: existing.integrityRequireLicensed,
              locationMoneyMaxAccuracyM: existing.locationMoneyMaxAccuracyM,
              locationMoneyMaxAgeS: existing.locationMoneyMaxAgeS,
              locationMoneyMaxSpeedKmh: existing.locationMoneyMaxSpeedKmh,
              locationMoneyMinTravelKm: existing.locationMoneyMinTravelKm,
              locationMoneyBaselineResetH: existing.locationMoneyBaselineResetH,
              locationMoneyAllowApproximate: existing.locationMoneyAllowApproximate,
              locationMoneyIndiaBounds: existing.locationMoneyIndiaBounds,
              singleSession: existing.singleSession,
            }
          : { ...defaults };
        const changes: Record<string, { from: unknown; to: unknown }> = {};
        for (const key of Object.keys(values) as Array<keyof typeof values>) {
          if (previous[key] !== values[key]) {
            changes[key] = { from: previous[key], to: values[key] };
          }
        }
        await tx
          .insert(securitySettings)
          .values({ id: 1, ...values, integrityOnUnavailable: "block", updatedAt: new Date() })
          .onConflictDoUpdate({
            target: securitySettings.id,
            set: { ...values, integrityOnUnavailable: "block", updatedAt: new Date() },
          });
        await appendAudit(
          tx,
          auditContext(request, request.staff!.user),
          "security_settings.update",
          "security_settings",
          reason,
          undefined,
          { changes, before: previous, after: values },
        );
        return values;
      });
      await redis.publish(`rd:${deployEnv}:security-settings:invalidated`, "1").catch(() => {});
      return result;
    },
  );
}
