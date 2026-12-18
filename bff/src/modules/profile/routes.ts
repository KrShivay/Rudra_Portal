import { Readable } from "node:stream";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { jsonSchemaTransform, type ZodTypeProvider } from "fastify-type-provider-zod";
import type { Redis } from "ioredis";
import { z } from "zod";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { resolveCurrentFor } from "../auth/factors.js";
import type { createProfileRepository } from "./repository.js";
import {
  acceptTermsBodySchema,
  detailsBodySchema,
  detailsViewSchema,
  IIBF_MAX_BYTES,
  iibfContentTypes,
  iibfSignatures,
  iibfViewSchema,
  postalParamsSchema,
  postalViewSchema,
  referralQuerySchema,
  referralViewSchema,
  termsViewSchema,
} from "./schemas.js";

const errors = {
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  413: problemSchema,
  415: problemSchema,
  422: problemSchema,
  429: problemSchema,
  503: problemSchema,
};
const unsupportedFile = (reason: string, status: 415 | 422) =>
  new ApplicationError(status, "UNSUPPORTED_FILE", "Upload a PNG, JPEG or PDF file", { reason });
const fileExtensions = { "image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf" };

export async function registerProfileRoutes(
  app: FastifyInstance,
  deps: {
    current: (id: string | undefined) => Promise<{ session: { agentId: string } }>;
    currentFor?: (request: FastifyRequest) => Promise<{ session: { agentId: string } }>;
    redis: Pick<Redis, "eval" | "ttl">;
    repository: ReturnType<typeof createProfileRepository>;
  },
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const currentFor = resolveCurrentFor(deps.current, deps.currentFor);
  const agents = new WeakMap<FastifyRequest, string>();
  // onRequest runs before body parsing, so anonymous uploads are refused before any bytes are read.
  api.addHook("onRequest", async (request) => {
    const { session } = await currentFor(request);
    agents.set(request, session.agentId);
  });

  // Per-agent fixed window, shared across API instances through Redis.
  async function limit(
    request: FastifyRequest,
    reply: FastifyReply,
    quota: string,
    max: number,
    window: number,
  ) {
    const key = `rl:profile:${quota}:${agents.get(request)!}`;
    const count = Number(
      await deps.redis.eval(
        "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n",
        1,
        key,
        window,
      ),
    );
    if (count > max) {
      reply.header("Retry-After", String(Math.max(1, await deps.redis.ttl(key))));
      throw new ApplicationError(429, "RATE_LIMITED", "Too Many Requests", {
        reason: "PROFILE_ROUTE_QUOTA_EXCEEDED",
      });
    }
  }
  const context = (request: FastifyRequest) => ({ requestId: request.id, ip: request.ip });

  api.get(
    "/me/profile/details",
    {
      schema: { operationId: "getProfileDetails", response: { 200: detailsViewSchema, ...errors } },
    },
    async (request) => deps.repository.details(agents.get(request)!),
  );

  api.put(
    "/me/profile/details",
    {
      bodyLimit: 8 * 1024,
      schema: {
        operationId: "updateProfileDetails",
        body: detailsBodySchema,
        response: { 200: detailsViewSchema, ...errors },
      },
    },
    async (request, reply) => {
      await limit(request, reply, "details", 10, 600);
      const agentId = agents.get(request)!;
      await deps.repository.saveDetails(agentId, request.body, context(request));
      return deps.repository.details(agentId);
    },
  );

  api.get(
    "/me/profile/postal/:pinCode",
    {
      schema: {
        operationId: "lookupPostalCode",
        params: postalParamsSchema,
        response: { 200: postalViewSchema, ...errors },
      },
    },
    async (request, reply) => {
      await limit(request, reply, "postal", 60, 60);
      const offices = await deps.repository.postalOffices(request.params.pinCode);
      if (!offices.length)
        throw new ApplicationError(404, "NOT_FOUND", "PIN code not found", {
          reason: "PROFILE_POSTAL_OFFICES_MISSING",
        });
      return { pinCode: request.params.pinCode, offices: offices as [(typeof offices)[0]] };
    },
  );

  api.get(
    "/me/profile/iibf",
    { schema: { operationId: "getIibfCertificate", response: { 200: iibfViewSchema, ...errors } } },
    async (request) => deps.repository.iibf(agents.get(request)!),
  );

  api.get(
    "/me/profile/iibf/file",
    {
      schema: {
        operationId: "downloadIibfCertificate",
        response: { 200: z.unknown(), ...errors },
      },
      config: {
        swaggerTransform: (input: unknown) => {
          const result = jsonSchemaTransform(input as Parameters<typeof jsonSchemaTransform>[0]);
          return {
            ...result,
            schema: {
              ...result.schema,
              response: {
                ...(result.schema.response as object),
                200: {
                  headers: {
                    "Content-Disposition": { type: "string" },
                    "X-Content-Type-Options": { type: "string", enum: ["nosniff"] },
                  },
                  content: Object.fromEntries(
                    iibfContentTypes.map((type) => [
                      type,
                      { schema: { type: "string", format: "binary" } },
                    ]),
                  ),
                },
              },
            },
          };
        },
      },
    },
    async (request, reply) => {
      const file = await deps.repository.iibfFile(agents.get(request)!);
      if (!file)
        throw new ApplicationError(404, "NOT_FOUND", "Certificate not found", {
          reason: "PROFILE_IIBF_FILE_MISSING",
        });
      return reply
        .type(file.contentType)
        .header("Content-Length", file.data.length)
        .header(
          "Content-Disposition",
          `attachment; filename="iibf-certificate.${fileExtensions[file.contentType]}"`,
        )
        .header("X-Content-Type-Options", "nosniff")
        .header("Content-Security-Policy", "default-src 'none'; sandbox")
        .send(Readable.from([file.data]));
    },
  );

  await api.register(async (upload) => {
    // Keep raw file parsers out of the JSON endpoints.
    upload.removeAllContentTypeParsers();
    upload.addContentTypeParser(iibfContentTypes, { parseAs: "buffer" }, (_r, body, done) =>
      done(null, body),
    );
    upload.withTypeProvider<ZodTypeProvider>().post(
      "/me/profile/iibf",
      {
        bodyLimit: IIBF_MAX_BYTES,
        errorHandler(error) {
          if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE")
            throw new ApplicationError(413, "FILE_TOO_LARGE", "Certificate is larger than 1 MiB", {
              reason: "PROFILE_IIBF_UPLOAD_TOO_LARGE",
            });
          if (error.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE")
            throw unsupportedFile("PROFILE_IIBF_PARSER_MEDIA_TYPE_INVALID", 415);
          throw error;
        },
        schema: {
          operationId: "uploadIibfCertificate",
          response: { 201: iibfViewSchema, ...errors },
        },
      },
      async (request, reply) => {
        await limit(request, reply, "iibf", 5, 600);
        const contentType = request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
        const type = iibfContentTypes.find((value) => value === contentType);
        if (!type) throw unsupportedFile("PROFILE_IIBF_CONTENT_TYPE_UNSUPPORTED", 415);
        const signature = iibfSignatures[type];
        if (
          !Buffer.isBuffer(request.body) ||
          !request.body.subarray(0, signature.length).equals(signature)
        )
          throw unsupportedFile("PROFILE_IIBF_BYTES_INVALID", 422);
        const agentId = agents.get(request)!;
        await deps.repository.saveIibf(agentId, type, request.body, context(request));
        return reply.code(201).send(await deps.repository.iibf(agentId));
      },
    );
  });

  api.get(
    "/me/profile/referrals",
    {
      schema: {
        operationId: "getProfileReferrals",
        querystring: referralQuerySchema,
        response: { 200: referralViewSchema, ...errors },
      },
    },
    async (request) => {
      const agentId = agents.get(request)!;
      const [code, page] = await Promise.all([
        deps.repository.referralCode(agentId),
        deps.repository.referrals(agentId, request.query.page),
      ]);
      return { code, ...page };
    },
  );

  api.get(
    "/me/profile/terms",
    { schema: { operationId: "getProfileTerms", response: { 200: termsViewSchema, ...errors } } },
    async (request) => ({ documents: await deps.repository.terms(agents.get(request)!) }),
  );

  api.post(
    "/me/profile/terms",
    {
      bodyLimit: 1024,
      schema: {
        operationId: "acceptProfileTerms",
        body: acceptTermsBodySchema,
        response: { 200: termsViewSchema, ...errors },
      },
    },
    async (request, reply) => {
      await limit(request, reply, "terms", 20, 3600);
      const agentId = agents.get(request)!;
      await deps.repository.acceptTerms(agentId, request.body, context(request));
      return { documents: await deps.repository.terms(agentId) };
    },
  );
}
