import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { newPasswordSchema } from "@rd/server-kit/password-policy";
import { auditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import { problemSchema } from "../../platform/errors.js";
import { emailSchema, nameSchema } from "../../platform/schemas.js";
import { bootstrapPath } from "../../platform/security.js";
import { createBootstrapService } from "./service.js";

export function registerBootstrapRoute(app: FastifyInstance, db: Database["db"], token: string) {
  const service = createBootstrapService(db, token);
  app.withTypeProvider<ZodTypeProvider>().post(
    bootstrapPath,
    {
      config: { rateLimit: { max: 5, timeWindow: 900_000 } },
      preParsing: async (request) => {
        service.authorize(request.headers.authorization);
      },
      schema: {
        operationId: "bootstrapAdmin",
        security: [{ bootstrapToken: [] }],
        body: z.object({
          email: emailSchema,
          name: nameSchema,
          password: newPasswordSchema,
        }),
        response: {
          201: z.object({ id: z.uuid(), email: z.email(), role: z.literal("admin") }),
          401: problemSchema,
          404: problemSchema,
          422: problemSchema.describe(
            "Invalid request or an initial password rejected as WEAK_PASSWORD.",
          ),
          429: problemSchema,
        },
      },
    },
    async (request, reply) => {
      const user = await service.create(auditContext(request), request.body);
      return reply.code(201).send(user);
    },
  );
}
