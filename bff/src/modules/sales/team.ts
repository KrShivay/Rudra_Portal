import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { salesEmployees, salesLevels } from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { assertRealRequestLocation } from "../../platform/location.js";
import type { AuditWriter } from "../auth/service.js";
import { istDateString } from "../sdk/attendance.js";
import { attendanceEvents, SALES_CLIENT_ID } from "../sdk/schema.js";
import { ownLineEmployeePredicate, visibleEmployeePredicate } from "./visibility.js";

const uuid = z.uuid();

const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  422: problemSchema,
  428: problemSchema,
  429: problemSchema,
  503: problemSchema,
};

const teamItemSchema = z.object({
  employeeId: uuid,
  employeeCode: z.string(),
  name: z.string(),
  levelLabel: z.string(),
  managerId: uuid.nullable(),
  managerName: z.string().nullable(),
  status: z.enum(["active", "inactive"]),
  relation: z.enum(["self", "own_line", "tail"]),
  directReports: z.number().int().nonnegative(),
  attendanceToday: z.object({
    state: z.enum(["none", "in", "out"]),
    firstInAt: z.iso.datetime().nullable(),
    lastOutAt: z.iso.datetime().nullable(),
  }),
});

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function registerSalesTeamRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  fieldSurface: boolean,
  db: Database["db"] | undefined,
  audit: AuditWriter,
) {
  app.addHook("onRequest", async () => assertRealRequestLocation());
  const api = app.withTypeProvider<ZodTypeProvider>();
  const security = fieldSurface ? [{ fieldBearer: [] }] : [];

  api.get(
    "/",
    {
      preHandler: guard,
      schema: {
        operationId: fieldSurface ? "fieldTeamList" : "salesTeamList",
        security,
        querystring: z.strictObject({
          search: z.string().trim().min(2).max(100).optional(),
          managerId: uuid.optional(),
          status: z.enum(["active", "inactive", "all"]).default("active"),
          limit: z.coerce.number().int().min(1).max(100).default(20),
          offset: z.coerce.number().int().min(0).default(0),
        }),
        response: {
          200: z.object({
            total: z.number().int().nonnegative(),
            limit: z.number().int().positive(),
            offset: z.number().int().nonnegative(),
            items: z.array(teamItemSchema),
          }),
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      if (!db) {
        throw new ApplicationError(503, "NOT_READY", "Sales database unavailable", {
          reason: "SALES_TEAM_DATABASE_MISSING",
        });
      }

      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.team.read")) {
        throw new ApplicationError(403, "SALES_TEAM_FORBIDDEN", "Permission denied", {
          reason: "SALES_TEAM_LIST_FORBIDDEN",
        });
      }

      const viewer = actor.employeeId;
      const { search, managerId, status, limit, offset } = request.query;

      if (managerId) {
        const [visibleManager] = await db
          .select({ id: salesEmployees.id })
          .from(salesEmployees)
          .where(
            and(
              eq(salesEmployees.id, managerId),
              visibleEmployeePredicate(salesEmployees.id, viewer),
            ),
          )
          .limit(1);

        if (!visibleManager) {
          throw new ApplicationError(404, "SALES_TEAM_MANAGER_NOT_FOUND", "Manager not found", {
            reason: "SALES_TEAM_MANAGER_HIDDEN_OR_UNKNOWN",
          });
        }
      }

      const conditions = [visibleEmployeePredicate(salesEmployees.id, viewer)];
      if (status !== "all") {
        conditions.push(eq(salesEmployees.status, status));
      }
      if (managerId) {
        conditions.push(eq(salesEmployees.managerId, managerId));
      }
      if (search) {
        const pattern = `%${escapeLike(search)}%`;
        conditions.push(
          or(
            sql`${salesEmployees.fullName} ILIKE ${pattern} ESCAPE '\\'`,
            sql`${salesEmployees.employeeCode} ILIKE ${pattern} ESCAPE '\\'`,
          )!,
        );
      }

      const where = and(...conditions);
      const mgr = alias(salesEmployees, "mgr");

      const [countRows, rows] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(salesEmployees)
          .where(where),
        db
          .select({
            id: salesEmployees.id,
            employeeCode: salesEmployees.employeeCode,
            fullName: salesEmployees.fullName,
            levelLabel: salesLevels.label,
            managerId: mgr.id,
            managerName: mgr.fullName,
            status: salesEmployees.status,
            inOwnLine: ownLineEmployeePredicate(salesEmployees.id, viewer),
          })
          .from(salesEmployees)
          .innerJoin(salesLevels, eq(salesLevels.id, salesEmployees.levelId))
          .leftJoin(
            mgr,
            and(eq(mgr.id, salesEmployees.managerId), visibleEmployeePredicate(mgr.id, viewer)),
          )
          .where(where)
          .orderBy(asc(salesLevels.rank), asc(salesEmployees.fullName), asc(salesEmployees.id))
          .limit(limit)
          .offset(offset),
      ]);

      const pageIds = rows.map((r) => r.id);
      const todayIst = istDateString(Date.now());

      const directReportCounts = new Map<string, number>();
      const attendanceMap = new Map<
        string,
        { state: "none" | "in" | "out"; firstInAt: string | null; lastOutAt: string | null }
      >();

      if (pageIds.length > 0) {
        const [reportRows, punchRows] = await Promise.all([
          db
            .select({
              managerId: salesEmployees.managerId,
              cnt: sql<number>`count(*)::int`,
            })
            .from(salesEmployees)
            .where(
              and(
                inArray(salesEmployees.managerId, pageIds),
                eq(salesEmployees.status, "active"),
                visibleEmployeePredicate(salesEmployees.id, viewer),
              ),
            )
            .groupBy(salesEmployees.managerId),
          db
            .select({
              subject: attendanceEvents.subject,
              eventType: attendanceEvents.eventType,
              createdAt: attendanceEvents.createdAt,
            })
            .from(attendanceEvents)
            .where(
              and(
                eq(attendanceEvents.clientId, SALES_CLIENT_ID),
                inArray(attendanceEvents.subject, pageIds),
                eq(attendanceEvents.eventDate, todayIst),
                inArray(attendanceEvents.status, ["recorded", "corrected"]),
              ),
            )
            .orderBy(asc(attendanceEvents.createdAt)),
        ]);

        for (const r of reportRows) {
          if (r.managerId) directReportCounts.set(r.managerId, r.cnt);
        }

        const punchesBySubject = new Map<string, Array<{ eventType: string; createdAt: Date }>>();
        for (const p of punchRows) {
          const list = punchesBySubject.get(p.subject) ?? [];
          list.push({ eventType: p.eventType, createdAt: p.createdAt });
          punchesBySubject.set(p.subject, list);
        }

        for (const id of pageIds) {
          const list = punchesBySubject.get(id) ?? [];
          if (list.length === 0) {
            attendanceMap.set(id, { state: "none", firstInAt: null, lastOutAt: null });
          } else {
            const firstIn = list.find((e) => e.eventType === "check_in");
            const lastOut = [...list].reverse().find((e) => e.eventType === "check_out");
            const lastEvent = list.at(-1)!;
            attendanceMap.set(id, {
              state: lastEvent.eventType === "check_in" ? "in" : "out",
              firstInAt: firstIn ? firstIn.createdAt.toISOString() : null,
              lastOutAt: lastOut ? lastOut.createdAt.toISOString() : null,
            });
          }
        }
      }

      await audit({
        requestId: request.id,
        ip: request.ip,
        actorId: viewer,
        action: "sales.team.list",
        meta: {
          total: countRows[0]?.count ?? 0,
          returned: rows.length,
        },
      });

      return {
        total: countRows[0]?.count ?? 0,
        limit,
        offset,
        items: rows.map((r) => ({
          employeeId: r.id,
          employeeCode: r.employeeCode,
          name: r.fullName,
          levelLabel: r.levelLabel,
          managerId: r.managerId ?? null,
          managerName: r.managerName ?? null,
          status: r.status as "active" | "inactive",
          relation: (r.id === viewer ? "self" : r.inOwnLine ? "own_line" : "tail") as
            "self" | "own_line" | "tail",
          directReports: directReportCounts.get(r.id) ?? 0,
          attendanceToday: attendanceMap.get(r.id) ?? {
            state: "none",
            firstInAt: null,
            lastOutAt: null,
          },
        })),
      };
    },
  );
}
