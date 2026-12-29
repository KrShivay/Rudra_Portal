import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { salesEmployees } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { assertRealRequestLocation } from "../../platform/location.js";
import { selectMessageLanguage, userMessage } from "../../platform/messages/index.js";
import type { AuditWriter } from "../auth/service.js";
import { istDateString, trackingWindow } from "../sdk/attendance.js";
import type { createSdkAuth } from "../sdk/auth.js";
import { readTrackingSettings } from "../sdk/repository.js";
import { attendanceSummaryItemSchema, partnerSessionResponse } from "../sdk/routes.js";
import { attendanceEvents as events, SALES_CLIENT_ID } from "../sdk/schema.js";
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

export function registerSalesAttendanceRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  field: boolean,
  db: Database["db"] | undefined,
  auth: ReturnType<typeof createSdkAuth>,
  audit: AuditWriter,
) {
  app.addHook("onRequest", async () => assertRealRequestLocation());
  const api = app.withTypeProvider<ZodTypeProvider>();
  const security = field ? [{ fieldBearer: [] }] : [];
  if (field) {
    api.post(
      "/sdk-session",
      {
        preHandler: guard,
        schema: {
          operationId: "fieldAttendanceSdkSession",
          security,
          body: z.strictObject({}).optional(),
          response: {
            201: partnerSessionResponse.extend({
              trackingIntervalMinutes: z.number().int().min(1).max(60),
              trackingEndTime: z.string(),
            }),
            ...errors,
          },
        },
      },
      async (request, reply) => {
        const session = await auth.issueFieldSession(request);
        return reply.header("Cache-Control", "no-store").code(201).send(session);
      },
    );
  }
  api.get(
    "/day",
    {
      preHandler: guard,
      schema: {
        operationId: field ? "fieldAttendanceDay" : "salesAttendanceDay",
        security,
        querystring: z.strictObject({
          employeeId: z.uuid().optional(),
          date: z.iso.date().optional(),
        }),
        response: {
          200: z.object({
            employeeId: z.uuid(),
            employeeName: z.string(),
            employeeCode: z.string(),
            eventDate: z.iso.date(),
            punches: z.array(attendanceSummaryItemSchema),
            open: z.boolean(),
            message: z.string().nullable(),
            serverTime: z.iso.datetime(),
            trackingEndsAt: z.iso.datetime(),
            shouldTrack: z.boolean(),
            trackingIntervalMinutes: z.number().int().min(1).max(60),
            trackingEndTime: z.string(),
          }),
          404: problemSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const viewer = request.salesActor!.employeeId;
      const now = Date.now();
      const eventDate = request.query.date ?? istDateString(now);
      const [rows, trackingSettings] = await Promise.all([
        db!
          .select({
            employeeId: salesEmployees.id,
            employeeName: salesEmployees.fullName,
            employeeCode: salesEmployees.employeeCode,
            eventId: events.id,
            eventType: events.eventType,
            geofenceStatus: events.geofenceStatus,
            status: events.status,
            recordedAt: events.createdAt,
          })
          .from(salesEmployees)
          .leftJoin(
            events,
            and(
              eq(events.clientId, SALES_CLIENT_ID),
              eq(events.subject, sql`${salesEmployees.id}::text`),
              eq(events.eventDate, eventDate),
              inArray(events.status, ["recorded", "corrected"]),
            ),
          )
          .where(
            and(
              eq(salesEmployees.id, request.query.employeeId ?? viewer),
              visibleEmployeePredicate(salesEmployees.id, viewer),
            ),
          )
          .orderBy(asc(events.createdAt)),
        readTrackingSettings(db!, eventDate),
      ]);
      const employeeId = rows[0]?.employeeId;
      if (!employeeId)
        throw new ApplicationError(404, "SALES_ATTENDANCE_NOT_FOUND", "Attendance unavailable", {
          reason: "SALES_ATTENDANCE_HIDDEN_OR_UNKNOWN",
        });
      const employeeName = rows[0]!.employeeName;
      const employeeCode = rows[0]!.employeeCode;
      const punches = rows.flatMap((row) =>
        row.eventId
          ? [
              {
                eventId: row.eventId,
                eventDate,
                eventType: row.eventType!,
                geofenceStatus: row.geofenceStatus!,
                status: row.status!,
                recordedAt: row.recordedAt!.toISOString(),
              },
            ]
          : [],
      );
      const open = punches.at(-1)?.eventType === "check_in";
      await audit({
        requestId: request.id,
        ip: request.ip,
        actorId: viewer,
        action: "sales.attendance.day",
        meta: { employeeId, eventDate },
      });
      return {
        employeeId,
        employeeName,
        employeeCode,
        eventDate,
        punches,
        open,
        message:
          open && eventDate < istDateString(now)
            ? userMessage(
                "SALES_NO_PUNCH_OUT",
                selectMessageLanguage(request.headers["accept-language"]),
              )
            : null,
        ...trackingWindow(
          eventDate,
          open && employeeId === viewer,
          now,
          trackingSettings.trackingEndTime,
        ),
        trackingIntervalMinutes: trackingSettings.trackingIntervalMinutes,
        trackingEndTime: trackingSettings.trackingEndTime,
      };
    },
  );
}
