import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { asc, eq, inArray } from "drizzle-orm";
import type { Redis } from "ioredis";
import { z } from "zod";
import { appendAudit, auditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { agents, entitlements, serviceCatalogue } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, okSchema } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";

const serviceCodeSchema = z.enum([
  "recharge",
  "bbps",
  "bc",
  "settlement",
  "aeps",
  "upi",
  "pg",
  "insurance",
  "cms",
  "network",
]);

const serviceItemSchema = z.object({
  code: serviceCodeSchema,
  titleKey: z.string(),
  enabled: z.boolean(),
  sortOrder: z.number().int(),
  updatedAt: z.iso.datetime(),
});

const reasonSchema = z.string().trim().min(3).max(500);

export function registerServiceRoutes(
  app: FastifyInstance,
  db: Database["db"],
  auth: AuthService,
  redis: Pick<Redis, "publish">,
  deployEnv: string,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.services.read");
  const manage = auth.requirePermission("admin.services.manage");

  api.get(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      preHandler: read,
      schema: {
        operationId: "listAdminServices",
        response: { 200: z.array(serviceItemSchema), ...authenticatedErrors },
      },
    },
    async () => {
      const rows = await db
        .select({
          code: serviceCatalogue.code,
          titleKey: serviceCatalogue.titleKey,
          enabled: serviceCatalogue.enabled,
          sortOrder: serviceCatalogue.sortOrder,
          updatedAt: serviceCatalogue.updatedAt,
        })
        .from(serviceCatalogue)
        .orderBy(asc(serviceCatalogue.sortOrder), asc(serviceCatalogue.code));
      return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
    },
  );

  api.put(
    "/:serviceCode",
    {
      preHandler: manage,
      schema: {
        operationId: "setAdminServiceEnabled",
        params: z.object({ serviceCode: serviceCodeSchema }),
        body: z.strictObject({ enabled: z.boolean(), reason: reasonSchema }),
        response: {
          200: serviceItemSchema,
          ...authenticatedErrors,
          404: problemSchema,
          422: problemSchema,
        },
      },
    },
    async (request) => {
      const { serviceCode } = request.params;
      const { enabled, reason } = request.body;
      const updated = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({
            code: serviceCatalogue.code,
            enabled: serviceCatalogue.enabled,
          })
          .from(serviceCatalogue)
          .where(eq(serviceCatalogue.code, serviceCode))
          .for("update");
        if (!existing) {
          throw new ApplicationError(404, "NOT_FOUND", "Service not found", undefined, {
            reason: "STAFF_SERVICE_CODE_UNKNOWN",
          });
        }
        const [row] = await tx
          .update(serviceCatalogue)
          .set({ enabled, updatedAt: new Date() })
          .where(eq(serviceCatalogue.code, serviceCode))
          .returning({
            code: serviceCatalogue.code,
            titleKey: serviceCatalogue.titleKey,
            enabled: serviceCatalogue.enabled,
            sortOrder: serviceCatalogue.sortOrder,
            updatedAt: serviceCatalogue.updatedAt,
          });
        await appendAudit(
          tx,
          auditContext(request, request.staff!.user),
          "service.catalogue_update",
          serviceCode,
          reason,
          undefined,
          { before: { enabled: existing.enabled }, after: { enabled } },
        );
        return row!;
      });
      await redis.publish(`rd:${deployEnv}:service-access:invalidated`, "1").catch(() => {});
      return { ...updated, updatedAt: updated.updatedAt.toISOString() };
    },
  );

  api.post(
    "/:serviceCode/agents",
    {
      preHandler: manage,
      schema: {
        operationId: "switchAdminServiceForAgents",
        params: z.object({ serviceCode: serviceCodeSchema }),
        body: z.strictObject({
          agentIds: z
            .array(z.uuid())
            .min(1)
            .max(500)
            .transform((ids) => [...new Set(ids)]),
          enabled: z.boolean(),
          reason: reasonSchema,
        }),
        response: {
          200: okSchema.extend({ count: z.number().int().min(1) }),
          ...authenticatedErrors,
          404: problemSchema,
          422: problemSchema,
        },
      },
    },
    async (request) => {
      const { serviceCode } = request.params;
      const { agentIds, enabled, reason } = request.body;
      await db.transaction(async (tx) => {
        const [service] = await tx
          .select({ code: serviceCatalogue.code })
          .from(serviceCatalogue)
          .where(eq(serviceCatalogue.code, serviceCode));
        if (!service) {
          throw new ApplicationError(404, "NOT_FOUND", "Service not found", undefined, {
            reason: "STAFF_SERVICE_SWITCH_CODE_UNKNOWN",
          });
        }
        const found = await tx
          .select({ id: agents.id })
          .from(agents)
          .where(inArray(agents.id, agentIds))
          .orderBy(asc(agents.id))
          .for("update");
        const foundIds = new Set(found.map((row) => row.id));
        const unknownIds = agentIds.filter((id) => !foundIds.has(id));
        if (unknownIds.length > 0) {
          throw new ApplicationError(404, "NOT_FOUND", "Unknown agent IDs", undefined, {
            reason: "STAFF_SERVICE_SWITCH_AGENTS_UNKNOWN",
            unknownIds,
          });
        }
        await tx
          .insert(entitlements)
          .values(agentIds.map((agentId) => ({ agentId, serviceCode, enabled })))
          .onConflictDoUpdate({
            target: [entitlements.agentId, entitlements.serviceCode],
            set: { enabled },
          });
        const context = auditContext(request, request.staff!.user);
        for (const agentId of agentIds) {
          await appendAudit(tx, context, "service.agent_switch", agentId, reason, undefined, {
            serviceCode,
            enabled,
          });
        }
      });
      return { ok: true as const, count: agentIds.length };
    },
  );
}
