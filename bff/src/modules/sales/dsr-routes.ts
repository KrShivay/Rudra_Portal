import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { assertRealRequestLocation } from "../../platform/location.js";
import { selectMessageLanguage } from "../../platform/messages/index.js";
import type { AuditWriter } from "../auth/service.js";
import {
  activities,
  activity,
  calendar,
  checkEmployees,
  employee,
  reportDates,
  summaries,
  totals,
} from "./dsr.js";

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
const params = z.object({ employeeId: z.uuid() });
const dates = { fromDate: z.iso.date(), toDate: z.iso.date() };
const range = z.strictObject(dates).partial();
const limit = z.coerce.number().int().min(1).max(100).default(20);
const nextCursor = z.string().nullable();
const snapshot = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

export function registerSalesDsrRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  field: boolean,
  db: Database["db"] | undefined,
  audit: AuditWriter,
) {
  app.addHook("onRequest", async (_, reply) => {
    reply.header("Cache-Control", "no-store");
    assertRealRequestLocation();
  });
  const api = app.withTypeProvider<ZodTypeProvider>();
  const security = field ? [{ fieldBearer: [] }] : [];
  const op = field ? "fieldDsr" : "salesDsr";

  async function read<T>(
    r: FastifyRequest,
    action: string,
    load: (database: Database["db"], viewer: string) => Promise<T>,
  ) {
    if (!db)
      throw new ApplicationError(503, "NOT_READY", "Sales database unavailable", {
        reason: "SALES_DSR_DATABASE_MISSING",
      });
    const actor = r.salesActor;
    if (!actor?.permissions.includes("sales.dsr.read"))
      throw new ApplicationError(403, "SALES_DSR_FORBIDDEN", "Permission denied", {
        reason: "SALES_DSR_READ_DENIED",
      });
    const result = await load(db, actor.employeeId);
    await audit({ requestId: r.id, ip: r.ip, actorId: actor.employeeId, action });
    return result;
  }

  api.get(
    "/",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op + "List",
        querystring: range.extend({
          employeeId: z.uuid().optional(),
          managerId: z.uuid().optional(),
          limit,
          cursor: z.uuid().optional(),
        }),
        response: { 200: z.object({ ...dates, items: z.array(employee), nextCursor }), ...errors },
      },
    },
    async (r) =>
      read(r, "sales.dsr.list", (database, viewer) =>
        database.transaction(async (tx) => {
          const query = r.query;
          const dates = reportDates(query);
          await checkEmployees(tx, viewer, query.employeeId, query.managerId);
          const rows = await summaries(tx, viewer, dates, query);
          const items = rows.slice(0, query.limit);
          return {
            ...dates,
            items,
            nextCursor: rows.length > query.limit ? items.at(-1)!.employeeId : null,
          };
        }, snapshot),
      ),
  );

  api.get(
    "/:employeeId",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op + "Detail",
        params,
        querystring: range,
        response: {
          200: employee.extend({
            ...dates,
            days: z.array(z.object({ date: z.iso.date(), totals })),
          }),
          ...errors,
        },
      },
    },
    async (r) =>
      read(r, "sales.dsr.detail", (database, viewer) =>
        database.transaction(async (tx) => {
          const dates = reportDates(r.query);
          const { employeeId } = r.params;
          await checkEmployees(tx, viewer, employeeId);
          const rows = await summaries(tx, viewer, dates, { employeeId, limit: 1 }, true);
          return { ...dates, ...rows[0]!, days: calendar(dates, rows) };
        }, snapshot),
      ),
  );

  api.get(
    "/:employeeId/activities",
    {
      preHandler: guard,
      schema: {
        security,
        operationId: op + "Activities",
        params,
        querystring: z.strictObject({
          date: z.iso.date().optional(),
          limit,
          cursor: z.string().min(1).max(200).optional(),
        }),
        response: {
          200: z.object({ date: z.iso.date(), items: z.array(activity), nextCursor }),
          ...errors,
        },
      },
    },
    async (r) =>
      read(r, "sales.dsr.activities", (database, viewer) =>
        database.transaction(async (tx) => {
          const dates = reportDates(r.query);
          const { employeeId } = r.params;
          await checkEmployees(tx, viewer, employeeId);
          const page = await activities(
            tx,
            viewer,
            employeeId,
            dates,
            r.query,
            r.salesActor!.permissions,
            selectMessageLanguage(r.headers["accept-language"]),
          );
          return { date: dates.fromDate, ...page };
        }, snapshot),
      ),
  );
}
