import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, preHandlerHookHandler } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { CoreClient } from "../../core/contract/client.js";
import type { KycReviewDetail } from "../../core/contract/kyc.js";
import type { Database } from "../../platform/db.js";
import {
  agents,
  salesAssistTickets,
  salesEmployees,
  salesLeads,
  salesSessions,
} from "../../platform/db-schema.js";
import { ApplicationError, problemSchema } from "../../platform/errors.js";
import { assertRealRequestLocation } from "../../platform/location.js";
import { type MessageLanguage } from "../../platform/messages/catalogue.js";
import { selectMessageLanguage } from "../../platform/messages/index.js";
import type { AuditWriter } from "../auth/service.js";
import { correctionsFromReview } from "../onboarding/flow.js";
import { correctionSchema } from "../onboarding/schemas.js";
import { visibleEmployeePredicate } from "./visibility.js";

/**
 * Lock order across sales + assisted onboarding (matches leads.ts):
 * 1. sales.employees
 * 2. sales.leads
 * 3. sales.assist_tickets / public.onboarding_bindings
 */

const ASSIST_TICKET_TTL_MS = 10 * 60 * 1000;
const ASSIST_TICKET_BYTES = 32;

const uuid = z.uuid();

const sha256Hex = (value: string) => createHash("sha256").update(value).digest("hex");

export interface AssistSessionContext {
  ticketId: string;
  leadId: string;
  employeeId: string;
  employeeSessionId: string;
  mode?: "onboarding" | "correction";
}

export interface ConsumedAssistTicket extends AssistSessionContext {
  leadRmn: string;
  leadApplicationId: string | null;
  leadStatus: string;
}

export function createAssistTicketService(deps: {
  db: Database["db"] | undefined;
  audit: AuditWriter;
  core?: Pick<CoreClient, "getOnboardingApplication" | "getKycReview" | "listKycReviews">;
  clock?: () => Date;
}) {
  const { db: maybeDb, audit, core, clock = () => new Date() } = deps;
  const requireDb = () => {
    if (!maybeDb) {
      throw new ApplicationError(503, "NOT_READY", "Sales database unavailable", {
        reason: "SALES_ASSIST_DATABASE_MISSING",
      });
    }
    return maybeDb;
  };

  async function issueAssistTicket(
    actor: { employeeId: string; sessionId: string; deviceId?: string; permissions: string[] },
    leadId: string,
    ctx: { requestId: string; ip: string },
    lang: MessageLanguage = "en",
  ) {
    if (!actor.deviceId) {
      throw new ApplicationError(401, "SESSION_EXPIRED", "SESSION_EXPIRED", {
        reason: "SALES_ASSIST_DEVICE_REQUIRED",
      });
    }
    const deviceId = actor.deviceId;
    const now = clock();
    const ticket = randomBytes(ASSIST_TICKET_BYTES).toString("base64url");
    const ticketHash = sha256Hex(ticket);
    const expiresAt = new Date(now.getTime() + ASSIST_TICKET_TTL_MS);

    const db = requireDb();
    const [initialLead] = await db
      .select({
        id: salesLeads.id,
        status: salesLeads.status,
        applicationId: salesLeads.applicationId,
        rmn: salesLeads.rmn,
        ownerEmployeeId: salesLeads.ownerEmployeeId,
      })
      .from(salesLeads)
      .where(
        and(
          eq(salesLeads.id, leadId),
          visibleEmployeePredicate(salesLeads.ownerEmployeeId, actor.employeeId),
        ),
      )
      .limit(1);

    let prefetchedCorrections: ReturnType<typeof correctionsFromReview> | undefined;
    const expectedAppId: string | null | undefined = initialLead?.applicationId;
    if (initialLead?.ownerEmployeeId === actor.employeeId && initialLead.status === "rejected") {
      if (!core) {
        throw new ApplicationError(
          409,
          "SALES_ASSIST_STATUS_UNAVAILABLE",
          "Assisted correction is unavailable",
          { reason: "SALES_ASSIST_TICKET_CORRECTION_CORE_MISSING" },
        );
      }
      const coreCtx = { requestId: ctx.requestId };
      let review: KycReviewDetail | undefined;
      if (initialLead.applicationId) {
        const app = await core.getOnboardingApplication(initialLead.applicationId, coreCtx);
        if (app.reviewId) review = await core.getKycReview(app.reviewId, coreCtx);
      } else {
        const page = await core.listKycReviews({ agentMobile: initialLead.rmn, limit: 1 }, coreCtx);
        if (page.items[0]) review = await core.getKycReview(page.items[0].reviewId, coreCtx);
      }
      if (!review || review.status !== "rejected") {
        throw new ApplicationError(
          409,
          "SALES_ASSIST_STATUS_UNAVAILABLE",
          "Assisted onboarding is not available for this lead status",
          { reason: "SALES_ASSIST_TICKET_REVIEW_NOT_REJECTED" },
        );
      }
      prefetchedCorrections = correctionsFromReview(review, lang);
    } else if (
      initialLead?.ownerEmployeeId === actor.employeeId &&
      initialLead.status === "onboarding_in_progress" &&
      initialLead.applicationId &&
      core
    ) {
      const coreCtx = { requestId: ctx.requestId };
      const app = await core.getOnboardingApplication(initialLead.applicationId, coreCtx);
      if (app.sourceReviewId && app.status === "draft") {
        const review = await core.getKycReview(app.sourceReviewId, coreCtx);
        if (review.status === "rejected") {
          prefetchedCorrections = correctionsFromReview(review, lang);
        }
      }
    }

    const issued = await db.transaction(async (tx) => {
      const [visibleLead] = await tx
        .select({ id: salesLeads.id })
        .from(salesLeads)
        .where(
          and(
            eq(salesLeads.id, leadId),
            visibleEmployeePredicate(salesLeads.ownerEmployeeId, actor.employeeId),
          ),
        )
        .limit(1);

      if (!visibleLead) {
        throw new ApplicationError(404, "SALES_LEAD_NOT_FOUND", "Lead not found", {
          reason: "SALES_ASSIST_TICKET_LEAD_NOT_FOUND",
        });
      }

      const [lead] = await tx
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, leadId))
        .for("update");

      if (!lead) {
        throw new ApplicationError(404, "SALES_LEAD_NOT_FOUND", "Lead not found", {
          reason: "SALES_ASSIST_TICKET_LEAD_MISSING",
        });
      }

      if (lead.ownerEmployeeId !== actor.employeeId) {
        throw new ApplicationError(
          403,
          "SALES_ASSIST_NOT_OWNER",
          "Only the lead owner can start assisted onboarding",
          { reason: "SALES_ASSIST_TICKET_NOT_OWNER" },
        );
      }

      if (
        lead.status !== "new" &&
        lead.status !== "onboarding_in_progress" &&
        lead.status !== "rejected"
      ) {
        throw new ApplicationError(
          409,
          "SALES_ASSIST_STATUS_UNAVAILABLE",
          "Assisted onboarding is not available for this lead status",
          { reason: "SALES_ASSIST_TICKET_LEAD_STATUS_INVALID" },
        );
      }
      if (
        (lead.status === "rejected" &&
          (!prefetchedCorrections || lead.applicationId !== expectedAppId)) ||
        (lead.status === "onboarding_in_progress" && lead.applicationId !== expectedAppId)
      ) {
        throw new ApplicationError(
          409,
          "SALES_ASSIST_STATUS_UNAVAILABLE",
          "Assisted onboarding is not available for this lead status",
          { reason: "SALES_ASSIST_TICKET_STATE_CHANGED" },
        );
      }

      const [employeeRmn] = await tx
        .select({ id: salesEmployees.id })
        .from(salesEmployees)
        .where(eq(salesEmployees.mobile, lead.rmn))
        .limit(1);

      if (employeeRmn) {
        throw new ApplicationError(
          409,
          "SALES_ASSIST_EMPLOYEE_RMN_FORBIDDEN",
          "This mobile number belongs to an employee and cannot be onboarded",
          { reason: "SALES_ASSIST_TICKET_EMPLOYEE_RMN" },
        );
      }

      const [existingAgent] = await tx
        .select({ id: agents.id })
        .from(agents)
        .where(eq(agents.mobile, lead.rmn))
        .limit(1);

      if (existingAgent) {
        throw new ApplicationError(
          409,
          "SALES_ASSIST_AGENT_ALREADY_EXISTS",
          "An agent is already registered with this mobile number",
          { reason: "SALES_ASSIST_TICKET_AGENT_EXISTS" },
        );
      }

      await tx
        .update(salesAssistTickets)
        .set({ status: "superseded", endedAt: now })
        .where(
          and(
            eq(salesAssistTickets.leadId, lead.id),
            eq(salesAssistTickets.status, "issued"),
            isNull(salesAssistTickets.consumedAt),
            isNull(salesAssistTickets.endedAt),
          ),
        );

      const [inserted] = await tx
        .insert(salesAssistTickets)
        .values({
          ticketHash,
          leadId: lead.id,
          employeeId: actor.employeeId,
          employeeSessionId: actor.sessionId,
          deviceId,
          status: "issued",
          createdAt: now,
          expiresAt,
        })
        .returning({ id: salesAssistTickets.id });

      return { ticketId: inserted!.id, lead };
    });

    await audit({
      requestId: ctx.requestId,
      ip: ctx.ip,
      actorId: actor.employeeId,
      action: "sales.assist_ticket.issued",
      meta: {
        leadId: issued.lead.id,
        ticketId: issued.ticketId,
      },
    });

    const mode = prefetchedCorrections ? ("correction" as const) : ("onboarding" as const);
    return {
      ticket,
      expiresAt: expiresAt.toISOString(),
      rmnMasked: `XXXXXX${issued.lead.rmn.slice(-4)}`,
      mode,
      ...(mode === "correction" && prefetchedCorrections
        ? { corrections: prefetchedCorrections }
        : {}),
      prefill: {
        customerName: issued.lead.customerName,
        shopName: issued.lead.shopName,
        shopAddress: issued.lead.shopAddress,
        pincode: issued.lead.pincode,
        city: issued.lead.city,
        district: issued.lead.district,
        state: issued.lead.state,
        email: issued.lead.email,
      },
    };
  }

  /**
   * Atomically consumes an assist ticket if unused, unexpired, employee active,
   * employee session live, and employee still owns the lead.
   * Returns null for any invalid/expired/used/foreign ticket so callers return one identical answer.
   */
  async function consumeTicket(
    ticket: string,
    checkBeforeCommit?: (consumed: ConsumedAssistTicket) => Promise<void> | void,
  ): Promise<ConsumedAssistTicket | null> {
    const ticketHash = sha256Hex(ticket);
    const now = clock();
    const nowIso = now.toISOString();

    return requireDb().transaction(async (tx) => {
      const result = await tx.execute<{
        id: string;
        lead_id: string;
        employee_id: string;
        employee_session_id: string;
        lead_rmn: string;
        lead_application_id: string | null;
        lead_status: string;
      }>(sql`
        UPDATE sales.assist_tickets t
        SET status = 'consumed', consumed_at = ${nowIso}::timestamptz
        FROM sales.leads l, sales.employees e, sales.sessions s
        WHERE t.ticket_hash = ${ticketHash}
          AND t.status = 'issued'
          AND t.consumed_at IS NULL
          AND t.ended_at IS NULL
          AND t.expires_at > ${nowIso}::timestamptz
          AND l.id = t.lead_id
          AND l.owner_employee_id = t.employee_id
          AND l.status IN ('new', 'onboarding_in_progress', 'rejected')
          AND e.id = t.employee_id
          AND e.status = 'active'
          AND s.id = t.employee_session_id
          AND s.employee_id = t.employee_id
          AND s.status = 'active'
          AND s.expires_at > ${nowIso}::timestamptz
        RETURNING
          t.id,
          t.lead_id,
          t.employee_id,
          t.employee_session_id,
          l.rmn AS lead_rmn,
          l.application_id AS lead_application_id,
          l.status AS lead_status
      `);

      const row = result[0];
      if (!row) return null;

      const consumed: ConsumedAssistTicket = {
        ticketId: row.id,
        leadId: row.lead_id,
        employeeId: row.employee_id,
        employeeSessionId: row.employee_session_id,
        mode: row.lead_status === "rejected" ? "correction" : "onboarding",
        leadRmn: row.lead_rmn,
        leadApplicationId: row.lead_application_id,
        leadStatus: row.lead_status,
      };
      if (checkBeforeCommit) await checkBeforeCommit(consumed);
      return consumed;
    });
  }

  async function isAssistSessionLive(assist: AssistSessionContext, rmn?: string): Promise<boolean> {
    if (!maybeDb) return false;
    const now = clock();
    const [row] = await maybeDb
      .select({ id: salesLeads.id })
      .from(salesLeads)
      .innerJoin(salesEmployees, eq(salesEmployees.id, salesLeads.ownerEmployeeId))
      .innerJoin(salesSessions, eq(salesSessions.employeeId, salesEmployees.id))
      .where(
        and(
          eq(salesLeads.id, assist.leadId),
          eq(salesLeads.ownerEmployeeId, assist.employeeId),
          rmn === undefined ? undefined : eq(salesLeads.rmn, rmn),
          inArray(salesLeads.status, [
            "new",
            "onboarding_in_progress",
            "kyc_submitted",
            "rejected",
          ]),
          eq(salesEmployees.status, "active"),
          eq(salesSessions.id, assist.employeeSessionId),
          eq(salesSessions.status, "active"),
          gt(salesSessions.expiresAt, now),
        ),
      )
      .limit(1);
    return !!row;
  }

  return {
    issueAssistTicket,
    consumeTicket,
    isAssistSessionLive,
  };
}

export type AssistTicketService = ReturnType<typeof createAssistTicketService>;

const errors = {
  400: problemSchema,
  401: problemSchema,
  403: problemSchema,
  404: problemSchema,
  409: problemSchema,
  422: problemSchema,
  428: problemSchema,
  429: problemSchema,
  503: problemSchema,
};

const assistTicketResponseSchema = z.object({
  ticket: z.string(),
  expiresAt: z.iso.datetime(),
  rmnMasked: z.string(),
  mode: z.enum(["onboarding", "correction"]),
  corrections: z.array(correctionSchema).optional(),
  prefill: z.object({
    customerName: z.string(),
    shopName: z.string(),
    shopAddress: z.string(),
    pincode: z.string(),
    city: z.string(),
    district: z.string(),
    state: z.string(),
    email: z.string().nullable(),
  }),
});

export function registerFieldOnboardingRoutes(
  app: FastifyInstance,
  guard: preHandlerHookHandler,
  service: AssistTicketService,
) {
  app.addHook("onRequest", async () => assertRealRequestLocation());
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.post(
    "/assist-tickets",
    {
      preHandler: guard,
      schema: {
        operationId: "fieldOnboardingAssistTicket",
        security: [{ fieldBearer: [] }],
        body: z.strictObject({ leadId: uuid }),
        response: {
          200: assistTicketResponseSchema,
          ...errors,
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const actor = request.salesActor;
      if (!actor || !actor.permissions.includes("sales.leads.create")) {
        throw new ApplicationError(403, "SALES_LEAD_FORBIDDEN", "Permission denied", {
          reason: "SALES_ASSIST_TICKET_FORBIDDEN",
        });
      }
      return service.issueAssistTicket(
        actor,
        request.body.leadId,
        {
          requestId: request.id,
          ip: request.ip,
        },
        selectMessageLanguage(request.headers["accept-language"]),
      );
    },
  );
}
