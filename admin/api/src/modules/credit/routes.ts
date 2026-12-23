import { createHash, randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import type { FastifyInstance } from "fastify";
import { jsonSchemaTransform, type ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { authenticatedErrors, idParams, targetErrors } from "../../platform/schemas.js";
import { sessionCookie } from "../../platform/session.js";
import type { AuthService } from "../auth/routes.js";
import type { createCreditRepository } from "./repository.js";
import {
  accountFilters,
  accountInput,
  accountPage,
  accountPatch,
  accountView,
  decisionInput,
  requestFilters,
  requestPage,
  requestView,
  requestDetail,
  slipGrantResponse,
  slipViewInput,
} from "./schemas.js";

const slipTtl = 300;
const slipNotFound = (reason: string) =>
  new ApplicationError(404, "NOT_FOUND", "Deposit slip not found", undefined, { reason });
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const slipKey = (token: string) => `credit:slip:${digest(token)}`;
const slipGrant = z.object({ slipId: z.uuid(), staffId: z.uuid(), sessionDigest: z.string() });
const fileExtensions = { "image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf" };
const binary = { schema: { type: "string", format: "binary" } };
const accountBodyLimit = 1_048_576;

export function registerCreditRoutes(
  app: FastifyInstance,
  repository: ReturnType<typeof createCreditRepository>,
  auth: AuthService,
  redis: Redis,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const manage = auth.requirePermission("admin.credit-accounts.manage");
  const read = auth.requirePermission("admin.credit-requests.read");
  const review = auth.requirePermission("admin.credit-requests.decide");

  api.get(
    "/credit/accounts",
    {
      preHandler: manage,
      schema: {
        querystring: accountFilters,
        response: { 200: accountPage, ...authenticatedErrors, 422: problemSchema },
      },
    },
    async (request) => repository.listAccounts(request.query),
  );
  api.post(
    "/credit/accounts",
    {
      bodyLimit: accountBodyLimit,
      preHandler: manage,
      schema: {
        body: accountInput,
        response: {
          201: accountView,
          ...authenticatedErrors,
          409: problemSchema,
          413: problemSchema,
          422: problemSchema,
        },
      },
    },
    async (request, reply) => {
      const account = await repository.createAccount(
        auditContext(request, request.staff!.user),
        request.body,
      );
      return reply.code(201).send(account);
    },
  );
  api.patch(
    "/credit/accounts/:id",
    {
      bodyLimit: accountBodyLimit,
      preHandler: manage,
      schema: {
        params: idParams,
        body: accountPatch,
        response: { 200: accountView, ...targetErrors, 413: problemSchema },
      },
    },
    async (request) =>
      repository.updateAccount(
        auditContext(request, request.staff!.user),
        request.params.id,
        request.body,
      ),
  );
  api.get(
    "/credit/requests",
    {
      preHandler: read,
      schema: {
        querystring: requestFilters,
        response: { 200: requestPage, ...authenticatedErrors, 422: problemSchema },
      },
    },
    async (request) => repository.listRequests(request.query),
  );
  api.get(
    "/credit/requests/:id",
    {
      preHandler: read,
      schema: { params: idParams, response: { 200: requestDetail, ...targetErrors } },
    },
    async (request) => repository.getRequest(request.params.id),
  );
  api.post(
    "/credit/requests/:id/decision",
    {
      preHandler: review,
      schema: {
        params: idParams,
        body: decisionInput,
        response: { 200: requestView, ...targetErrors, 409: problemSchema },
      },
    },
    async (request) =>
      repository.decide(
        auditContext(request, request.staff!.user),
        request.params.id,
        request.body,
      ),
  );
  api.post(
    "/credit/requests/:id/slip-url",
    {
      preHandler: read,
      schema: { params: idParams, response: { 200: slipGrantResponse, ...targetErrors } },
    },
    async (request) => {
      const slipId = await repository.findSlipId(request.params.id);
      if (!slipId) throw slipNotFound("STAFF_CREDIT_SLIP_GRANT_REQUEST_HAS_NO_SLIP");
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + slipTtl * 1000).toISOString();
      await redis.set(
        slipKey(token),
        JSON.stringify({
          slipId,
          staffId: request.staff!.user.id,
          sessionDigest: digest(request.cookies[sessionCookie]!),
        }),
        "EX",
        slipTtl,
      );
      return { grant: token, expiresAt };
    },
  );
  api.post(
    "/credit/slips/view",
    {
      preHandler: read,
      schema: {
        body: slipViewInput,
        response: { 200: z.unknown(), ...targetErrors },
      },
      config: {
        // Streams bypass JSON serialization. Describe the binary response only in OpenAPI.
        swaggerTransform: (input) => {
          const result = jsonSchemaTransform(input as Parameters<typeof jsonSchemaTransform>[0]);
          return {
            ...result,
            schema: {
              ...result.schema,
              response: {
                ...(result.schema.response as object),
                200: {
                  headers: {
                    "Content-Disposition": {
                      description: "Attachment with a generic slip filename",
                      type: "string",
                    },
                    "X-Content-Type-Options": {
                      type: "string",
                      enum: ["nosniff"],
                    },
                  },
                  content: {
                    "image/png": binary,
                    "image/jpeg": binary,
                    "application/pdf": binary,
                  },
                },
              },
            },
          };
        },
      },
    },
    async (request, reply) => {
      const { grant: token } = request.body;
      const value = await redis.get(slipKey(token));
      if (!value) throw slipNotFound("STAFF_CREDIT_SLIP_GRANT_CACHE_MISS");
      const grant = slipGrant.parse(JSON.parse(value));
      const staff = request.staff!.user;
      if (
        grant.staffId !== staff.id ||
        grant.sessionDigest !== digest(request.cookies[sessionCookie]!)
      )
        throw slipNotFound("STAFF_CREDIT_SLIP_GRANT_STAFF_OR_SESSION_MISMATCH");
      const slip = await repository.readSlip(auditContext(request, staff), grant.slipId);
      if (!slip) throw slipNotFound("STAFF_CREDIT_SLIP_GRANT_FILE_MISSING");
      return reply
        .code(200)
        .type(slip.contentType)
        .header("Content-Length", slip.data.length)
        .header(
          "Content-Disposition",
          `attachment; filename="slip.${fileExtensions[slip.contentType]}"`,
        )
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .header(
          "Content-Security-Policy",
          "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
        )
        .send(Readable.from([slip.data]));
    },
  );
}
