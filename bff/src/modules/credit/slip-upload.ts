import { createHash } from "node:crypto";
import type { FastifyContextConfig, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import type { FieldMessage } from "../../platform/messages/index.js";
import { seal } from "../../platform/sealed.js";
import { inspectSlip } from "./slip-inspect.js";
import { CREDIT_SLIP_MAX_BYTES, slipContentTypes, type slipSignatures } from "./types.js";

type SlipType = keyof typeof slipSignatures;

export function sealedSlip(
  keyring: Parameters<typeof seal>[0],
  contentType: SlipType,
  data: Buffer,
) {
  return {
    contentType,
    dataEnc: seal(keyring, data.toString("base64")),
    size: data.length,
    sha256: createHash("sha256").update(data).digest("hex"),
  };
}

export async function registerSlipUpload(
  app: FastifyInstance,
  options: {
    operationId: string;
    contentTypes?: SlipType[];
    unsupported?: { code: "PG_CREDIT_UNSUPPORTED_FILE"; field: FieldMessage };
    config?: FastifyContextConfig & { bucket?: string; limit?: number };
    errors: Record<number, z.ZodType>;
    preValidation?: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    save: (request: FastifyRequest, type: SlipType, data: Buffer) => Promise<{ slipId: string }>;
  },
) {
  const unsupported = (reason: string, status: 415 | 422) =>
    new ApplicationError(
      status,
      options.unsupported?.code === "PG_CREDIT_UNSUPPORTED_FILE"
        ? "PG_CREDIT_UNSUPPORTED_FILE"
        : "UNSUPPORTED_FILE",
      "Unsupported slip file",
      { reason, fieldErrors: { slipId: options.unsupported?.field ?? "FIELD_SLIP_FILE" } },
    );
  const types = options.contentTypes ?? slipContentTypes;
  const config: FastifyContextConfig & { limit: { bucket: string; max: number } } = {
    limit: { bucket: "slip", max: 10 },
  };
  await app.register(async (upload) => {
    upload.removeAllContentTypeParsers();
    upload.addContentTypeParser(types, { parseAs: "buffer" }, (_r, body, done) => done(null, body));
    upload.withTypeProvider<ZodTypeProvider>().post(
      "/slips",
      {
        config: options.config ?? config,
        bodyLimit: CREDIT_SLIP_MAX_BYTES,
        preValidation: options.preValidation,
        errorHandler(error) {
          if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE")
            throw new ApplicationError(413, "FILE_TOO_LARGE", "Slip is larger than 1 MiB", {
              reason: "CREDIT_SLIP_UPLOAD_TOO_LARGE",
              fieldErrors: { slipId: "FIELD_SLIP_SIZE" },
            });
          if (error.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE")
            throw unsupported("CREDIT_SLIP_PARSER_MEDIA_TYPE_INVALID", 415);
          throw error;
        },
        schema: {
          operationId: options.operationId,
          response: { 201: z.object({ slipId: z.uuid() }), 415: problemSchema, ...options.errors },
        },
      },
      async (r, reply) => {
        const contentType = r.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
        const type = types.find((value) => value === contentType);
        if (!type) throw unsupported("CREDIT_SLIP_CONTENT_TYPE_UNSUPPORTED", 415);
        if (!Buffer.isBuffer(r.body) || !inspectSlip(type, r.body))
          throw unsupported("CREDIT_SLIP_BYTES_INVALID", 422);
        return reply.code(201).send(await options.save(r, type, r.body));
      },
    );
  });
}
