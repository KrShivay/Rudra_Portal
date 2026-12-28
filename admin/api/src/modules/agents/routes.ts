import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { problemSchema } from "../../platform/errors.js";
import { deliverySchema } from "../../platform/outbox.js";
import {
  authenticatedErrors,
  emailSchema,
  idParams,
  nameSchema,
  okSchema,
  targetErrors,
} from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import { dobValue, panValue } from "./proofs.js";
import type { createAgentService } from "./service.js";

const agentSearch = z
  .string()
  .trim()
  .transform((value) => (/^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/.test(value) ? value.toUpperCase() : value))
  .refine(
    (value) => /^(?:\d{8}|\d{10}|[A-Z]{5}[0-9]{4}[A-Z])$/.test(value),
    "Enter a 10-digit mobile number, 10-character PAN, or 8-digit agent code",
  );
const mobile = z.string().regex(/^\d{10}$/);
const services = z
  .array(z.string().trim().min(1).max(80))
  .max(100)
  .transform((values) => [...new Set(values)]);
const summary = z.object({
  id: z.uuid(),
  agentCode: z.string().regex(/^\d{8,}$/),
  mobileMasked: z.string(),
  name: z.string(),
  status: z.string(),
});
const date = z.iso.datetime().nullable();
const factor = z.object({ set: z.boolean(), locked: z.boolean() });
const integrityExemption = z.object({
  id: z.uuid(),
  reason: z.string(),
  grantedByEmail: z.string(),
  expiresAt: date,
  createdAt: z.iso.datetime(),
});
const moneySubmission = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  source: z.enum(["submission", "standalone"]),
  operationOrService: z.string(),
  status: z.string().nullable(),
  integrity: z.record(z.string(), z.unknown()).nullable(),
  locationCheck: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.iso.datetime(),
});
const detail = summary.omit({ mobileMasked: true }).extend({
  mobile,
  createdAt: z.iso.datetime(),
  password: z.object({
    locked: z.boolean(),
    lockedUntil: date,
    mustChange: z.boolean(),
    temporaryExpiresAt: date,
  }),
  pin: factor,
  tpin: factor.extend({ changedAt: date }),
  moneyBlockedUntil: date,
  proofs: z.object({ pan: z.boolean(), dob: z.boolean() }),
  entitlements: z.array(z.string()),
  integrityExemption: integrityExemption.nullable(),
});
const deliveryResponse = z.object({ delivery: deliverySchema });
const appDevice = z.object({
  id: z.uuid(),
  model: z.string(),
  appVersion: z.string(),
  boundAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
  biometricEnabled: z.boolean(),
});

export function registerAgentRoutes(
  app: FastifyInstance,
  service: ReturnType<typeof createAgentService>,
  auth: AuthService,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.agents.read");
  const manager = auth.requirePermission("admin.agents.manage");
  const support = auth.requirePermission("admin.agents.credentials.reset");
  const adminOnly = auth.requirePermission("admin.agents.integrity-exemption.manage");
  const statusManager = auth.requirePermission("admin.agents.status.manage");

  api.get(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      preHandler: read,
      schema: {
        querystring: z.object({
          mobile: agentSearch.describe(
            "10-digit mobile number, 10-character PAN, or 8-digit agent code",
          ),
        }),
        response: {
          200: z.array(summary),
          ...authenticatedErrors,
          422: problemSchema,
          503: problemSchema,
        },
      },
    },
    async (request) => service.findByMobileOrPan(request.query.mobile, request.id),
  );

  api.get(
    "/:id",
    {
      preHandler: read,
      schema: { params: idParams, response: { 200: detail, ...targetErrors } },
    },
    async (request) => service.detail(request.params.id),
  );

  api.get(
    "/:id/app-device",
    {
      preHandler: read,
      schema: { params: idParams, response: { 200: appDevice.nullable(), ...targetErrors } },
    },
    async (request) => service.appDevice(request.params.id),
  );

  api.post(
    "/:id/app-device/revoke",
    {
      preHandler: support,
      schema: {
        params: idParams,
        response: { 200: z.object({ revoked: z.boolean() }), ...targetErrors },
      },
    },
    async (request) =>
      service.revokeAppDevice(auditContext(request, request.staff!.user), request.params.id),
  );

  api.post(
    "/",
    {
      prefixTrailingSlash: "no-slash",
      preHandler: manager,
      schema: {
        body: z.object({
          mobile: z.string().regex(/^[6-9]\d{9}$/),
          email: emailSchema.optional(),
          name: nameSchema,
          entitlements: services.optional(),
        }),
        response: {
          201: deliveryResponse.extend({ agent: summary }),
          ...authenticatedErrors,
          409: problemSchema,
          422: problemSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.create(auditContext(request, request.staff!.user), request.body);
      return reply.code(201).send(result);
    },
  );

  api.post(
    "/:id/activate",
    {
      preHandler: manager,
      schema: {
        params: idParams,
        response: { 200: okSchema, ...targetErrors, 409: problemSchema },
      },
    },
    async (request) => {
      await service.activate(auditContext(request, request.staff!.user), request.params.id);
      return { ok: true } as const;
    },
  );

  api.post(
    "/:id/suspend",
    {
      preHandler: statusManager,
      schema: {
        operationId: "suspendAdminAgent",
        params: idParams,
        body: z.strictObject({ reason: z.string().trim().min(3).max(500) }),
        response: { 200: okSchema, ...targetErrors, 409: problemSchema, 422: problemSchema },
      },
    },
    async (request) => {
      await service.suspend(
        auditContext(request, request.staff!.user),
        request.params.id,
        request.body.reason,
      );
      return { ok: true } as const;
    },
  );

  api.post(
    "/:id/restore",
    {
      preHandler: statusManager,
      schema: {
        operationId: "restoreAdminAgent",
        params: idParams,
        body: z.strictObject({ reason: z.string().trim().min(3).max(500) }),
        response: { 200: okSchema, ...targetErrors, 409: problemSchema, 422: problemSchema },
      },
    },
    async (request) => {
      await service.restore(
        auditContext(request, request.staff!.user),
        request.params.id,
        request.body.reason,
      );
      return { ok: true } as const;
    },
  );

  api.put(
    "/:id/entitlements",
    {
      preHandler: manager,
      schema: {
        params: idParams,
        body: z.object({ services }),
        response: { 200: okSchema, ...targetErrors },
      },
    },
    async (request) => {
      await service.entitlements(
        auditContext(request, request.staff!.user),
        request.params.id,
        request.body.services,
      );
      return { ok: true } as const;
    },
  );

  api.put(
    "/:id/proofs",
    {
      preHandler: auth.requirePermission("admin.agents.proofs.edit"),
      schema: {
        params: idParams,
        body: z
          .object({ pan: panValue.optional(), dob: dobValue.optional() })
          .refine(({ pan, dob }) => pan !== undefined || dob !== undefined),
        response: { 200: okSchema, ...targetErrors, 409: problemSchema },
      },
    },
    async (request) => {
      await service.proofs(
        auditContext(request, request.staff!.user),
        request.params.id,
        request.body,
      );
      return { ok: true } as const;
    },
  );

  for (const kind of ["pin", "tpin"] as const) {
    api.post(
      `/:id/factors/${kind}/reset`,
      {
        preHandler: support,
        schema: { params: idParams, response: { 200: okSchema, ...targetErrors } },
      },
      async (request) => {
        await service.resetFactor(
          auditContext(request, request.staff!.user),
          request.params.id,
          kind,
        );
        return { ok: true } as const;
      },
    );
  }

  api.post(
    "/:id/password/reset",
    {
      preHandler: support,
      schema: { params: idParams, response: { 200: deliveryResponse, ...targetErrors } },
    },
    async (request) =>
      service.resetPassword(auditContext(request, request.staff!.user), request.params.id),
  );

  api.post(
    "/:id/money-cooldown/clear",
    {
      preHandler: support,
      schema: { params: idParams, response: { 200: okSchema, ...targetErrors } },
    },
    async (request) => {
      await service.clearCooldown(auditContext(request, request.staff!.user), request.params.id);
      return { ok: true } as const;
    },
  );

  api.post(
    "/:id/integrity-exemption",
    {
      preHandler: adminOnly,
      schema: {
        params: idParams,
        body: z.strictObject({
          reason: z.string().trim().min(3).max(500),
          expiresAt: z.iso.datetime().optional(),
        }),
        response: { 200: integrityExemption, ...targetErrors, 422: problemSchema },
      },
    },
    async (request) =>
      service.grantIntegrityExemption(
        auditContext(request, request.staff!.user),
        request.params.id,
        request.body,
      ),
  );

  api.post(
    "/:id/integrity-exemption/revoke",
    {
      preHandler: adminOnly,
      schema: {
        params: idParams,
        body: z.strictObject({ reason: z.string().trim().min(3).max(500) }),
        response: { 200: z.object({ revoked: z.boolean() }), ...targetErrors, 422: problemSchema },
      },
    },
    async (request) =>
      service.revokeIntegrityExemption(
        auditContext(request, request.staff!.user),
        request.params.id,
        request.body.reason,
      ),
  );

  api.get(
    "/:id/money-submissions",
    {
      preHandler: read,
      schema: { params: idParams, response: { 200: z.array(moneySubmission), ...targetErrors } },
    },
    async (request) => service.listMoneySubmissions(request.params.id),
  );
}

export function registerMoneySubmissionRoutes(
  app: FastifyInstance,
  service: ReturnType<typeof createAgentService>,
  auth: AuthService,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.agents.read");

  api.get(
    "/:id",
    {
      preHandler: read,
      schema: { params: idParams, response: { 200: moneySubmission, ...targetErrors } },
    },
    async (request) => service.getMoneySubmission(request.params.id),
  );
}
