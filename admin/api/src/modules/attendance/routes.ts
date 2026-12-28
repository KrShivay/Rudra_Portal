import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { auditContext } from "../../platform/audit.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { authenticatedErrors } from "../../platform/schemas.js";
import type { AuthService } from "../auth/routes.js";
import type { AttendanceRepository } from "./repository.js";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

const eventListQuerySchema = z.object({
  from: z.string().regex(datePattern).optional(),
  to: z.string().regex(datePattern).optional(),
  subject: z.string().trim().min(1).max(128).optional(),
  status: z.enum(["recorded", "corrected", "voided"]).optional(),
  flagged: z.enum(["true", "false"]).optional(),
  eventType: z.enum(["check_in", "check_out"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const eventSummarySchema = z.object({
  id: z.string().uuid(),
  clientId: z.string().uuid(),
  clientName: z.string().nullable(),
  tenant: z.string().nullable(),
  subject: z.string(),
  employeeName: z.string().nullable(),
  employeeCode: z.string().nullable(),
  team: z.string().nullable(),
  eventType: z.enum(["check_in", "check_out"]),
  eventDate: z.string(),
  livenessPassed: z.boolean(),
  lat: z.number(),
  lon: z.number(),
  accuracy: z.number(),
  isMock: z.boolean(),
  geofenceStatus: z.enum(["not_checked", "inside", "outside_flagged", "outside_rejected"]),
  geofencePointId: z.string().uuid().nullable(),
  geofencePointName: z.string().nullable(),
  geofenceDistanceM: z.number().int().nullable(),
  status: z.enum(["recorded", "corrected", "voided"]),
  correctedBy: z.string().nullable(),
  correctionReason: z.string().nullable(),
  correctedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

const eventDetailSchema = eventSummarySchema.extend({
  selfieFileId: z.string().uuid().nullable(),
  livenessDetails: z.record(z.string(), z.unknown()).nullable(),
  deviceInfo: z.record(z.string(), z.unknown()).nullable(),
});

const eventParamsSchema = z.object({ id: z.string().uuid() });

const correctBodySchema = z.strictObject({
  status: z.enum(["recorded", "corrected", "voided"]),
  reason: z.string().trim().min(3).max(500),
});

const geofenceSettingsSchema = z.object({
  enabled: z.boolean(),
  outsideAction: z.enum(["flag", "reject"]),
  defaultRadiusM: z.number().int().min(10).max(50000),
  updatedBy: z.string().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});

const updateGeofenceSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  outsideAction: z.enum(["flag", "reject"]),
  defaultRadiusM: z.number().int().min(10).max(50000),
  reason: z.string().trim().min(3).max(500),
});

const trackingTimePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

const trackingSettingsSchema = z.object({
  trackingIntervalMinutes: z.number().int().min(1).max(60),
  trackingEndTime: z.string().regex(trackingTimePattern),
  updatedBy: z.string().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});

const updateTrackingSettingsSchema = z.strictObject({
  trackingIntervalMinutes: z.number().int().min(1).max(60),
  trackingEndTime: z.string().regex(trackingTimePattern),
  reason: z.string().trim().min(3).max(500),
});

const geofencePointSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  pointType: z.enum(["office", "beat"]),
  scopeType: z.enum(["global", "team", "user"]),
  scopeValue: z.string().nullable(),
  lat: z.number(),
  lon: z.number(),
  radiusM: z.number().int(),
  status: z.enum(["active", "inactive"]),
  createdBy: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

const createGeofencePointSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(120),
    pointType: z.enum(["office", "beat"]).default("office"),
    scopeType: z.enum(["global", "team", "user"]).default("global"),
    scopeValue: z.string().trim().min(1).max(128).nullable().optional(),
    lat: z.number().finite().min(-90).max(90),
    lon: z.number().finite().min(-180).max(180),
    radiusM: z.number().int().min(10).max(50000),
  })
  .superRefine((val, ctx) => {
    if (val.scopeType !== "global" && !val.scopeValue) {
      ctx.addIssue({
        code: "custom",
        path: ["scopeValue"],
        message: "scopeValue is required for team or user geofence points",
      });
    }
  });

const updateGeofencePointSchema = z.strictObject({
  name: z.string().trim().min(2).max(120).optional(),
  pointType: z.enum(["office", "beat"]).optional(),
  scopeType: z.enum(["global", "team", "user"]).optional(),
  scopeValue: z.string().trim().min(1).max(128).nullable().optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lon: z.number().finite().min(-180).max(180).optional(),
  radiusM: z.number().int().min(10).max(50000).optional(),
  status: z.enum(["active", "inactive"]).optional(),
  reason: z.string().trim().min(3).max(500).optional(),
});

export function registerAttendanceRoutes(
  app: FastifyInstance,
  repository: AttendanceRepository,
  auth: Pick<AuthService, "requirePermission">,
) {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const read = auth.requirePermission("admin.attendance.read");
  const correct = auth.requirePermission("admin.attendance.correct");
  const manageSettings = auth.requirePermission("admin.attendance.settings");

  api.get(
    "/events",
    {
      preHandler: read,
      schema: {
        operationId: "listAdminAttendanceEvents",
        querystring: eventListQuerySchema,
        response: {
          200: z.object({
            items: z.array(eventSummarySchema),
            total: z.number().int().nonnegative(),
          }),
          ...authenticatedErrors,
        },
      },
    },
    async (request) => {
      const flagged =
        request.query.flagged === "true"
          ? true
          : request.query.flagged === "false"
            ? false
            : undefined;
      return repository.listEvents({
        from: request.query.from,
        to: request.query.to,
        subject: request.query.subject,
        status: request.query.status,
        flagged,
        eventType: request.query.eventType,
        limit: request.query.limit,
        offset: request.query.offset,
      });
    },
  );

  api.get(
    "/events/:id",
    {
      preHandler: read,
      schema: {
        operationId: "getAdminAttendanceEvent",
        params: eventParamsSchema,
        response: {
          200: eventDetailSchema,
          404: problemSchema,
          ...authenticatedErrors,
        },
      },
    },
    async (request) => {
      const event = await repository.getEvent(request.params.id);
      if (!event) {
        throw new ApplicationError(404, "NOT_FOUND", "Attendance event not found", undefined, {
          reason: "ATTENDANCE_EVENT_NOT_FOUND",
        });
      }
      return event;
    },
  );

  api.post(
    "/events/:id/correct",
    {
      preHandler: correct,
      schema: {
        operationId: "correctAdminAttendanceEvent",
        params: eventParamsSchema,
        body: correctBodySchema,
        response: {
          200: eventDetailSchema,
          404: problemSchema,
          422: problemSchema,
          ...authenticatedErrors,
        },
      },
    },
    async (request) => {
      const staff = request.staff!.user;
      const updated = await repository.correctEvent({
        id: request.params.id,
        status: request.body.status,
        reason: request.body.reason,
        actorEmail: staff.email,
        audit: auditContext(request, staff),
      });
      if (!updated) {
        throw new ApplicationError(404, "NOT_FOUND", "Attendance event not found", undefined, {
          reason: "ATTENDANCE_CORRECT_EVENT_NOT_FOUND",
        });
      }
      return updated;
    },
  );

  api.get(
    "/geofence/settings",
    {
      preHandler: read,
      schema: {
        operationId: "getAdminAttendanceGeofenceSettings",
        response: {
          200: geofenceSettingsSchema,
          ...authenticatedErrors,
        },
      },
    },
    async () => repository.getGeofenceSettings(),
  );

  api.put(
    "/geofence/settings",
    {
      preHandler: manageSettings,
      schema: {
        operationId: "updateAdminAttendanceGeofenceSettings",
        body: updateGeofenceSettingsSchema,
        response: {
          200: geofenceSettingsSchema,
          422: problemSchema,
          ...authenticatedErrors,
        },
      },
    },
    async (request) => {
      const staff = request.staff!.user;
      return repository.updateGeofenceSettings({
        enabled: request.body.enabled,
        outsideAction: request.body.outsideAction,
        defaultRadiusM: request.body.defaultRadiusM,
        reason: request.body.reason,
        actorEmail: staff.email,
        audit: auditContext(request, staff),
      });
    },
  );

  api.get(
    "/tracking/settings",
    {
      preHandler: read,
      schema: {
        operationId: "getAdminAttendanceTrackingSettings",
        response: {
          200: trackingSettingsSchema,
          ...authenticatedErrors,
        },
      },
    },
    async () => repository.getTrackingSettings(),
  );

  api.put(
    "/tracking/settings",
    {
      preHandler: manageSettings,
      schema: {
        operationId: "updateAdminAttendanceTrackingSettings",
        body: updateTrackingSettingsSchema,
        response: {
          200: trackingSettingsSchema,
          422: problemSchema,
          ...authenticatedErrors,
        },
      },
    },
    async (request) => {
      const staff = request.staff!.user;
      return repository.updateTrackingSettings({
        trackingIntervalMinutes: request.body.trackingIntervalMinutes,
        trackingEndTime: request.body.trackingEndTime,
        reason: request.body.reason,
        actorEmail: staff.email,
        audit: auditContext(request, staff),
      });
    },
  );

  api.get(
    "/geofence/points",
    {
      preHandler: read,
      schema: {
        operationId: "listAdminAttendanceGeofencePoints",
        response: {
          200: z.object({ items: z.array(geofencePointSchema) }),
          ...authenticatedErrors,
        },
      },
    },
    async () => ({ items: await repository.listGeofencePoints() }),
  );

  api.post(
    "/geofence/points",
    {
      preHandler: manageSettings,
      schema: {
        operationId: "createAdminAttendanceGeofencePoint",
        body: createGeofencePointSchema,
        response: {
          201: geofencePointSchema,
          422: problemSchema,
          ...authenticatedErrors,
        },
      },
    },
    async (request, reply) => {
      const staff = request.staff!.user;
      const created = await repository.createGeofencePoint({
        name: request.body.name,
        pointType: request.body.pointType,
        scopeType: request.body.scopeType,
        scopeValue: request.body.scopeType === "global" ? null : (request.body.scopeValue ?? null),
        lat: request.body.lat,
        lon: request.body.lon,
        radiusM: request.body.radiusM,
        actorEmail: staff.email,
        audit: auditContext(request, staff),
      });
      return reply.code(201).send(created);
    },
  );

  api.patch(
    "/geofence/points/:id",
    {
      preHandler: manageSettings,
      schema: {
        operationId: "updateAdminAttendanceGeofencePoint",
        params: eventParamsSchema,
        body: updateGeofencePointSchema,
        response: {
          200: geofencePointSchema,
          404: problemSchema,
          422: problemSchema,
          ...authenticatedErrors,
        },
      },
    },
    async (request) => {
      const staff = request.staff!.user;
      const { reason, ...patch } = request.body;
      const updated = await repository.updateGeofencePoint({
        id: request.params.id,
        patch,
        reason,
        audit: auditContext(request, staff),
      });
      if (!updated) {
        throw new ApplicationError(404, "NOT_FOUND", "Geofence point not found", undefined, {
          reason: "ATTENDANCE_GEOFENCE_POINT_NOT_FOUND",
        });
      }
      if (updated === "scope_value_required") {
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          "scopeValue is required for team or user geofence points",
          undefined,
          { reason: "ATTENDANCE_GEOFENCE_SCOPE_VALUE_REQUIRED" },
        );
      }
      return updated;
    },
  );
}
