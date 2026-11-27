import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import {
  paymentServiceCodes,
  paymentServiceCodeSchema,
  type TransactionState,
} from "../../core/contract/schemas.js";
import type { Database } from "../../platform/db.js";
import {
  banners,
  notices,
  serviceCatalogue,
  serviceIncidents,
  transactions,
} from "../../platform/db-schema.js";
import { transactionView } from "../transactions/repository.js";

export function createDashboardRepository(db: Database["db"]) {
  const now = sql`now()`;
  const published = (table: typeof banners | typeof notices) =>
    and(
      eq(table.active, true),
      lte(table.startsAt, now),
      or(isNull(table.endsAt), gt(table.endsAt, now)),
    );

  return {
    summaryRows(agentId: string, from: Date, until: Date) {
      const { service, state, amount, createdAt } = transactions;
      const date = sql<string>`to_char(${createdAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`;
      const stateCount = (value: TransactionState) =>
        sql`count(*) filter (where ${state} = ${value})`.mapWith(Number);
      return db
        .select({
          date,
          service: sql`${service}`.mapWith(paymentServiceCodeSchema.parse),
          volume: sql`sum(${amount})`.mapWith(Number),
          count: count(),
          success: stateCount("success"),
          pending: stateCount("pending"),
          failed: stateCount("failed"),
          reversed: stateCount("reversed"),
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.agentId, agentId),
            gte(createdAt, from),
            lt(createdAt, until),
            inArray(service, paymentServiceCodes),
            gt(amount, 0),
          ),
        )
        .groupBy(date, service);
    },
    tiles: () =>
      db
        .select({
          code: serviceCatalogue.code,
          titleKey: serviceCatalogue.titleKey,
          icon: serviceCatalogue.icon,
          route: serviceCatalogue.route,
          remote: serviceCatalogue.remote,
        })
        .from(serviceCatalogue)
        .where(eq(serviceCatalogue.enabled, true))
        .orderBy(asc(serviceCatalogue.sortOrder), asc(serviceCatalogue.code)),
    activeIncidents: (asOf: Date = new Date()) =>
      db
        .select({
          serviceCode: serviceIncidents.serviceCode,
          status: serviceIncidents.status,
          message: serviceIncidents.message,
        })
        .from(serviceIncidents)
        .where(
          and(
            lte(serviceIncidents.startsAt, asOf),
            or(isNull(serviceIncidents.endsAt), gt(serviceIncidents.endsAt, asOf)),
          ),
        ),
    banners: () =>
      db
        .select({
          id: banners.id,
          title: banners.title,
          body: banners.body,
          linkRoute: banners.linkRoute,
        })
        .from(banners)
        .where(published(banners))
        .orderBy(asc(banners.sortOrder), desc(banners.updatedAt))
        .limit(5),
    notices: () =>
      db
        .select({
          id: notices.id,
          title: notices.title,
          body: notices.body,
          severity: notices.severity,
          publishedAt: notices.startsAt,
        })
        .from(notices)
        .where(published(notices))
        .orderBy(
          sql`case ${notices.severity} when 'critical' then 0 when 'warning' then 1 else 2 end`,
          desc(notices.updatedAt),
        )
        .limit(5),
    async recentTransactions(agentId: string) {
      const rows = await db
        .select()
        .from(transactions)
        .where(eq(transactions.agentId, agentId))
        .orderBy(desc(transactions.createdAt), desc(transactions.id))
        .limit(5);
      return rows.map(transactionView);
    },
  };
}
