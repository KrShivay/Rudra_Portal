import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { salesEmployees, salesLeadEvents, salesLeads } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import type { createKeyring } from "../../platform/keyring.js";
import type { MessageLanguage } from "../../platform/messages/catalogue.js";
import type { FieldMessage } from "../../platform/messages/index.js";
import type { RequestGeo } from "../../platform/request-geo.js";
import { unseal } from "../../platform/sealed.js";
import type { AuditWriter } from "../auth/service.js";
import { istDateString } from "../sdk/attendance.js";
import { SALES_CLIENT_ID, sdkFiles, sdkOptionItems, sdkOptionLists } from "../sdk/schema.js";
import {
  isPgUniqueViolation,
  OPEN_LEAD_STATUSES,
  PRE_KYC_EDITABLE_STATUSES,
  SEARCHABLE_PRE_KYC_STATUSES,
  transitionLeadStatus,
  type LeadStatus,
} from "./leads-status.js";
import { canRecordVisitForSubject } from "./visits.js";
import { ownLineEmployeePredicate, visibleEmployeePredicate } from "./visibility.js";

const LEAD_OPTION_LIST_KEYS = [
  "businessTypeData",
  "businessPotentialData",
  "businessUpsellingData",
] as const;
export type LeadOptionListKey = (typeof LEAD_OPTION_LIST_KEYS)[number];

const RMN_RE = /^[6-9][0-9]{9}$/;
const PINCODE_RE = /^[0-9]{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_REMAP_BATCH = 100;

type Tx = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];

export function maskLeadMobile(mobile: string): string {
  return `******${mobile.slice(-4)}`;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

function istDayRange(dateStr: string): { start: Date; end: Date } {
  const startMs = Date.parse(`${dateStr}T00:00:00+05:30`);
  return { start: new Date(startMs), end: new Date(startMs + 24 * 60 * 60 * 1000) };
}

export interface CreateLeadInput {
  customerType: "agent" | "merchant";
  outcome: "prospect" | "onboarding" | "not_interested";
  customerName: string;
  shopName: string;
  rmn: string;
  shopPhotoFileId: string;
  shopAddress: string;
  pincode: string;
  city: string;
  district: string;
  state: string;
  businessType: string;
  businessPotential: string;
  remarks?: string | null;
  nextVisitAt?: string | null;
  email?: string | null;
  alternateMobile?: string | null;
  productsInterested?: string[];
  competitor?: string | null;
}

export interface EditLeadInput {
  expectedVersion: number;
  customerType?: "agent" | "merchant";
  outcome?: "prospect" | "onboarding" | "not_interested";
  customerName?: string;
  shopName?: string;
  rmn?: string;
  shopPhotoFileId?: string;
  shopAddress?: string;
  pincode?: string;
  city?: string;
  district?: string;
  state?: string;
  businessType?: string;
  businessPotential?: string;
  remarks?: string | null;
  nextVisitAt?: string | null;
  email?: string | null;
  alternateMobile?: string | null;
  productsInterested?: string[];
  competitor?: string | null;
}

export interface ReopenLeadInput {
  outcome: "prospect" | "onboarding";
  nextVisitAt?: string | null;
  remark?: string;
}

export interface LeadActor {
  employeeId: string;
  permissions: string[];
}

export interface AuditContext {
  requestId: string;
  ip: string;
}

export function createSalesLeadsService(deps: {
  db: Database["db"] | undefined;
  keyring: Pick<ReturnType<typeof createKeyring>, "encrypt" | "decrypt">;
  audit: AuditWriter;
  clock?: () => Date;
}) {
  const { db: maybeDb, keyring, audit, clock = () => new Date() } = deps;
  const requireDb = () => {
    if (!maybeDb) {
      throw new ApplicationError(503, "NOT_READY", "Sales database unavailable", {
        reason: "SALES_LEADS_DATABASE_MISSING",
      });
    }
    return maybeDb;
  };

  async function loadActiveOptionSet(
    conn: Tx | Database["db"],
    listKey: LeadOptionListKey,
  ): Promise<Set<string>> {
    const rows = await conn
      .select({ value: sdkOptionItems.value })
      .from(sdkOptionItems)
      .innerJoin(sdkOptionLists, eq(sdkOptionLists.key, sdkOptionItems.listKey))
      .where(
        and(
          eq(sdkOptionItems.listKey, listKey),
          eq(sdkOptionItems.status, "active"),
          eq(sdkOptionLists.status, "active"),
        ),
      );
    return new Set(rows.map((r) => r.value));
  }

  async function validateLeadFields(
    tx: Tx,
    fields: {
      customerType?: string;
      outcome?: string;
      customerName?: string;
      shopName?: string;
      rmn?: string;
      shopAddress?: string;
      pincode?: string;
      city?: string;
      district?: string;
      state?: string;
      businessType?: string;
      businessPotential?: string;
      remarks?: string | null;
      nextVisitAt?: string | null;
      email?: string | null;
      alternateMobile?: string | null;
      productsInterested?: string[];
      competitor?: string | null;
    },
    isCreate: boolean,
    unchanged?: {
      businessType?: string;
      businessPotential?: string;
      productsInterested?: readonly string[];
      rmnLocked?: boolean;
      currentRmn?: string;
    },
  ): Promise<void> {
    const fieldErrors: Record<string, FieldMessage> = {};
    const addErr = (field: string, code: FieldMessage) => {
      if (!fieldErrors[field]) fieldErrors[field] = code;
    };

    const reqText = (value: string | undefined, field: string, code: FieldMessage, max: number) => {
      if (value === undefined) {
        if (isCreate) addErr(field, code);
        return;
      }
      const trimmed = value.trim();
      if (!trimmed || trimmed.length > max) addErr(field, code);
    };

    if (fields.customerType !== undefined && !["agent", "merchant"].includes(fields.customerType)) {
      addErr("customerType", "FIELD_LEAD_CUSTOMER_TYPE");
    }
    if (
      fields.outcome !== undefined &&
      !["prospect", "onboarding", "not_interested"].includes(fields.outcome)
    ) {
      addErr("outcome", "FIELD_LEAD_OUTCOME");
    }
    reqText(fields.customerName, "customerName", "FIELD_LEAD_CUSTOMER_NAME", 120);
    reqText(fields.shopName, "shopName", "FIELD_LEAD_SHOP_NAME", 160);
    reqText(fields.shopAddress, "shopAddress", "FIELD_LEAD_SHOP_ADDRESS", 300);
    reqText(fields.city, "city", "FIELD_LEAD_CITY", 80);
    reqText(fields.district, "district", "FIELD_LEAD_DISTRICT", 80);
    reqText(fields.state, "state", "FIELD_LEAD_STATE", 80);

    if (fields.rmn !== undefined) {
      if (unchanged?.rmnLocked && fields.rmn !== unchanged.currentRmn) {
        addErr("rmn", "FIELD_LEAD_RMN_LOCKED");
      } else if (!RMN_RE.test(fields.rmn)) {
        addErr("rmn", "FIELD_LEAD_RMN");
      }
    }
    if (fields.pincode !== undefined && !PINCODE_RE.test(fields.pincode)) {
      addErr("pincode", "FIELD_LEAD_PINCODE");
    }
    if (
      fields.email !== undefined &&
      fields.email !== null &&
      fields.email.trim() !== "" &&
      (!EMAIL_RE.test(fields.email.trim()) || fields.email.trim().length > 254)
    ) {
      addErr("email", "FIELD_LEAD_EMAIL");
    }
    if (
      fields.alternateMobile !== undefined &&
      fields.alternateMobile !== null &&
      fields.alternateMobile !== "" &&
      !RMN_RE.test(fields.alternateMobile)
    ) {
      addErr("alternateMobile", "FIELD_LEAD_ALTERNATE_MOBILE");
    }
    if (fields.outcome === "not_interested" && !fields.remarks?.trim()) {
      addErr("remarks", "FIELD_LEAD_REMARKS");
    }
    if (fields.remarks !== undefined && fields.remarks !== null && fields.remarks.length > 500) {
      addErr("remarks", "FIELD_LEAD_REMARKS");
    }
    if (fields.outcome === "prospect") {
      if (!fields.nextVisitAt || Number.isNaN(Date.parse(fields.nextVisitAt))) {
        addErr("nextVisitAt", "FIELD_LEAD_NEXT_VISIT_AT");
      }
    } else if (
      fields.nextVisitAt !== undefined &&
      fields.nextVisitAt !== null &&
      Number.isNaN(Date.parse(fields.nextVisitAt))
    ) {
      addErr("nextVisitAt", "FIELD_LEAD_NEXT_VISIT_AT");
    }
    if (
      fields.competitor !== undefined &&
      fields.competitor !== null &&
      fields.competitor.length > 120
    ) {
      addErr("competitor", "FIELD_LEAD_COMPETITOR");
    }

    const checkBusinessType =
      fields.businessType !== undefined && fields.businessType !== unchanged?.businessType;
    const checkPotential =
      fields.businessPotential !== undefined &&
      fields.businessPotential !== unchanged?.businessPotential;
    const existingProducts = new Set(unchanged?.productsInterested ?? []);
    const newProducts = (fields.productsInterested ?? []).filter((p) => !existingProducts.has(p));

    const [types, potentials, products] = await Promise.all([
      checkBusinessType ? loadActiveOptionSet(tx, "businessTypeData") : Promise.resolve(null),
      checkPotential ? loadActiveOptionSet(tx, "businessPotentialData") : Promise.resolve(null),
      newProducts.length > 0
        ? loadActiveOptionSet(tx, "businessUpsellingData")
        : Promise.resolve(null),
    ]);

    if (types && !types.has(fields.businessType!)) {
      addErr("businessType", "FIELD_LEAD_BUSINESS_TYPE");
    }
    if (potentials && !potentials.has(fields.businessPotential!)) {
      addErr("businessPotential", "FIELD_LEAD_BUSINESS_POTENTIAL");
    }
    if (products && newProducts.some((p) => !products.has(p))) {
      addErr("productsInterested", "FIELD_LEAD_PRODUCTS_INTERESTED");
    }

    if (Object.keys(fieldErrors).length > 0) {
      if (isCreate) {
        throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid lead details", {
          reason: "SALES_LEAD_CREATE_VALIDATION_FAILED",
          fieldErrors,
        });
      }
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid lead details", {
        reason: "SALES_LEAD_EDIT_VALIDATION_FAILED",
        fieldErrors,
      });
    }
  }

  async function claimShopPhoto(tx: Tx, fileId: string, employeeId: string, now: Date) {
    const [file] = await tx
      .select({
        id: sdkFiles.id,
        clientId: sdkFiles.clientId,
        subject: sdkFiles.subject,
        mime: sdkFiles.mime,
        status: sdkFiles.status,
      })
      .from(sdkFiles)
      .where(eq(sdkFiles.id, fileId))
      .for("update");

    if (
      !file ||
      file.clientId !== SALES_CLIENT_ID ||
      file.subject !== employeeId ||
      file.status !== "uploaded" ||
      !file.mime.startsWith("image/")
    ) {
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid shop photo", {
        reason: "SALES_LEAD_PHOTO_INVALID",
        fieldErrors: { shopPhotoFileId: "FIELD_LEAD_SHOP_PHOTO" },
      });
    }

    await tx
      .update(sdkFiles)
      .set({ status: "attached", updatedAt: now })
      .where(eq(sdkFiles.id, fileId));
  }

  type OwnerInfo = { ownerName: string; ownerEmployeeCode: string };

  async function loadOwnerInfo(conn: Tx | Database["db"], employeeId: string): Promise<OwnerInfo> {
    const [emp] = await conn
      .select({ fullName: salesEmployees.fullName, employeeCode: salesEmployees.employeeCode })
      .from(salesEmployees)
      .where(eq(salesEmployees.id, employeeId))
      .limit(1);
    return {
      ownerName: emp?.fullName ?? "",
      ownerEmployeeCode: emp?.employeeCode ?? "",
    };
  }

  function formatLeadSummary(row: typeof salesLeads.$inferSelect, owner: OwnerInfo) {
    return {
      id: row.id,
      customerType: row.customerType,
      outcome: row.outcome,
      status: row.status as LeadStatus,
      customerName: row.customerName,
      shopName: row.shopName,
      rmnMasked: maskLeadMobile(row.rmn),
      city: row.city,
      state: row.state,
      pincode: row.pincode,
      businessType: row.businessType,
      businessPotential: row.businessPotential,
      ownerEmployeeId: row.ownerEmployeeId,
      ownerName: owner.ownerName,
      ownerEmployeeCode: owner.ownerEmployeeCode,
      nextVisitAt: row.nextVisitAt?.toISOString() ?? null,
      formSubmittedAt: row.formSubmittedAt.toISOString(),
      kycSubmittedAt: row.kycSubmittedAt?.toISOString() ?? null,
      version: row.version,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  function formatLeadDetail(row: typeof salesLeads.$inferSelect, owner: OwnerInfo) {
    return {
      ...formatLeadSummary(row, owner),
      rmn: row.rmn,
      shopPhotoFileId: row.shopPhotoFileId,
      latitude: row.latitude,
      longitude: row.longitude,
      accuracyM: row.accuracyM,
      locationFixAt: row.locationFixAt.toISOString(),
      shopAddress: row.shopAddress,
      district: row.district,
      remarks: row.remarks,
      email: row.email,
      alternateMobile: row.alternateMobile,
      alternateMobileMasked: row.alternateMobile ? maskLeadMobile(row.alternateMobile) : null,
      productsInterested: row.productsInterested,
      competitor: row.competitor,
      createdByEmployeeId: row.createdByEmployeeId,
      applicationId: row.applicationId,
      agentId: row.agentId,
    };
  }

  async function createLead(
    actor: LeadActor,
    input: CreateLeadInput,
    idempotencyKey: string,
    geo: RequestGeo,
    ctx: AuditContext,
  ) {
    const normalized = {
      customerType: input.customerType,
      outcome: input.outcome,
      customerName: input.customerName.trim(),
      shopName: input.shopName.trim(),
      rmn: input.rmn,
      shopPhotoFileId: input.shopPhotoFileId,
      shopAddress: input.shopAddress.trim(),
      pincode: input.pincode,
      city: input.city.trim(),
      district: input.district.trim(),
      state: input.state.trim(),
      businessType: input.businessType,
      businessPotential: input.businessPotential,
      remarks: input.remarks?.trim() || null,
      nextVisitAt: input.nextVisitAt ? new Date(input.nextVisitAt).toISOString() : null,
      email: input.email?.trim() || null,
      alternateMobile: input.alternateMobile || null,
      productsInterested: [...(input.productsInterested ?? [])].sort(),
      competitor: input.competitor?.trim() || null,
    };
    const reqHash = sha256Hex(canonicalJson(normalized));
    const now = clock();

    const result = await requireDb().transaction(async (tx) => {
      // Lock creator's employee row first so concurrent idempotent creates serialize cleanly
      // and a concurrent deactivation cannot leave an inactive employee owning a new open lead.
      const [creator] = await tx
        .select({ id: salesEmployees.id, status: salesEmployees.status })
        .from(salesEmployees)
        .where(eq(salesEmployees.id, actor.employeeId))
        // No key update: events of other requests may still reference this employee, so they never deadlock.
        .for("no key update");

      if (!creator || creator.status !== "active") {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Employee is inactive", {
          reason: "SALES_LEAD_CREATOR_INACTIVE",
        });
      }

      const [existingByKey] = await tx
        .select()
        .from(salesLeads)
        .where(
          and(
            eq(salesLeads.createdByEmployeeId, actor.employeeId),
            eq(salesLeads.idempotencyKey, idempotencyKey),
          ),
        )
        .limit(1);

      if (existingByKey) {
        if (existingByKey.requestHash !== reqHash) {
          throw new ApplicationError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "Idempotency-Key reused with different request body",
            { reason: "SALES_LEAD_IDEMPOTENCY_MISMATCH" },
          );
        }
        return { lead: existingByKey, replayed: true };
      }

      await validateLeadFields(tx, input, true);
      await claimShopPhoto(tx, normalized.shopPhotoFileId, actor.employeeId, now);

      const initialStatus: LeadStatus =
        normalized.outcome === "not_interested" ? "not_interested" : "new";

      let inserted: typeof salesLeads.$inferSelect | undefined;
      try {
        [inserted] = await tx.transaction(async (sp) =>
          sp
            .insert(salesLeads)
            .values({
              customerType: normalized.customerType,
              outcome: normalized.outcome,
              status: initialStatus,
              customerName: normalized.customerName,
              shopName: normalized.shopName,
              rmn: normalized.rmn,
              shopPhotoFileId: normalized.shopPhotoFileId,
              latitude: geo.latitude,
              longitude: geo.longitude,
              accuracyM: geo.accuracyM,
              locationFixAt: new Date(geo.fixAt),
              shopAddress: normalized.shopAddress,
              pincode: normalized.pincode,
              city: normalized.city,
              district: normalized.district,
              state: normalized.state,
              businessType: normalized.businessType,
              businessPotential: normalized.businessPotential,
              remarks: normalized.remarks,
              nextVisitAt: normalized.nextVisitAt ? new Date(normalized.nextVisitAt) : null,
              email: normalized.email,
              alternateMobile: normalized.alternateMobile,
              productsInterested: normalized.productsInterested,
              competitor: normalized.competitor,
              ownerEmployeeId: actor.employeeId,
              createdByEmployeeId: actor.employeeId,
              formSubmittedAt: now,
              idempotencyKey,
              requestHash: reqHash,
              version: 1,
              createdAt: now,
              updatedAt: now,
            })
            .returning(),
        );
      } catch (error) {
        if (isPgUniqueViolation(error, "sales_leads_creator_idem_idx")) {
          const [winner] = await tx
            .select()
            .from(salesLeads)
            .where(
              and(
                eq(salesLeads.createdByEmployeeId, actor.employeeId),
                eq(salesLeads.idempotencyKey, idempotencyKey),
              ),
            )
            .limit(1);
          if (winner) {
            if (winner.requestHash !== reqHash) {
              throw new ApplicationError(
                409,
                "IDEMPOTENCY_CONFLICT",
                "Idempotency-Key reused with different request body",
                { reason: "SALES_LEAD_IDEMPOTENCY_RACE_MISMATCH" },
              );
            }
            return { lead: winner, replayed: true };
          }
        }
        if (isPgUniqueViolation(error, "sales_leads_open_rmn_idx")) {
          throw new ApplicationError(409, "LEAD_RMN_EXISTS", "This mobile number already exists.", {
            reason: "SALES_LEAD_RMN_EXISTS",
          });
        }
        throw error;
      }

      await tx.insert(salesLeadEvents).values({
        leadId: inserted!.id,
        eventType: "created",
        actorType: "employee",
        actorEmployeeId: actor.employeeId,
        toStatus: initialStatus,
        toOwnerId: actor.employeeId,
        remark: normalized.remarks,
        requestId: ctx.requestId,
        createdAt: now,
      });

      return { lead: inserted!, replayed: false };
    });

    if (!result.replayed) {
      await audit({
        requestId: ctx.requestId,
        ip: ctx.ip,
        actorId: actor.employeeId,
        action: "sales.lead.create",
        meta: {
          leadId: result.lead.id,
          outcome: result.lead.outcome,
          status: result.lead.status,
        },
      });
    }

    const owner = await loadOwnerInfo(requireDb(), result.lead.ownerEmployeeId);
    return {
      lead: formatLeadDetail(result.lead, owner),
      replayed: result.replayed,
    };
  }

  async function listLeads(
    viewerEmployeeId: string,
    query: {
      status?: LeadStatus;
      fromDate?: string;
      toDate?: string;
      limit: number;
      offset: number;
    },
  ) {
    const conditions = [visibleEmployeePredicate(salesLeads.ownerEmployeeId, viewerEmployeeId)];
    if (query.status) conditions.push(eq(salesLeads.status, query.status));
    if (query.fromDate)
      conditions.push(gte(salesLeads.formSubmittedAt, istDayRange(query.fromDate).start));
    if (query.toDate)
      conditions.push(lt(salesLeads.formSubmittedAt, istDayRange(query.toDate).end));

    const where = and(...conditions);
    const db = requireDb();
    const [countRows, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(salesLeads)
        .where(where),
      db
        .select({
          lead: salesLeads,
          ownerName: salesEmployees.fullName,
          ownerEmployeeCode: salesEmployees.employeeCode,
        })
        .from(salesLeads)
        .innerJoin(salesEmployees, eq(salesEmployees.id, salesLeads.ownerEmployeeId))
        .where(where)
        .orderBy(desc(salesLeads.createdAt), desc(salesLeads.id))
        .limit(query.limit)
        .offset(query.offset),
    ]);

    return {
      total: countRows[0]?.count ?? 0,
      limit: query.limit,
      offset: query.offset,
      items: rows.map((r) =>
        formatLeadSummary(r.lead, {
          ownerName: r.ownerName,
          ownerEmployeeCode: r.ownerEmployeeCode,
        }),
      ),
    };
  }

  async function searchLeads(
    viewerEmployeeId: string,
    query: { rmn?: string; submittedDate?: string; limit: number; offset: number },
  ) {
    if (!query.rmn && !query.submittedDate) {
      throw new ApplicationError(
        422,
        "VALIDATION_ERROR",
        "Provide a mobile number or submission date to search",
        {
          reason: "SALES_LEAD_SEARCH_CRITERIA_REQUIRED",
          fieldErrors: { rmn: "FIELD_LEAD_SEARCH_CRITERIA" },
        },
      );
    }

    const conditions = [
      visibleEmployeePredicate(salesLeads.ownerEmployeeId, viewerEmployeeId),
      isNull(salesLeads.kycSubmittedAt),
      inArray(salesLeads.status, [...SEARCHABLE_PRE_KYC_STATUSES]),
    ];

    if (query.rmn) conditions.push(eq(salesLeads.rmn, query.rmn));
    if (query.submittedDate) {
      const range = istDayRange(query.submittedDate);
      conditions.push(gte(salesLeads.formSubmittedAt, range.start));
      conditions.push(lt(salesLeads.formSubmittedAt, range.end));
    }

    const where = and(...conditions);
    const db = requireDb();
    const [countRows, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(salesLeads)
        .where(where),
      db
        .select({
          lead: salesLeads,
          ownerName: salesEmployees.fullName,
          ownerEmployeeCode: salesEmployees.employeeCode,
        })
        .from(salesLeads)
        .innerJoin(salesEmployees, eq(salesEmployees.id, salesLeads.ownerEmployeeId))
        .where(where)
        .orderBy(desc(salesLeads.formSubmittedAt), desc(salesLeads.id))
        .limit(query.limit)
        .offset(query.offset),
    ]);

    return {
      total: countRows[0]?.count ?? 0,
      limit: query.limit,
      offset: query.offset,
      items: rows.map((r) =>
        formatLeadSummary(r.lead, {
          ownerName: r.ownerName,
          ownerEmployeeCode: r.ownerEmployeeCode,
        }),
      ),
    };
  }

  async function getLeadDetail(actor: LeadActor, leadId: string, language: MessageLanguage) {
    const db = requireDb();
    const [row] = await db
      .select({
        lead: salesLeads,
        inOwnLine: ownLineEmployeePredicate(salesLeads.ownerEmployeeId, actor.employeeId),
        ownerName: salesEmployees.fullName,
        ownerEmployeeCode: salesEmployees.employeeCode,
      })
      .from(salesLeads)
      .innerJoin(salesEmployees, eq(salesEmployees.id, salesLeads.ownerEmployeeId))
      .where(
        and(
          eq(salesLeads.id, leadId),
          visibleEmployeePredicate(salesLeads.ownerEmployeeId, actor.employeeId),
        ),
      )
      .limit(1);

    if (!row) {
      throw new ApplicationError(404, "SALES_LEAD_NOT_FOUND", "Lead not found", {
        reason: "SALES_LEAD_HIDDEN_OR_UNKNOWN",
      });
    }
    const lead = row.lead;

    const [events, optionRows] = await Promise.all([
      db
        .select()
        .from(salesLeadEvents)
        .where(eq(salesLeadEvents.leadId, lead.id))
        .orderBy(asc(salesLeadEvents.createdAt), asc(salesLeadEvents.id)),
      db
        .select({
          listKey: sdkOptionItems.listKey,
          value: sdkOptionItems.value,
          labelEn: sdkOptionItems.labelEn,
          labelHi: sdkOptionItems.labelHi,
        })
        .from(sdkOptionItems)
        .where(inArray(sdkOptionItems.listKey, [...LEAD_OPTION_LIST_KEYS])),
    ]);

    const labelFor = (listKey: LeadOptionListKey, value: string): string => {
      const match = optionRows.find((r) => r.listKey === listKey && r.value === value);
      if (!match) return value;
      return language === "hi" && match.labelHi ? match.labelHi : match.labelEn;
    };

    return {
      ...formatLeadDetail(lead, {
        ownerName: row.ownerName,
        ownerEmployeeCode: row.ownerEmployeeCode,
      }),
      canRecordVisit: canRecordVisitForSubject({
        subjectType: "lead",
        inOwnLine: row.inOwnLine,
        permissions: actor.permissions,
        leadStatus: lead.status,
      }),
      businessTypeLabel: labelFor("businessTypeData", lead.businessType),
      businessPotentialLabel: labelFor("businessPotentialData", lead.businessPotential),
      productsInterestedLabels: lead.productsInterested.map((v) =>
        labelFor("businessUpsellingData", v),
      ),
      events: events.map((ev) => ({
        id: ev.id,
        eventType: ev.eventType,
        actorType: ev.actorType,
        actorEmployeeId: ev.actorEmployeeId,
        actorAdminId: ev.actorAdminId,
        fromStatus: ev.fromStatus,
        toStatus: ev.toStatus,
        fromOwnerId: ev.fromOwnerId,
        toOwnerId: ev.toOwnerId,
        changes: ev.changes,
        remark: ev.remark,
        createdAt: ev.createdAt.toISOString(),
      })),
    };
  }

  async function getLeadPhoto(viewerEmployeeId: string, leadId: string) {
    const db = requireDb();
    const [lead] = await db
      .select({ shopPhotoFileId: salesLeads.shopPhotoFileId })
      .from(salesLeads)
      .where(
        and(
          eq(salesLeads.id, leadId),
          visibleEmployeePredicate(salesLeads.ownerEmployeeId, viewerEmployeeId),
        ),
      )
      .limit(1);

    if (!lead) {
      throw new ApplicationError(404, "SALES_LEAD_NOT_FOUND", "Lead not found", {
        reason: "SALES_LEAD_PHOTO_HIDDEN_OR_UNKNOWN",
      });
    }

    const [file] = await db
      .select({ mime: sdkFiles.mime, dataEnc: sdkFiles.dataEnc })
      .from(sdkFiles)
      .where(eq(sdkFiles.id, lead.shopPhotoFileId))
      .limit(1);

    if (!file || !file.dataEnc) {
      throw new ApplicationError(404, "SALES_LEAD_NOT_FOUND", "Shop photo not found", {
        reason: "SALES_LEAD_PHOTO_MISSING",
      });
    }

    const buffer = Buffer.from(unseal(keyring, file.dataEnc), "base64");
    return { mime: file.mime, buffer };
  }

  async function loadWritableLead(
    tx: Tx,
    leadId: string,
    actorEmployeeId: string,
  ): Promise<
    | { kind: "not_found" }
    | { kind: "tail_only" }
    | { kind: "ok"; lead: typeof salesLeads.$inferSelect }
  > {
    const [row] = await tx
      .select({
        lead: salesLeads,
        inOwnLine: ownLineEmployeePredicate(salesLeads.ownerEmployeeId, actorEmployeeId),
      })
      .from(salesLeads)
      .where(
        and(
          eq(salesLeads.id, leadId),
          visibleEmployeePredicate(salesLeads.ownerEmployeeId, actorEmployeeId),
        ),
      )
      .for("update");

    if (!row) return { kind: "not_found" };
    if (!row.inOwnLine) return { kind: "tail_only" };
    return { kind: "ok", lead: row.lead };
  }

  async function editLead(
    actor: LeadActor,
    leadId: string,
    input: EditLeadInput,
    ctx: AuditContext,
  ) {
    const now = clock();
    const updated = await requireDb().transaction(async (tx) => {
      const access = await loadWritableLead(tx, leadId, actor.employeeId);
      if (access.kind === "not_found") {
        throw new ApplicationError(404, "SALES_LEAD_NOT_FOUND", "Lead not found", {
          reason: "SALES_LEAD_EDIT_HIDDEN_OR_UNKNOWN",
        });
      }
      if (access.kind === "tail_only") {
        throw new ApplicationError(
          403,
          "SALES_LEAD_TAIL_READ_ONLY",
          "Tail-mapped leads are read-only.",
          { reason: "SALES_LEAD_EDIT_TAIL_READ_ONLY" },
        );
      }
      const current = access.lead;

      if (!PRE_KYC_EDITABLE_STATUSES.includes(current.status as LeadStatus)) {
        throw new ApplicationError(
          409,
          "SALES_LEAD_NOT_EDITABLE",
          "This lead can no longer be edited",
          { reason: "SALES_LEAD_EDIT_NOT_ALLOWED" },
        );
      }

      if (current.version !== input.expectedVersion) {
        throw new ApplicationError(
          409,
          "VERSION_CONFLICT",
          "Lead was modified by another request",
          { reason: "SALES_LEAD_EDIT_VERSION_CONFLICT" },
        );
      }

      const mergedOutcome =
        input.outcome ?? (current.outcome as "prospect" | "onboarding" | "not_interested");
      const mergedRemarks = input.remarks !== undefined ? input.remarks : current.remarks;
      const mergedNextVisitAt =
        input.nextVisitAt !== undefined
          ? input.nextVisitAt
          : (current.nextVisitAt?.toISOString() ?? null);

      await validateLeadFields(
        tx,
        {
          customerType: input.customerType,
          outcome: mergedOutcome,
          customerName: input.customerName,
          shopName: input.shopName,
          rmn: input.rmn,
          shopAddress: input.shopAddress,
          pincode: input.pincode,
          city: input.city,
          district: input.district,
          state: input.state,
          businessType: input.businessType,
          businessPotential: input.businessPotential,
          remarks: mergedRemarks,
          nextVisitAt: mergedNextVisitAt,
          email: input.email,
          alternateMobile: input.alternateMobile,
          productsInterested: input.productsInterested,
          competitor: input.competitor,
        },
        false,
        {
          businessType: current.businessType,
          businessPotential: current.businessPotential,
          productsInterested: current.productsInterested,
          rmnLocked: current.status !== "new",
          currentRmn: current.rmn,
        },
      );

      if (input.shopPhotoFileId && input.shopPhotoFileId !== current.shopPhotoFileId) {
        await claimShopPhoto(tx, input.shopPhotoFileId, actor.employeeId, now);
      }

      const movingToNotInterested =
        input.outcome === "not_interested" && current.status !== "not_interested";

      const patch: Partial<typeof salesLeads.$inferInsert> = {
        version: movingToNotInterested ? current.version : current.version + 1,
        updatedAt: now,
      };
      const changedFields: string[] = [];

      const applyField = <K extends keyof typeof patch>(
        field: K,
        next: (typeof patch)[K],
        prev: unknown,
      ) => {
        if (next !== undefined && next !== prev) {
          patch[field] = next;
          changedFields.push(String(field));
        }
      };

      applyField("customerType", input.customerType, current.customerType);
      applyField("outcome", input.outcome, current.outcome);
      applyField("customerName", input.customerName?.trim(), current.customerName);
      applyField("shopName", input.shopName?.trim(), current.shopName);
      applyField("rmn", input.rmn, current.rmn);
      applyField("shopPhotoFileId", input.shopPhotoFileId, current.shopPhotoFileId);
      applyField("shopAddress", input.shopAddress?.trim(), current.shopAddress);
      applyField("pincode", input.pincode, current.pincode);
      applyField("city", input.city?.trim(), current.city);
      applyField("district", input.district?.trim(), current.district);
      applyField("state", input.state?.trim(), current.state);
      applyField("businessType", input.businessType, current.businessType);
      applyField("businessPotential", input.businessPotential, current.businessPotential);
      if (input.remarks !== undefined && !movingToNotInterested) {
        applyField("remarks", input.remarks?.trim() || null, current.remarks);
      }
      if (input.nextVisitAt !== undefined) {
        const nextDate = input.nextVisitAt ? new Date(input.nextVisitAt) : null;
        if (nextDate?.getTime() !== current.nextVisitAt?.getTime()) {
          patch.nextVisitAt = nextDate;
          changedFields.push("nextVisitAt");
        }
      }
      if (input.email !== undefined) {
        applyField("email", input.email?.trim() || null, current.email);
      }
      if (input.alternateMobile !== undefined) {
        applyField("alternateMobile", input.alternateMobile || null, current.alternateMobile);
      }
      if (input.productsInterested !== undefined) {
        const nextProducts = [...input.productsInterested].sort();
        if (
          JSON.stringify(nextProducts) !== JSON.stringify([...current.productsInterested].sort())
        ) {
          patch.productsInterested = nextProducts;
          changedFields.push("productsInterested");
        }
      }
      if (input.competitor !== undefined) {
        applyField("competitor", input.competitor?.trim() || null, current.competitor);
      }

      let saved: typeof salesLeads.$inferSelect | undefined;
      try {
        [saved] = await tx.transaction(async (sp) =>
          sp
            .update(salesLeads)
            .set(patch)
            .where(and(eq(salesLeads.id, leadId), eq(salesLeads.version, input.expectedVersion)))
            .returning(),
        );
      } catch (error) {
        if (isPgUniqueViolation(error, "sales_leads_open_rmn_idx")) {
          throw new ApplicationError(409, "LEAD_RMN_EXISTS", "This mobile number already exists.", {
            reason: "SALES_LEAD_EDIT_RMN_EXISTS",
          });
        }
        throw error;
      }

      if (movingToNotInterested) {
        return transitionLeadStatus(tx, {
          leadId,
          toStatus: "not_interested",
          actorType: "employee",
          actorEmployeeId: actor.employeeId,
          remark: mergedRemarks,
          changes: changedFields.length > 0 ? { fields: changedFields } : {},
          requestId: ctx.requestId,
          now,
        });
      }

      await tx.insert(salesLeadEvents).values({
        leadId,
        eventType: "edited",
        actorType: "employee",
        actorEmployeeId: actor.employeeId,
        fromStatus: current.status,
        toStatus: saved!.status,
        changes: { fields: changedFields },
        requestId: ctx.requestId,
        createdAt: now,
      });

      return saved!;
    });

    await audit({
      requestId: ctx.requestId,
      ip: ctx.ip,
      actorId: actor.employeeId,
      action: "sales.lead.edit",
      meta: { leadId: updated.id, version: updated.version },
    });

    return formatLeadDetail(updated, await loadOwnerInfo(requireDb(), updated.ownerEmployeeId));
  }

  async function markNotInterested(
    actor: LeadActor,
    leadId: string,
    remark: string,
    ctx: AuditContext,
  ) {
    const updated = await requireDb().transaction(async (tx) => {
      const access = await loadWritableLead(tx, leadId, actor.employeeId);
      if (access.kind === "not_found") {
        throw new ApplicationError(404, "SALES_LEAD_NOT_FOUND", "Lead not found", {
          reason: "SALES_LEAD_NOT_INTERESTED_HIDDEN_OR_UNKNOWN",
        });
      }
      if (access.kind === "tail_only") {
        throw new ApplicationError(
          403,
          "SALES_LEAD_TAIL_READ_ONLY",
          "Tail-mapped leads are read-only.",
          { reason: "SALES_LEAD_NOT_INTERESTED_TAIL_READ_ONLY" },
        );
      }

      return transitionLeadStatus(tx, {
        leadId,
        toStatus: "not_interested",
        actorType: "employee",
        actorEmployeeId: actor.employeeId,
        remark,
        requestId: ctx.requestId,
        now: clock(),
      });
    });

    await audit({
      requestId: ctx.requestId,
      ip: ctx.ip,
      actorId: actor.employeeId,
      action: "sales.lead.not_interested",
      meta: { leadId: updated.id },
    });

    return formatLeadDetail(updated, await loadOwnerInfo(requireDb(), updated.ownerEmployeeId));
  }

  async function reopenLead(
    actor: LeadActor,
    leadId: string,
    input: ReopenLeadInput,
    ctx: AuditContext,
  ) {
    if (input.outcome === "prospect") {
      if (!input.nextVisitAt || Number.isNaN(Date.parse(input.nextVisitAt))) {
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          "Next visit date and time are required for prospect",
          {
            reason: "SALES_LEAD_REOPEN_VALIDATION_FAILED",
            fieldErrors: { nextVisitAt: "FIELD_LEAD_NEXT_VISIT_AT" },
          },
        );
      }
    }

    const updated = await requireDb().transaction(async (tx) => {
      // Lock the actor and the current owner (id order, before the lead) so the owner
      // cannot be deactivated while their lead is being reopened.
      const lockedEmployees = await tx
        .select({ id: salesEmployees.id, status: salesEmployees.status })
        .from(salesEmployees)
        .where(
          or(
            eq(salesEmployees.id, actor.employeeId),
            inArray(
              salesEmployees.id,
              tx
                .select({ id: salesLeads.ownerEmployeeId })
                .from(salesLeads)
                .where(eq(salesLeads.id, leadId)),
            ),
          ),
        )
        .orderBy(asc(salesEmployees.id))
        .for("no key update");
      const isActive = (id: string) =>
        lockedEmployees.some((e) => e.id === id && e.status === "active");

      if (!isActive(actor.employeeId)) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Employee is inactive", {
          reason: "SALES_LEAD_REOPEN_ACTOR_INACTIVE",
        });
      }

      const access = await loadWritableLead(tx, leadId, actor.employeeId);
      if (access.kind === "not_found") {
        throw new ApplicationError(404, "SALES_LEAD_NOT_FOUND", "Lead not found", {
          reason: "SALES_LEAD_REOPEN_HIDDEN_OR_UNKNOWN",
        });
      }
      if (access.kind === "tail_only") {
        throw new ApplicationError(
          403,
          "SALES_LEAD_TAIL_READ_ONLY",
          "Tail-mapped leads are read-only.",
          { reason: "SALES_LEAD_REOPEN_TAIL_READ_ONLY" },
        );
      }
      const nextOwnerId = isActive(access.lead.ownerEmployeeId) ? undefined : actor.employeeId;

      return transitionLeadStatus(tx, {
        leadId,
        toStatus: "new",
        actorType: "employee",
        actorEmployeeId: actor.employeeId,
        outcome: input.outcome,
        nextVisitAt:
          input.outcome === "prospect"
            ? new Date(input.nextVisitAt!)
            : input.nextVisitAt
              ? new Date(input.nextVisitAt)
              : null,
        newOwnerId: nextOwnerId,
        remark: input.remark ?? null,
        requestId: ctx.requestId,
        now: clock(),
      });
    });

    await audit({
      requestId: ctx.requestId,
      ip: ctx.ip,
      actorId: actor.employeeId,
      action: "sales.lead.reopen",
      meta: { leadId: updated.id },
    });

    return formatLeadDetail(updated, await loadOwnerInfo(requireDb(), updated.ownerEmployeeId));
  }

  async function remapLeads(
    actor: LeadActor,
    input: { leadIds: string[]; newOwnerId: string; remark: string },
    ctx: AuditContext,
  ) {
    const remark = input.remark.trim();
    if (!remark) {
      throw new ApplicationError(422, "VALIDATION_ERROR", "Remark is required", {
        reason: "SALES_LEAD_REMAP_REMARK_REQUIRED",
        fieldErrors: { remark: "FIELD_LEAD_REMARKS" },
      });
    }

    const uniqueLeadIds = [...new Set(input.leadIds)].sort();
    if (uniqueLeadIds.length === 0 || uniqueLeadIds.length > MAX_REMAP_BATCH) {
      throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid lead batch size", {
        reason: "SALES_LEAD_REMAP_BATCH_INVALID",
        fieldErrors: { leadIds: "FIELD_LEAD_REMAP_BATCH" },
      });
    }

    const now = clock();
    const remapped = await requireDb().transaction(async (tx) => {
      const employeeLockIds = [...new Set([actor.employeeId, input.newOwnerId])].sort();
      const lockedEmployees = await tx
        .select({
          id: salesEmployees.id,
          status: salesEmployees.status,
        })
        .from(salesEmployees)
        .where(inArray(salesEmployees.id, employeeLockIds))
        .orderBy(asc(salesEmployees.id))
        // No key update: events of other requests may still reference this employee, so they never deadlock.
        .for("no key update");

      const [targetVis] = await tx
        .select({
          id: salesEmployees.id,
          status: salesEmployees.status,
          inOwnLine: ownLineEmployeePredicate(salesEmployees.id, actor.employeeId),
        })
        .from(salesEmployees)
        .where(
          and(
            eq(salesEmployees.id, input.newOwnerId),
            visibleEmployeePredicate(salesEmployees.id, actor.employeeId),
          ),
        )
        .limit(1);

      if (targetVis && !targetVis.inOwnLine) {
        throw new ApplicationError(
          403,
          "SALES_LEAD_TAIL_READ_ONLY",
          "Tail-mapped employees cannot be remap targets.",
          { reason: "SALES_LEAD_REMAP_TARGET_TAIL_READ_ONLY" },
        );
      }

      if (
        !targetVis ||
        !lockedEmployees.some((e) => e.id === input.newOwnerId && e.status === "active")
      ) {
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          "New owner must be an active employee in your reporting line",
          {
            reason: "SALES_LEAD_REMAP_TARGET_INVALID",
            fieldErrors: { newOwnerId: "FIELD_NEW_OWNER_INVALID" },
          },
        );
      }

      const lockedLeads = await tx
        .select()
        .from(salesLeads)
        .where(inArray(salesLeads.id, uniqueLeadIds))
        .orderBy(asc(salesLeads.id))
        .for("update");

      const visibleLeads = await tx
        .select({
          id: salesLeads.id,
          inOwnLine: ownLineEmployeePredicate(salesLeads.ownerEmployeeId, actor.employeeId),
        })
        .from(salesLeads)
        .where(
          and(
            inArray(salesLeads.id, uniqueLeadIds),
            visibleEmployeePredicate(salesLeads.ownerEmployeeId, actor.employeeId),
          ),
        );
      const visibleLeadMap = new Map(visibleLeads.map((l) => [l.id, l.inOwnLine]));
      const leadById = new Map(lockedLeads.map((l) => [l.id, l]));

      if (visibleLeads.some((l) => !l.inOwnLine)) {
        throw new ApplicationError(
          403,
          "SALES_LEAD_TAIL_READ_ONLY",
          "Tail-mapped leads are read-only.",
          { reason: "SALES_LEAD_REMAP_LEAD_TAIL_READ_ONLY" },
        );
      }

      const perLeadErrors: Record<string, FieldMessage> = {};
      for (const leadId of uniqueLeadIds) {
        const lead = leadById.get(leadId);
        if (!lead || !visibleLeadMap.has(leadId)) {
          perLeadErrors[`leadIds.${leadId}`] = "FIELD_LEAD_REMAP_NOT_FOUND";
          continue;
        }
        if (!OPEN_LEAD_STATUSES.includes(lead.status as LeadStatus)) {
          perLeadErrors[`leadIds.${leadId}`] = "FIELD_LEAD_REMAP_CLOSED";
        }
      }

      if (Object.keys(perLeadErrors).length > 0) {
        throw new ApplicationError(
          422,
          "SALES_LEAD_REMAP_REJECTED",
          "One or more selected leads cannot be remapped",
          {
            reason: "SALES_LEAD_REMAP_BATCH_REJECTED",
            fieldErrors: perLeadErrors,
          },
        );
      }

      const updatedRows: Array<typeof salesLeads.$inferSelect> = [];
      for (const leadId of uniqueLeadIds) {
        const current = leadById.get(leadId)!;
        const [saved] = await tx
          .update(salesLeads)
          .set({
            ownerEmployeeId: input.newOwnerId,
            version: current.version + 1,
            updatedAt: now,
          })
          .where(eq(salesLeads.id, leadId))
          .returning();

        await tx.insert(salesLeadEvents).values({
          leadId,
          eventType: "remapped",
          actorType: "employee",
          actorEmployeeId: actor.employeeId,
          fromOwnerId: current.ownerEmployeeId,
          toOwnerId: input.newOwnerId,
          remark,
          requestId: ctx.requestId,
          createdAt: now,
        });

        updatedRows.push(saved!);
      }

      return updatedRows;
    });

    await audit({
      requestId: ctx.requestId,
      ip: ctx.ip,
      actorId: actor.employeeId,
      action: "sales.lead.remap",
      meta: {
        count: remapped.length,
        newOwnerId: input.newOwnerId,
      },
    });

    const newOwner = await loadOwnerInfo(requireDb(), input.newOwnerId);
    return {
      remappedCount: remapped.length,
      items: remapped.map((r) => formatLeadSummary(r, newOwner)),
    };
  }

  async function getLeadOptions(language: MessageLanguage) {
    const db = requireDb();
    const [lists, items] = await Promise.all([
      db
        .select({
          key: sdkOptionLists.key,
          titleKey: sdkOptionLists.titleKey,
        })
        .from(sdkOptionLists)
        .where(
          and(
            inArray(sdkOptionLists.key, [...LEAD_OPTION_LIST_KEYS]),
            eq(sdkOptionLists.status, "active"),
          ),
        ),
      db
        .select({
          listKey: sdkOptionItems.listKey,
          value: sdkOptionItems.value,
          labelEn: sdkOptionItems.labelEn,
          labelHi: sdkOptionItems.labelHi,
          sort: sdkOptionItems.sort,
        })
        .from(sdkOptionItems)
        .where(
          and(
            inArray(sdkOptionItems.listKey, [...LEAD_OPTION_LIST_KEYS]),
            eq(sdkOptionItems.status, "active"),
          ),
        )
        .orderBy(asc(sdkOptionItems.sort), asc(sdkOptionItems.labelEn)),
    ]);

    const formatList = (key: LeadOptionListKey) => {
      const list = lists.find((l) => l.key === key);
      if (!list) return [];
      return items
        .filter((i) => i.listKey === key)
        .map((i) => ({
          value: i.value,
          label: language === "hi" && i.labelHi ? i.labelHi : i.labelEn,
          sort: i.sort,
        }));
    };

    return {
      businessTypes: formatList("businessTypeData"),
      businessPotentials: formatList("businessPotentialData"),
      productsInterested: formatList("businessUpsellingData"),
    };
  }

  return {
    createLead,
    listLeads,
    searchLeads,
    getLeadDetail,
    getLeadPhoto,
    editLead,
    markNotInterested,
    reopenLead,
    remapLeads,
    getLeadOptions,
    todayIst: () => istDateString(clock().getTime()),
  };
}
