import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { appendAudit, auditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { defaultServices } from "../../platform/db-schema.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors } from "../../platform/schemas.js";
import type { AuthService } from "./routes.js";

const path = "/default-services";
const agentTypeSchema = z.enum(["agent", "distributor"]);
const knownServiceCodes = [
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
] as const;
const serviceCodeSchema = z.enum(knownServiceCodes);

const defaultServicesResponse = z.strictObject({
  agent: z.array(serviceCodeSchema),
  distributor: z.array(serviceCodeSchema),
});

const agentTypeParams = z.strictObject({
  agentType: agentTypeSchema,
});

const updateBody = z.strictObject({
  services: z
    .array(serviceCodeSchema)
    .max(knownServiceCodes.length)
    .transform((values) => [...new Set(values)].sort()),
});

const updateResponse = z.strictObject({
  agentType: agentTypeSchema,
  services: z.array(serviceCodeSchema),
});

export function registerDefaultServicesRoutes(
  app: FastifyInstance,
  db: Database["db"],
  auth: AuthService,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.default-services.read");
  const edit = auth.requirePermission("admin.default-services.edit");

  api.get(
    path,
    {
      preHandler: read,
      schema: {
        operationId: "getV1SettingsDefaultServices",
        response: { 200: defaultServicesResponse, ...authenticatedErrors },
      },
    },
    async (request) => {
      const rows = await db
        .select({
          agentType: defaultServices.agentType,
          serviceCode: defaultServices.serviceCode,
        })
        .from(defaultServices)
        .where(eq(defaultServices.enabled, true))
        .orderBy(asc(defaultServices.serviceCode));

      const result: z.infer<typeof defaultServicesResponse> = {
        agent: [],
        distributor: [],
      };
      for (const row of rows) {
        result[row.agentType].push(row.serviceCode);
      }

      await appendAudit(
        db,
        auditContext(request, request.staff!.user),
        "default_services.read",
        "default_services",
      );
      return result;
    },
  );

  api.put(
    `${path}/:agentType`,
    {
      preHandler: edit,
      schema: {
        operationId: "putV1SettingsDefaultServices",
        params: agentTypeParams,
        body: updateBody,
        response: {
          200: updateResponse,
          ...authenticatedErrors,
          422: problemSchema,
        },
      },
    },
    async (request) => {
      const { agentType } = request.params;
      const { services } = request.body;
      return db.transaction(async (tx) => {
        const now = new Date();
        // Seeded rows are never deleted, so this serialises concurrent replacements.
        await tx
          .select({ serviceCode: defaultServices.serviceCode })
          .from(defaultServices)
          .where(eq(defaultServices.agentType, agentType))
          .orderBy(asc(defaultServices.serviceCode))
          .for("update");
        await tx
          .update(defaultServices)
          .set({ enabled: false, updatedAt: now })
          .where(and(eq(defaultServices.agentType, agentType), eq(defaultServices.enabled, true)));

        for (const serviceCode of services) {
          await tx
            .insert(defaultServices)
            .values({ agentType, serviceCode, enabled: true, updatedAt: now })
            .onConflictDoUpdate({
              target: [defaultServices.agentType, defaultServices.serviceCode],
              set: { enabled: true, updatedAt: now },
            });
        }

        await appendAudit(
          tx,
          auditContext(request, request.staff!.user),
          "default_services.update",
          agentType,
          undefined,
          undefined,
          { services },
        );
        return { agentType, services };
      });
    },
  );
}
