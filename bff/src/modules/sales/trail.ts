import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { salesEmployees } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { assertRealRequestLocation } from "../../platform/location.js";
import type { AuditWriter } from "../auth/service.js";
import { buildEmployeeTrackingPeriods, detectTrailGaps, istDateString } from "../sdk/attendance.js";
import { readTrackingSettings } from "../sdk/repository.js";
import { attendanceEvents as events, SALES_CLIENT_ID, sdkLocationPoints } from "../sdk/schema.js";
import { visibleEmployeePredicate } from "./visibility.js";

const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  422: problemSchema,
  428: problemSchema,
  429: problemSchema,
  503: problemSchema,
};

const trailPointOutSchema = z.object({
  id: z.uuid(),
  deviceId: z.string(),
  seq: z.number().int().nonnegative(),
  lat: z.number(),
  lon: z.number(),
  accuracyM: z.number(),
  fixTime: z.iso.datetime(),
  provider: z.string(),
  isMock: z.boolean(),
  address: z.string().nullable(),
});

const trackingPeriodOutSchema = z.object({
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
  open: z.boolean(),
});

const trailGapOutSchema = z.object({
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
  durationMinutes: z.number().int().nonnegative(),
});

export function registerSalesTrailRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  field: boolean,
  db: Database["db"] | undefined,
  audit: AuditWriter,
) {
  app.addHook("onRequest", async () => assertRealRequestLocation());
  const api = app.withTypeProvider<ZodTypeProvider>();
  const security = field ? [{ fieldBearer: [] }] : [];

  api.get(
    "/day",
    {
      preHandler: guard,
      schema: {
        operationId: field ? "fieldTrailDay" : "salesTrailDay",
        security,
        querystring: z.strictObject({
          employeeId: z.uuid().optional(),
          date: z.iso.date().optional(),
          limit: z.coerce.number().int().min(1).max(500).default(500),
          offset: z.coerce.number().int().min(0).default(0),
        }),
        response: {
          200: z.object({
            employeeId: z.uuid(),
            eventDate: z.iso.date(),
            trackingIntervalMinutes: z.number().int().min(1).max(60),
            trackingEndTime: z.string(),
            total: z.number().int().nonnegative(),
            limit: z.number().int().positive(),
            offset: z.number().int().nonnegative(),
            points: z.array(trailPointOutSchema),
            periods: z.array(trackingPeriodOutSchema),
            gaps: z.array(trailGapOutSchema),
          }),
          404: problemSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const viewer = request.salesActor!.employeeId;
      const nowMs = Date.now();
      const eventDate = request.query.date ?? istDateString(nowMs);
      const targetId = request.query.employeeId ?? viewer;

      const [employee] = await db!
        .select({ id: salesEmployees.id })
        .from(salesEmployees)
        .where(
          and(eq(salesEmployees.id, targetId), visibleEmployeePredicate(salesEmployees.id, viewer)),
        )
        .limit(1);

      if (!employee) {
        throw new ApplicationError(404, "SALES_TRAIL_NOT_FOUND", "Location trail unavailable", {
          reason: "SALES_TRAIL_HIDDEN_OR_UNKNOWN",
        });
      }

      const dayStartMs = Date.parse(`${eventDate}T00:00:00+05:30`);
      const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;
      const isToday = eventDate === istDateString(nowMs);

      const [trackingSettings, punches, allPoints] = await Promise.all([
        readTrackingSettings(db!, eventDate),
        db!
          .select({
            eventType: events.eventType,
            createdAt: events.createdAt,
          })
          .from(events)
          .where(
            and(
              eq(events.clientId, SALES_CLIENT_ID),
              eq(events.subject, employee.id),
              eq(events.eventDate, eventDate),
              inArray(events.status, ["recorded", "corrected"]),
            ),
          )
          .orderBy(asc(events.createdAt)),
        db!
          .select({
            id: sdkLocationPoints.id,
            deviceId: sdkLocationPoints.deviceId,
            seq: sdkLocationPoints.seq,
            lat: sdkLocationPoints.lat,
            lon: sdkLocationPoints.lon,
            accuracyM: sdkLocationPoints.accuracy,
            fixTime: sdkLocationPoints.fixTime,
            provider: sdkLocationPoints.provider,
            isMock: sdkLocationPoints.isMock,
            address: sdkLocationPoints.address,
          })
          .from(sdkLocationPoints)
          .where(
            and(
              eq(sdkLocationPoints.clientId, SALES_CLIENT_ID),
              eq(sdkLocationPoints.subject, employee.id),
              gte(sdkLocationPoints.fixTime, new Date(dayStartMs)),
              lt(sdkLocationPoints.fixTime, new Date(dayEndMs)),
            ),
          )
          .orderBy(asc(sdkLocationPoints.fixTime), asc(sdkLocationPoints.seq)),
      ]);

      const periods = buildEmployeeTrackingPeriods(
        punches,
        eventDate,
        trackingSettings.trackingEndTime,
        isToday ? nowMs : undefined,
      );
      const gaps = detectTrailGaps(
        periods,
        allPoints.map((p) => p.fixTime.getTime()),
        trackingSettings.trackingIntervalMinutes,
      );
      const pagedPoints = allPoints.slice(
        request.query.offset,
        request.query.offset + request.query.limit,
      );

      await audit({
        requestId: request.id,
        ip: request.ip,
        actorId: viewer,
        action: "sales.trail.day",
        meta: {
          employeeId: employee.id,
          eventDate,
          total: allPoints.length,
          returned: pagedPoints.length,
          gapCount: gaps.length,
        },
      });

      return {
        employeeId: employee.id,
        eventDate,
        trackingIntervalMinutes: trackingSettings.trackingIntervalMinutes,
        trackingEndTime: trackingSettings.trackingEndTime,
        total: allPoints.length,
        limit: request.query.limit,
        offset: request.query.offset,
        points: pagedPoints.map((p) => ({
          id: p.id,
          deviceId: p.deviceId,
          seq: p.seq,
          lat: p.lat,
          lon: p.lon,
          accuracyM: p.accuracyM,
          fixTime: p.fixTime.toISOString(),
          provider: p.provider,
          isMock: p.isMock,
          address: p.address,
        })),
        periods: periods.map((period) => ({
          startedAt: new Date(period.startedAtMs).toISOString(),
          endedAt: new Date(period.endedAtMs).toISOString(),
          open: period.open,
        })),
        gaps,
      };
    },
  );
}
