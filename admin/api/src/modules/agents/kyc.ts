import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import {
  coreUnavailable,
  createCoreTransport,
  type CoreConfig,
  type CoreTransport,
} from "../../platform/core.js";
import type { Database } from "../../platform/db.js";
import { agents, auditLog } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { targetErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";

// Back-office read of an agent's KYC record and documents, straight from Core. The shapes copy the
// Core contract (draft.12, bff/src/core/contract/kyc.ts); the admin API does not import the BFF.
// Core masks sensitive values, so nothing here ever holds a full Aadhaar number.
export const key = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);
export const documentId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const maxBytes = 5 * 1024 * 1024;
const contentType = z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
export const recordSchema = z.object({
  captured: z
    .array(
      z.object({
        key,
        title: z.string().max(80),
        fields: z
          .array(
            z.object({
              key,
              label: z.string().max(80),
              value: z.string().max(500),
              masked: z.boolean(),
            }),
          )
          .max(40),
      }),
    )
    .max(20),
  documents: z
    .array(
      z.object({
        documentId,
        type: key,
        label: z.string().max(80),
        contentType,
        sizeBytes: z.number().int().min(1).max(maxBytes),
        uploadedAt: z.iso.datetime(),
        status: z.enum(["accepted", "pending", "rejected"]),
        reason: z.string().max(200).nullable(),
      }),
    )
    .max(30),
});
export const fileSchema = z.object({
  documentId,
  contentType,
  filename: z.string().min(1).max(100),
  sizeBytes: z.number().int().min(1).max(maxBytes),
  contentBase64: z
    .string()
    .min(1)
    .max(Math.ceil((maxBytes * 4) / 3) + 4),
});
const recordParams = z.object({ id: z.uuid() });
const documentParams = recordParams.extend({ documentId });

export type CoreKyc = {
  record(agentId: string, requestId: string): Promise<z.infer<typeof recordSchema>>;
  document(
    agentId: string,
    documentId: string,
    requestId: string,
  ): Promise<z.infer<typeof fileSchema>>;
};

export function createCoreKyc(config: CoreConfig, fetcher: typeof fetch = fetch): CoreKyc {
  return createAgentKycClient(createCoreTransport(config, fetcher));
}

export function createAgentKycClient(read: CoreTransport): CoreKyc {
  const base = (agentId: string) => `/v1/agents/${encodeURIComponent(agentId)}/kyc`;
  return {
    record: (agentId, requestId) => read(`${base(agentId)}/record`, recordSchema, requestId),
    document: async (agentId, id, requestId) => {
      const file = await read(
        `${base(agentId)}/documents/${encodeURIComponent(id)}`,
        fileSchema,
        requestId,
      );
      if (Buffer.from(file.contentBase64, "base64").length !== file.sizeBytes)
        throw coreUnavailable("STAFF_AGENT_KYC_RECORD_ID_MISMATCH");
      return file;
    },
  };
}

export function registerAgentKycRoutes(
  app: FastifyInstance,
  { db, core }: { db: Database["db"]; core: CoreKyc },
  auth: AuthService,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.agents.kyc.read");
  async function checked(agentId: string) {
    const [agent] = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, agentId));
    if (!agent)
      throw new ApplicationError(404, "NOT_FOUND", "Agent not found", undefined, {
        reason: "STAFF_AGENT_KYC_AGENT_ID_UNKNOWN",
      });
  }
  // Who looked at which document, never the values or bytes.
  async function audit(
    request: Parameters<typeof auditContext>[0],
    action: string,
    agentId: string,
    meta: Record<string, unknown> = {},
  ) {
    const context = auditContext(request, request.staff!.user);
    await db.insert(auditLog).values({
      requestId: context.requestId,
      ip: context.ip,
      actorId: context.actor?.id,
      action: `admin.${action}`,
      target: agentId,
      meta: {
        actor: "backoffice",
        role: context.actor?.role,
        ...meta,
        ...(context.client ? { client: context.client } : {}),
      },
    });
  }

  api.get(
    "/agents/:id/kyc",
    {
      preHandler: read,
      schema: {
        params: recordParams,
        response: { 200: recordSchema, ...targetErrors, 503: problemSchema },
      },
    },
    async (request) => {
      await checked(request.params.id);
      const record = await core.record(request.params.id, request.id);
      await audit(request, "agent.kyc.viewed", request.params.id);
      return record;
    },
  );

  api.get(
    "/agents/:id/kyc/documents/:documentId",
    {
      preHandler: read,
      schema: {
        params: documentParams,
        response: { 200: fileSchema, ...targetErrors, 503: problemSchema },
      },
    },
    async (request) => {
      const { id, documentId } = request.params;
      await checked(id);
      const file = await core.document(id, documentId, request.id);
      await audit(request, "agent.kyc.document.viewed", id, { documentId });
      return file;
    },
  );
}
