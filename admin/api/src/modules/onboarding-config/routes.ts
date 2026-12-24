import { CORE_REQUIRED_FIELD_KEYS, onboardingConfigSchema } from "@rd/server-kit/onboarding-config";
import { onboardingConfigChannel } from "@rd/server-kit/onboarding-config-server";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, idParams, targetErrors } from "../../platform/schemas.js";
import { schemaFieldErrors, schemaMessages } from "../../platform/validation.js";
import type { AuthService } from "../auth/routes.js";
import { diffConfig } from "./diff.js";
import type { createOnboardingConfigRepository } from "./repository.js";

const date = z.iso.datetime({ offset: true });
const version = z.int32().positive();
const checksum = z.string().regex(/^[a-f0-9]{64}$/);
const summary = z.object({
  id: z.uuid(),
  version,
  status: z.enum(["draft", "published", "retired"]),
  checksum,
  createdAt: date,
  createdBy: z.string(),
  publishedAt: date.nullable(),
  publishedBy: z.string().nullable(),
});
const detail = summary.extend({ body: onboardingConfigSchema });
const issuesProblem = problemSchema.extend({
  issues: z
    .array(
      z.object({
        path: z.array(z.union([z.string(), z.number()])),
        code: z.string(),
        message: z.string(),
      }),
    )
    .optional(),
});
const writeErrors = { ...targetErrors, 409: problemSchema };
const expectedCurrent = z.object({ expectedCurrentVersion: version.nullable() });

function actor(request: FastifyRequest) {
  const user = request.staff!.user;
  return { ...auditContext(request, user), actor: user };
}

export function registerOnboardingConfigRoutes(
  app: FastifyInstance,
  repository: ReturnType<typeof createOnboardingConfigRepository>,
  auth: AuthService,
  redis: Pick<Redis, "publish">,
  deployEnv: string,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const view = auth.requirePermission("admin.onboarding-config.read");
  const manage = auth.requirePermission("admin.onboarding-config.edit");
  const publish = auth.requirePermission("admin.onboarding-config.publish");

  async function notify(request: FastifyRequest, version: number) {
    try {
      await redis.publish(onboardingConfigChannel(deployEnv), String(version));
    } catch {
      // Postgres has committed. The BFF also refreshes on its cache TTL.
      request.log.warn({ version }, "Onboarding config invalidation failed");
    }
  }

  api.get(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      preHandler: view,
      schema: { response: { 200: z.array(summary), ...authenticatedErrors } },
    },
    async () => repository.list(),
  );

  api.get(
    "/:id",
    {
      preHandler: view,
      schema: { params: idParams, response: { 200: detail, ...targetErrors } },
    },
    async (request) => repository.get(request.params.id),
  );

  api.get(
    "/diff",
    {
      preHandler: view,
      schema: {
        querystring: z.object({
          fromId: z.uuid().optional().describe("Defaults to the current published version."),
          toId: z.uuid(),
        }),
        response: {
          200: z.object({
            fromVersion: version.nullable(),
            toVersion: version,
            toChecksum: checksum,
            changes: z.array(
              z.object({
                path: z.string(),
                before: z.unknown().optional(),
                after: z.unknown().optional(),
              }),
            ),
          }),
          ...targetErrors,
        },
      },
    },
    async (request) => {
      const { from, to } = await repository.compare(request.query.fromId, request.query.toId);
      return {
        fromVersion: from?.version ?? null,
        toVersion: to.version,
        toChecksum: to.checksum,
        changes: diffConfig(from?.body, to.body),
      };
    },
  );

  api.post(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      preHandler: manage,
      schema: {
        body: z.strictObject({ sourceId: z.uuid().optional() }),
        response: { 201: summary, ...targetErrors },
      },
    },
    async (request, reply) =>
      reply.code(201).send(await repository.create(actor(request), request.body.sourceId)),
  );

  api.patch(
    "/:id",
    {
      preHandler: manage,
      bodyLimit: 2 * 1024 * 1024,
      schema: {
        params: idParams,
        body: z.strictObject({
          body: z
            .unknown()
            .describe("Conforms to the body returned by GET /admin/onboarding-config/v1/{id}."),
          expectedChecksum: checksum.optional(),
        }),
        response: { 200: summary, ...writeErrors, 413: problemSchema, 422: issuesProblem },
      },
    },
    async (request, reply) => {
      const parsed = onboardingConfigSchema.safeParse(request.body.body);
      if (!parsed.success) {
        const reason = "ONBOARDING_CONFIG_SCHEMA_INVALID";
        const safeIssues = parsed.error.issues.map((issue) => {
          if (issue.path[0] === "deepLinks")
            return { ...issue, path: ["deepLinks"], code: "custom" };
          return issue;
        });
        request.log.warn(
          { code: "VALIDATION_ERROR", reason, requestId: request.id, status: 422 },
          "Request failed",
        );
        return reply
          .code(422)
          .type("application/problem+json")
          .send({
            type: "about:blank",
            title: "Unprocessable Content",
            status: 422,
            code: "VALIDATION_ERROR",
            reason,
            detail: "The onboarding configuration has errors.",
            requestId: request.id,
            fieldErrors: schemaFieldErrors(safeIssues),
            issues: safeIssues.map((issue) => {
              const code = Object.values(schemaFieldErrors([issue]))[0] ?? "FIELD_INVALID";
              const [section, key, property] = issue.path;
              const coreField =
                issue.code === "custom" &&
                section === "fields" &&
                [...CORE_REQUIRED_FIELD_KEYS].some((field) => field === key);
              const message =
                coreField && (property === "required" || property === "visible")
                  ? `Core-required field ${String(key)} cannot be ${property === "required" ? "optional" : "hidden"}`
                  : (
                      schemaMessages[code as keyof typeof schemaMessages] ??
                      schemaMessages.FIELD_INVALID
                    ).en;
              return {
                path: (issue.path as readonly PropertyKey[]).filter(
                  (part): part is string | number =>
                    typeof part === "string" || typeof part === "number",
                ),
                code: issue.code,
                message,
              };
            }),
          });
      }
      return repository.update(
        actor(request),
        request.params.id,
        parsed.data,
        request.body.expectedChecksum,
      );
    },
  );

  api.post(
    "/:id/convert",
    {
      preHandler: manage,
      schema: {
        params: idParams,
        body: z.strictObject({ expectedChecksum: checksum.optional() }).optional(),
        response: {
          200: detail.extend({
            changes: z.array(
              z.object({
                path: z.string(),
                before: z.unknown().optional(),
                after: z.unknown().optional(),
              }),
            ),
          }),
          ...writeErrors,
          422: issuesProblem,
        },
      },
    },
    async (request, reply) => {
      try {
        return await repository.convert(
          actor(request),
          request.params.id,
          request.body?.expectedChecksum,
        );
      } catch (err) {
        if (err instanceof Error && !("statusCode" in err)) {
          return reply
            .code(422)
            .type("application/problem+json")
            .send({
              type: "about:blank",
              title: "Unprocessable Content",
              status: 422,
              code: "VALIDATION_ERROR",
              reason: "ONBOARDING_CONFIG_SCHEMA_INVALID",
              detail: err.message,
              requestId: request.id,
              issues: [{ path: ["formSteps"], code: "custom", message: err.message }],
            });
        }
        throw err;
      }
    },
  );

  api.post(
    "/:id/publish",
    {
      preHandler: publish,
      schema: {
        params: idParams,
        body: expectedCurrent.extend({ expectedChecksum: checksum }).strict(),
        response: { 200: summary, ...writeErrors },
      },
    },
    async (request) => {
      const { expectedCurrentVersion, expectedChecksum } = request.body;
      const row = await repository.publish(
        actor(request),
        request.params.id,
        expectedCurrentVersion,
        expectedChecksum,
      );
      await notify(request, row.version);
      return row;
    },
  );

  api.post(
    "/:id/rollback",
    {
      preHandler: publish,
      schema: {
        params: idParams,
        body: expectedCurrent.strict(),
        response: { 201: summary, ...writeErrors },
      },
    },
    async (request, reply) => {
      const row = await repository.rollback(
        actor(request),
        request.params.id,
        request.body.expectedCurrentVersion,
      );
      await notify(request, row.version);
      return reply.code(201).send(row);
    },
  );
}
