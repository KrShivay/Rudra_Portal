import { sdkConfigSchema, type ContrastIssue, type SdkConfig } from "@rd/server-kit/sdk-config";
import {
  sdkInvalidationChannel,
  serializeSdkInvalidation,
} from "@rd/server-kit/sdk-config-invalidation";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, idParams, targetErrors } from "../../platform/schemas.js";
import { schemaFieldErrors, schemaMessages } from "../../platform/validation.js";
import type { AuthService } from "../auth/routes.js";
import { diffConfig } from "../onboarding-config/diff.js";
import type { SdkConfigRepository } from "./repository.js";

const date = z.iso.datetime({ offset: true });
const version = z.int32().positive();
const checksum = z.string().regex(/^[a-f0-9]{64}$/);
const kindSchema = z.enum(["brand", "journey"]);
const statusSchema = z.enum(["draft", "published", "retired"]);
const keySchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9._-]+$/);

const summarySchema = z.object({
  id: z.uuid(),
  kind: kindSchema,
  key: z.string(),
  version,
  status: statusSchema,
  checksum,
  createdAt: date,
  createdBy: z.string(),
  updatedAt: date,
  publishedAt: date.nullable(),
  publishedBy: z.string().nullable(),
});

const detailSchema = summarySchema.extend({
  body: sdkConfigSchema,
});

const contrastIssueSchema = z.object({
  mode: z.enum(["light", "dark"]),
  backgroundRole: z.string(),
  foregroundRole: z.string(),
  ratio: z.number(),
  required: z.number(),
  severity: z.enum(["error", "warning"]),
});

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
  contrastIssues: z.array(contrastIssueSchema).optional(),
});

const writeErrors = { ...targetErrors, 409: problemSchema, 422: issuesProblem };

function actor(request: FastifyRequest) {
  const user = request.staff!.user;
  return { ...auditContext(request, user), actor: user };
}

export function registerSdkConfigRoutes(
  app: FastifyInstance,
  repository: SdkConfigRepository,
  auth: AuthService,
  redis: Pick<Redis, "publish">,
  deployEnv: string,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const view = auth.requirePermission("admin.sdk-config.read");
  const viewByQueryKey = auth.requirePermission(
    "admin.sdk-config.read",
    (req) => (req.query as { key?: string } | undefined)?.key,
  );
  const viewById = auth.requirePermission(
    "admin.sdk-config.read",
    (req) => (req.params as { id?: string }).id,
  );
  const createScoped = auth.requirePermission(
    "admin.sdk-config.edit",
    (req) => (req.body as { key?: string } | undefined)?.key,
  );
  const editById = auth.requirePermission(
    "admin.sdk-config.edit",
    (req) => (req.params as { id?: string }).id,
  );
  const publishById = auth.requirePermission(
    "admin.sdk-config.publish",
    (req) => (req.params as { id?: string }).id,
  );

  async function notify(
    request: FastifyRequest,
    kind: "brand" | "journey",
    key: string,
    publishedVersion: number,
  ) {
    try {
      await redis.publish(
        sdkInvalidationChannel(deployEnv),
        serializeSdkInvalidation({ kind, key, version: publishedVersion }),
      );
    } catch {
      request.log.warn({ kind, key, version: publishedVersion }, "SDK config invalidation failed");
    }
  }

  function contrastFailureBody(
    request: FastifyRequest,
    error: ApplicationError & { contrastIssues?: ContrastIssue[] },
  ) {
    return {
      type: "about:blank",
      title: error.message,
      status: 422,
      code: error.code,
      reason: error.reason,
      detail: error.message,
      requestId: request.id,
      contrastIssues: error.contrastIssues ?? [],
    };
  }

  api.get(
    "/configs",
    {
      preHandler: viewByQueryKey,
      schema: {
        operationId: "listAdminSdkConfigs",
        querystring: z.object({
          kind: kindSchema.optional(),
          key: keySchema.optional(),
          status: statusSchema.optional(),
        }),
        response: { 200: z.array(summarySchema), ...authenticatedErrors },
      },
    },
    async (request) => repository.list(request.query),
  );

  api.get(
    "/configs/diff",
    {
      preHandler: view,
      schema: {
        operationId: "diffAdminSdkConfigs",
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

  api.get(
    "/configs/:id",
    {
      preHandler: viewById,
      schema: {
        operationId: "getAdminSdkConfig",
        params: idParams,
        response: { 200: detailSchema, ...targetErrors },
      },
    },
    async (request) => repository.get(request.params.id),
  );

  api.post(
    "/configs",
    {
      preHandler: createScoped,
      bodyLimit: 2 * 1024 * 1024,
      schema: {
        operationId: "createAdminSdkConfig",
        body: z.strictObject({
          kind: kindSchema,
          key: keySchema,
          sourceId: z.uuid().optional(),
          body: z.unknown().optional(),
        }),
        response: { 201: summarySchema, ...writeErrors, 413: problemSchema },
      },
    },
    async (request, reply) => {
      let parsedBody: SdkConfig | undefined;
      if (request.body.body !== undefined) {
        const parsed = sdkConfigSchema.safeParse(request.body.body);
        if (!parsed.success) {
          return reply
            .code(422)
            .type("application/problem+json")
            .send({
              type: "about:blank",
              title: "Unprocessable Content",
              status: 422,
              code: "VALIDATION_ERROR",
              reason: "ADMIN_SDK_CONFIG_SCHEMA_INVALID",
              detail: "The SDK configuration has errors.",
              requestId: request.id,
              fieldErrors: schemaFieldErrors(parsed.error.issues),
              issues: parsed.error.issues.map((issue) => {
                const code = Object.values(schemaFieldErrors([issue]))[0] ?? "FIELD_INVALID";
                const message = (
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
        parsedBody = parsed.data;
      }
      return reply.code(201).send(
        await repository.create(actor(request), {
          kind: request.body.kind,
          key: request.body.key,
          sourceId: request.body.sourceId,
          body: parsedBody,
        }),
      );
    },
  );

  api.patch(
    "/configs/:id",
    {
      preHandler: editById,
      bodyLimit: 2 * 1024 * 1024,
      schema: {
        operationId: "updateAdminSdkConfig",
        params: idParams,
        body: z.strictObject({
          body: z.unknown(),
          expectedChecksum: checksum.optional(),
        }),
        response: { 200: summarySchema, ...writeErrors, 413: problemSchema },
      },
    },
    async (request, reply) => {
      const parsed = sdkConfigSchema.safeParse(request.body.body);
      if (!parsed.success) {
        request.log.warn(
          {
            code: "VALIDATION_ERROR",
            reason: "ADMIN_SDK_CONFIG_SCHEMA_INVALID",
            requestId: request.id,
            status: 422,
          },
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
            reason: "ADMIN_SDK_CONFIG_SCHEMA_INVALID",
            detail: "The SDK configuration has errors.",
            requestId: request.id,
            fieldErrors: schemaFieldErrors(parsed.error.issues),
            issues: parsed.error.issues.map((issue) => {
              const code = Object.values(schemaFieldErrors([issue]))[0] ?? "FIELD_INVALID";
              const message = (
                schemaMessages[code as keyof typeof schemaMessages] ?? schemaMessages.FIELD_INVALID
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
    "/configs/:id/publish",
    {
      preHandler: publishById,
      schema: {
        operationId: "publishAdminSdkConfig",
        params: idParams,
        body: z.strictObject({
          expectedCurrentVersion: version.nullable(),
          expectedChecksum: checksum,
        }),
        response: { 200: summarySchema, ...writeErrors },
      },
    },
    async (request, reply) => {
      try {
        const row = await repository.publish(
          actor(request),
          request.params.id,
          request.body.expectedCurrentVersion,
          request.body.expectedChecksum,
        );
        await notify(request, row.kind, row.key, row.version);
        return row;
      } catch (error) {
        if (error instanceof ApplicationError && error.code === "CONTRAST_CHECK_FAILED") {
          return reply
            .code(422)
            .type("application/problem+json")
            .send(contrastFailureBody(request, error));
        }
        throw error;
      }
    },
  );

  api.post(
    "/configs/:id/rollback",
    {
      preHandler: publishById,
      schema: {
        operationId: "rollbackAdminSdkConfig",
        params: idParams,
        body: z.strictObject({
          expectedCurrentVersion: version.nullable(),
        }),
        response: { 201: summarySchema, ...writeErrors },
      },
    },
    async (request, reply) => {
      try {
        const row = await repository.rollback(
          actor(request),
          request.params.id,
          request.body.expectedCurrentVersion,
        );
        await notify(request, row.kind, row.key, row.version);
        return await reply.code(201).send(row);
      } catch (error) {
        if (error instanceof ApplicationError && error.code === "CONTRAST_CHECK_FAILED") {
          return reply
            .code(422)
            .type("application/problem+json")
            .send(contrastFailureBody(request, error));
        }
        throw error;
      }
    },
  );
}
