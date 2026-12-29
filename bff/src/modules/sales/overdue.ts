import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import {
  salesEmployees as employees,
  salesOverdueLoans as loans,
  salesOverdueLoanHistory as figures,
  salesVisits as visits,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { MessageLanguage } from "../../platform/messages/catalogue.js";
import type { FieldMessage } from "../../platform/messages/index.js";
import type { RequestGeo } from "../../platform/request-geo.js";
import { unseal } from "../../platform/sealed.js";
import { sdkFiles, sdkOptionItems as items, sdkOptionLists as lists } from "../sdk/schema.js";
import { maskLeadMobile } from "./leads.js";
import { ownLineEmployeePredicate, visibleEmployeePredicate } from "./visibility.js";
import {
  canonicalJson,
  canRecordVisitForSubject,
  claimSdkImageFile,
  haversineMeters,
  type AuditContext,
  type VisitActor,
  type createSalesVisitsService,
} from "./visits.js";

type Db = Database["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Loan = typeof loans.$inferSelect;
type Capture = typeof visits.$inferSelect;
type Person = { name: string; code: string };
type Page = { limit: number; cursor?: string };
type Filters = Page & {
  query?: string;
  ownerId?: string;
  minDpd?: number;
  maxDpd?: number;
  disbursalMonth?: string;
  notContactedSince?: string;
};
type Input = {
  ownerId: string;
  outcome: string;
  paymentMade: boolean;
  paymentAmountPaise?: number | null;
  paymentProofFileId?: string | null;
  nonPaymentReason?: string | null;
  remarks?: string | null;
  nextVisitAt?: string | null;
  shopPhotoFileId?: string;
  shopAddress?: string | null;
  pincode?: string | null;
  alternateMobile?: string | null;
};
const outcomes = "overdueCallOutcomeData";
const reasons = "nonPaymentReasonData";

function cursor(value: number | string, id: string) {
  return Buffer.from(JSON.stringify([value, id])).toString("base64url");
}
function parseCursor<T extends string | number>(raw: string, schema: z.ZodType<T>) {
  try {
    return z.tuple([schema, z.uuid()]).parse(JSON.parse(Buffer.from(raw, "base64url").toString()));
  } catch {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid paging cursor", {
      reason: "SALES_OVERDUE_CURSOR_INVALID",
      fieldErrors: { cursor: "FIELD_VISIT_CURSOR" },
    });
  }
}
function summary(loan: Loan, owner: Person) {
  return {
    id: loan.id,
    loanId: loan.loanId,
    customerName: loan.customerName,
    customerMobileMasked: maskLeadMobile(loan.customerMobile),
    shopName: loan.shopName,
    customerType: loan.customerType,
    ownerEmployeeId: loan.assignedEmployeeId,
    ownerName: owner.name,
    ownerEmployeeCode: owner.code,
    dpd: loan.dpd,
    overdueAmountPaise: loan.overdueAmountPaise,
    ediPaise: loan.ediPaise,
    disbursalDate: loan.disbursalDate,
    asOfDate: loan.asOfDate,
    listed: loan.listed,
  };
}
function interaction(
  row: Capture,
  contact: boolean,
  employee: Person,
  label: (list: string, value: string) => string,
) {
  return {
    id: row.id,
    interactionType: row.interactionType,
    employeeName: employee.name,
    employeeCode: employee.code,
    outcome: row.outcome,
    outcomeLabel: label(outcomes, row.outcome),
    remarks: row.remarks,
    nextVisitAt: row.nextVisitAt?.toISOString() ?? null,
    paymentMade: row.paymentMade,
    paymentAmountPaise: row.paymentAmountPaise,
    hasPaymentProof: !!row.paymentProofFileId,
    hasShopPhoto: !!row.shopPhotoFileId,
    nonPaymentReason: row.nonPaymentReason,
    nonPaymentReasonLabel: row.nonPaymentReason && label(reasons, row.nonPaymentReason),
    shopAddress: row.shopAddress,
    pincode: row.pincode,
    alternateMobile: contact ? row.alternateMobile : null,
    latitude: row.latitude,
    longitude: row.longitude,
    accuracyM: row.accuracyM,
    locationFixAt: row.locationFixAt?.toISOString() ?? null,
    distanceM: row.distanceM,
    createdAt: row.createdAt.toISOString(),
  };
}
const person = { name: employees.fullName, code: employees.employeeCode };
/** Saved records keep their label after an option is disabled. */
async function labels(db: Db | Tx, language: MessageLanguage) {
  const rows = await db
    .select({ key: items.listKey, value: items.value, en: items.labelEn, hi: items.labelHi })
    .from(items)
    .where(inArray(items.listKey, [outcomes, reasons]));
  return (list: string, value: string) => {
    const row = rows.find((r) => r.key === list && r.value === value);
    return row ? (language === "hi" && row.hi ? row.hi : row.en) : value;
  };
}
async function options(db: Db | Tx, language: MessageLanguage) {
  const rows = await db
    .select({
      key: items.listKey,
      value: items.value,
      en: items.labelEn,
      hi: items.labelHi,
      requiresNextDate: items.requiresNextDate,
      sort: items.sort,
    })
    .from(items)
    .innerJoin(lists, eq(items.listKey, lists.key))
    .where(
      and(
        inArray(items.listKey, [outcomes, reasons]),
        eq(items.status, "active"),
        eq(lists.status, "active"),
      ),
    )
    .orderBy(asc(items.sort), asc(items.labelEn));
  const list = (key: string) =>
    rows
      .filter((r) => r.key === key)
      .map((r) => ({
        value: r.value,
        label: language === "hi" && r.hi ? r.hi : r.en,
        requiresNextDate: r.requiresNextDate,
        sort: r.sort,
      }));
  return { outcomes: list(outcomes), nonPaymentReasons: list(reasons) };
}
async function visibleLoan(db: Db | Tx, actor: VisitActor, id: string) {
  const [row] = await db
    .select({
      loan: loans,
      owner: person,
      own: ownLineEmployeePredicate(loans.assignedEmployeeId, actor.employeeId),
    })
    .from(loans)
    .innerJoin(employees, eq(employees.id, loans.assignedEmployeeId))
    .where(
      and(eq(loans.id, id), visibleEmployeePredicate(loans.assignedEmployeeId, actor.employeeId)),
    );
  if (!row)
    throw new ApplicationError(
      404,
      "SALES_OVERDUE_NOT_FOUND",
      "Loan not available to this viewer",
      { reason: "SALES_OVERDUE_HIDDEN_OR_UNKNOWN" },
    );
  return {
    loan: row.loan,
    owner: row.owner,
    canRecordVisit: canRecordVisitForSubject({
      subjectType: "overdue_loan",
      permissions: actor.permissions,
      inOwnLine: row.own,
      listed: row.loan.listed,
    }),
  };
}

export function createSalesOverdueService({
  db: database,
  keyring,
  audit,
  clock = () => new Date(),
}: Parameters<typeof createSalesVisitsService>[0]) {
  function db() {
    if (!database)
      throw new ApplicationError(503, "NOT_READY", "Sales database unavailable", {
        reason: "SALES_OVERDUE_DATABASE_MISSING",
      });
    return database;
  }
  async function list(actor: VisitActor, input: Filters, ctx: AuditContext) {
    const { limit, minDpd, maxDpd, ownerId, query, disbursalMonth, notContactedSince } = input;
    const where = [
      eq(loans.listed, true),
      visibleEmployeePredicate(loans.assignedEmployeeId, actor.employeeId),
    ];
    if (ownerId) where.push(eq(loans.assignedEmployeeId, ownerId));
    if (minDpd !== undefined && maxDpd !== undefined && minDpd > maxDpd)
      throw new ApplicationError(422, "VALIDATION_ERROR", "Reversed DPD range", {
        reason: "SALES_OVERDUE_DPD_RANGE",
        fieldErrors: { maxDpd: "FIELD_OVERDUE_DPD" },
      });
    if (minDpd !== undefined) where.push(sql`${loans.dpd} >= ${minDpd}`);
    if (maxDpd !== undefined) where.push(sql`${loans.dpd} <= ${maxDpd}`);
    if (disbursalMonth)
      where.push(sql`to_char(${loans.disbursalDate},'YYYY-MM') = ${disbursalMonth}`);
    if (notContactedSince)
      where.push(
        sql`not exists (select 1 from sales.visits v where v.subject_type='overdue_loan' and v.subject_id=${loans.id} and coalesce(v.location_fix_at,v.created_at)>=${notContactedSince + "T00:00:00+05:30"}::timestamptz)`,
      );
    if (query) {
      const pattern = "%" + query.replace(/[\\%_]/g, "\\$&") + "%";
      where.push(
        sql`(${loans.customerName} ilike ${pattern} or ${loans.shopName} ilike ${pattern} or ${loans.loanId} ilike ${pattern} or ${loans.customerMobile} = ${query})`,
      );
    }
    if (input.cursor) {
      const [dpd, id] = parseCursor(input.cursor, z.number().int().nonnegative().max(2147483647));
      where.push(sql`(${loans.dpd},${loans.id}) < (${dpd},${id}::uuid)`);
    }
    const rows = await db()
      .select({ loan: loans, owner: person })
      .from(loans)
      .innerJoin(employees, eq(employees.id, loans.assignedEmployeeId))
      .where(and(...where))
      .orderBy(desc(loans.dpd), desc(loans.id))
      .limit(limit + 1);
    const last = rows[limit - 1]?.loan;
    const page = rows.slice(0, limit).map((row) => summary(row.loan, row.owner));
    await audit({
      ...ctx,
      actorId: actor.employeeId,
      action: query ? "sales.overdue.search" : "sales.overdue.list",
      meta: { returned: page.length },
    });
    return {
      items: page,
      limit,
      nextCursor: last && rows.length > limit ? cursor(last.dpd, last.id) : null,
    };
  }

  async function detail(actor: VisitActor, id: string, ctx: AuditContext) {
    const { loan, owner, canRecordVisit } = await visibleLoan(db(), actor, id);
    await audit({
      ...ctx,
      actorId: actor.employeeId,
      action: "sales.overdue.detail",
      meta: { id },
    });
    return {
      ...summary(loan, owner),
      canRecordVisit,
      customerMobile: canRecordVisit ? loan.customerMobile : null,
      alternateMobile: canRecordVisit ? loan.alternateMobile : null,
      shopAddress: loan.shopAddress,
      pincode: loan.pincode,
      latitude: loan.latitude,
      longitude: loan.longitude,
      lender: loan.lender,
      loanAmountPaise: loan.loanAmountPaise,
      lastPaymentDate: loan.lastPaymentDate,
      agentCode: loan.agentCode,
    };
  }

  async function history(
    actor: VisitActor,
    id: string,
    page: Page,
    language: MessageLanguage,
    ctx: AuditContext,
  ) {
    const result = await db().transaction(
      async (tx) => {
        const { canRecordVisit } = await visibleLoan(tx, actor, id);
        const where = [eq(visits.subjectType, "overdue_loan"), eq(visits.subjectId, id)];
        const time = sql`date_trunc('milliseconds',${visits.createdAt})`;
        if (page.cursor) {
          const [date, key] = parseCursor(page.cursor, z.iso.datetime());
          where.push(sql`(${time},${visits.id}) < (${date}::timestamptz,${key}::uuid)`);
        }
        const rows = await tx
          .select({ visit: visits, employee: person })
          .from(visits)
          .innerJoin(employees, eq(employees.id, visits.employeeId))
          .where(and(...where))
          .orderBy(desc(time), desc(visits.id))
          .limit(page.limit + 1);
        const last = rows[page.limit - 1]?.visit;
        const label = await labels(tx, language);
        const figureHistory = await tx
          .select({
            asOfDate: figures.asOfDate,
            overdueAmountPaise: figures.overdueAmountPaise,
            dpd: figures.dpd,
            listed: figures.listed,
          })
          .from(figures)
          .where(
            and(
              eq(figures.overdueLoanId, id),
              sql`${figures.eventType} <> 'deactivation_transfer'`,
            ),
          )
          .orderBy(desc(figures.createdAt), desc(figures.id));
        return {
          items: rows
            .slice(0, page.limit)
            .map((row) => interaction(row.visit, canRecordVisit, row.employee, label)),
          limit: page.limit,
          nextCursor:
            last && rows.length > page.limit ? cursor(last.createdAt.toISOString(), last.id) : null,
          figureHistory,
        };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
    await audit({
      ...ctx,
      actorId: actor.employeeId,
      action: "sales.overdue.history",
      meta: { id, returned: result.items.length },
    });
    return result;
  }

  async function photo(actor: VisitActor, id: string, kind: "proof" | "shop", ctx: AuditContext) {
    const [file] = await db()
      .select({ mime: sdkFiles.mime, dataEnc: sdkFiles.dataEnc })
      .from(visits)
      .innerJoin(loans, eq(loans.id, visits.subjectId))
      .innerJoin(
        sdkFiles,
        eq(sdkFiles.id, kind === "proof" ? visits.paymentProofFileId : visits.shopPhotoFileId),
      )
      .where(
        and(
          eq(visits.id, id),
          eq(visits.subjectType, "overdue_loan"),
          visibleEmployeePredicate(loans.assignedEmployeeId, actor.employeeId),
        ),
      );
    if (!file?.dataEnc)
      throw new ApplicationError(404, "SALES_OVERDUE_NOT_FOUND", "Photo unavailable", {
        reason: "SALES_OVERDUE_PHOTO_HIDDEN_OR_UNKNOWN",
      });
    await audit({
      ...ctx,
      actorId: actor.employeeId,
      action: "sales.overdue.photo",
      meta: { id, kind },
    });
    return { mime: file.mime, buffer: Buffer.from(unseal(keyring, file.dataEnc), "base64") };
  }

  async function capture(
    actor: VisitActor,
    id: string,
    kind: "call" | "visit",
    input: Input,
    clientKey: string,
    geo: RequestGeo,
    language: MessageLanguage,
    ctx: AuditContext,
  ) {
    const requestHash = createHash("sha256")
      .update(canonicalJson({ id, kind, input }))
      .digest("hex");
    const result = await db().transaction(async (tx) => {
      const [employee] = await tx
        .select({ ...person, status: employees.status })
        .from(employees)
        .where(eq(employees.id, actor.employeeId))
        .for("no key update");
      if (employee?.status !== "active")
        throw new ApplicationError(403, "SALES_OVERDUE_FORBIDDEN", "Inactive employee", {
          reason: "SALES_OVERDUE_INACTIVE",
        });
      // The employee lock serializes every use of this employee's key, including ordinary visits.
      const [existing] = await tx
        .select()
        .from(visits)
        .where(and(eq(visits.employeeId, actor.employeeId), eq(visits.clientKey, clientKey)));
      if (existing) {
        if (existing.requestHash !== requestHash)
          throw new ApplicationError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "Different capture for this key",
            { reason: "SALES_OVERDUE_KEY_CONFLICT" },
          );
        // Their own saved record: a retry gets it even if the loan has since moved away.
        return {
          capture: interaction(existing, true, employee, await labels(tx, language)),
          replayed: true,
        };
      }
      await tx.execute(sql`select sales.lock_overdue_loan(${id}::uuid)`);
      const { loan, canRecordVisit } = await visibleLoan(tx, actor, id);
      if (!loan.listed || loan.assignedEmployeeId !== input.ownerId)
        throw new ApplicationError(409, "SALES_OVERDUE_CHANGED", "Loan removed or reassigned", {
          reason: "SALES_OVERDUE_STALE_ASSIGNMENT",
        });
      if (!canRecordVisit)
        throw new ApplicationError(403, "SALES_OVERDUE_FORBIDDEN", "Read-only loan", {
          reason: "SALES_OVERDUE_READ_ONLY",
        });

      const choices = await options(tx, "en");
      const outcome = choices.outcomes.find((o) => o.value === input.outcome);
      const fieldErrors: Record<string, FieldMessage> = {};
      if (!outcome) fieldErrors.outcome = "FIELD_OVERDUE_OUTCOME";
      if (outcome?.requiresNextDate && !input.nextVisitAt)
        fieldErrors.nextVisitAt = "FIELD_OVERDUE_NEXT";
      if (input.paymentMade) {
        if (!input.paymentAmountPaise || input.paymentAmountPaise <= 0)
          fieldErrors.paymentAmountPaise = "FIELD_OVERDUE_AMOUNT";
        if (!input.paymentProofFileId) fieldErrors.paymentProofFileId = "FIELD_OVERDUE_PROOF";
        if (input.nonPaymentReason != null) fieldErrors.nonPaymentReason = "FIELD_OVERDUE_PAID";
      } else {
        if (!choices.nonPaymentReasons.some((r) => r.value === input.nonPaymentReason))
          fieldErrors.nonPaymentReason = "FIELD_OVERDUE_REASON";
        if (!input.remarks?.trim()) fieldErrors.remarks = "FIELD_OVERDUE_REMARKS";
        if (input.paymentAmountPaise != null)
          fieldErrors.paymentAmountPaise = "FIELD_OVERDUE_UNPAID";
        if (input.paymentProofFileId != null)
          fieldErrors.paymentProofFileId = "FIELD_OVERDUE_UNPAID";
      }
      if (kind === "visit" && !input.shopPhotoFileId)
        fieldErrors.shopPhotoFileId = "FIELD_VISIT_SHOP_PHOTO";
      if (Object.keys(fieldErrors).length)
        throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid overdue capture", {
          reason: "SALES_OVERDUE_INVALID_CAPTURE",
          fieldErrors,
        });
      const now = clock();
      if (input.shopPhotoFileId)
        await claimSdkImageFile(
          tx,
          input.shopPhotoFileId,
          actor.employeeId,
          now,
          () =>
            new ApplicationError(422, "VALIDATION_ERROR", "Invalid shop photo", {
              reason: "SALES_OVERDUE_INVALID_SHOP_PHOTO",
              fieldErrors: { shopPhotoFileId: "FIELD_VISIT_SHOP_PHOTO" },
            }),
        );
      if (input.paymentProofFileId)
        await claimSdkImageFile(
          tx,
          input.paymentProofFileId,
          actor.employeeId,
          now,
          () =>
            new ApplicationError(422, "VALIDATION_ERROR", "Invalid payment proof", {
              reason: "SALES_OVERDUE_INVALID_PROOF",
              fieldErrors: { paymentProofFileId: "FIELD_OVERDUE_PROOF" },
            }),
        );
      const distanceM =
        kind === "visit" && loan.latitude !== null && loan.longitude !== null
          ? Math.round(haversineMeters(loan.latitude, loan.longitude, geo.latitude, geo.longitude))
          : null;
      const [saved] = await tx
        .insert(visits)
        .values({
          employeeId: actor.employeeId,
          subjectType: "overdue_loan",
          subjectId: id,
          interactionType: kind,
          clientKey,
          requestHash,
          createdAt: now,
          latitude: geo.latitude,
          longitude: geo.longitude,
          accuracyM: geo.accuracyM,
          locationFixAt: new Date(geo.fixAt),
          distanceM,
          shopPhotoFileId: input.shopPhotoFileId,
          shopAddress: input.shopAddress,
          pincode: input.pincode,
          alternateMobile: input.alternateMobile,
          outcome: input.outcome,
          remarks: input.remarks,
          nextVisitAt: input.nextVisitAt ? new Date(input.nextVisitAt) : null,
          paymentMade: input.paymentMade,
          paymentAmountPaise: input.paymentAmountPaise,
          paymentProofFileId: input.paymentProofFileId,
          nonPaymentReason: input.nonPaymentReason,
        })
        .returning();
      return {
        capture: interaction(saved!, true, employee, await labels(tx, language)),
        replayed: false,
      };
    });
    if (!result.replayed)
      await audit({
        ...ctx,
        actorId: actor.employeeId,
        action: "sales.overdue.capture",
        meta: { id: result.capture.id, kind },
      });
    return result;
  }
  return {
    list,
    detail,
    history,
    photo,
    capture,
    options: (language: MessageLanguage) => options(db(), language),
  };
}
