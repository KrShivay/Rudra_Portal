import { eq, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { salesLeadEvents, salesLeads } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";

export type LeadStatus =
  "new" | "onboarding_in_progress" | "kyc_submitted" | "approved" | "rejected" | "not_interested";

export const OPEN_LEAD_STATUSES: readonly LeadStatus[] = [
  "new",
  "onboarding_in_progress",
  "kyc_submitted",
  "rejected",
];

export const PRE_KYC_EDITABLE_STATUSES: readonly LeadStatus[] = ["new", "onboarding_in_progress"];

export const SEARCHABLE_PRE_KYC_STATUSES: readonly LeadStatus[] = [
  "new",
  "onboarding_in_progress",
  "not_interested",
];

/**
 * Complete lead status machine.
 * Employees can only perform moves in EMPLOYEE_ALLOWED_TRANSITIONS;
 * onboarding_in_progress, kyc_submitted, approved, and rejected are system-only (SALES-13/17/18).
 */
const ALLOWED_LEAD_TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  new: ["onboarding_in_progress", "not_interested"],
  onboarding_in_progress: ["kyc_submitted", "not_interested"],
  kyc_submitted: ["approved", "rejected"],
  approved: [],
  rejected: ["onboarding_in_progress", "not_interested"],
  not_interested: ["new"],
};

const EMPLOYEE_ALLOWED_TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  new: ["not_interested"],
  onboarding_in_progress: ["not_interested"],
  kyc_submitted: [],
  approved: [],
  rejected: ["not_interested"],
  not_interested: ["new"],
};

export function canTransitionLeadStatus(
  from: LeadStatus,
  to: LeadStatus,
  actor: "employee" | "system",
): boolean {
  const table = actor === "employee" ? EMPLOYEE_ALLOWED_TRANSITIONS : ALLOWED_LEAD_TRANSITIONS;
  return table[from].includes(to);
}

export function isPgUniqueViolation(error: unknown, constraintName?: string): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as {
    code?: unknown;
    constraint?: unknown;
    constraint_name?: unknown;
    cause?: unknown;
  };
  if (e.code === "23505") {
    const actualConstraint = e.constraint_name ?? e.constraint;
    return constraintName ? actualConstraint === constraintName : true;
  }
  return e.cause ? isPgUniqueViolation(e.cause, constraintName) : false;
}

type Tx = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];

export interface TransitionLeadStatusInput {
  leadId: string;
  toStatus: LeadStatus;
  actorType: "employee" | "system";
  actorEmployeeId?: string | null;
  remark?: string | null;
  outcome?: "prospect" | "onboarding" | "not_interested";
  nextVisitAt?: Date | null;
  newOwnerId?: string | null;
  changes?: Record<string, unknown>;
  applicationId?: string | null;
  agentId?: string | null;
  kycSubmittedAt?: Date | null;
  requestId?: string | null;
  now?: Date;
}

/**
 * Single status transition function for both employee actions (mark not interested, reopen)
 * and system/onboarding transitions (SALES-13, SALES-17, SALES-18).
 */
export async function transitionLeadStatus(tx: Tx, input: TransitionLeadStatusInput) {
  const [current] = await tx
    .select()
    .from(salesLeads)
    .where(eq(salesLeads.id, input.leadId))
    .for("update");

  if (!current) {
    throw new ApplicationError(404, "SALES_LEAD_NOT_FOUND", "Lead not found", {
      reason: "SALES_LEAD_TRANSITION_NOT_FOUND",
    });
  }

  const fromStatus = current.status as LeadStatus;
  const actorKind = input.actorType === "employee" ? "employee" : "system";
  if (!canTransitionLeadStatus(fromStatus, input.toStatus, actorKind)) {
    throw new ApplicationError(
      409,
      "SALES_LEAD_TRANSITION_FORBIDDEN",
      "This lead status change is not allowed",
      { reason: "SALES_LEAD_STATUS_MOVE_FORBIDDEN" },
    );
  }

  const remark = input.remark?.trim() || null;
  if (input.toStatus === "not_interested" && !remark) {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Remarks are required", {
      reason: "SALES_LEAD_NOT_INTERESTED_REMARK_REQUIRED",
      fieldErrors: { remark: "FIELD_LEAD_REMARKS" },
    });
  }

  const nextOutcome =
    input.toStatus === "not_interested"
      ? "not_interested"
      : (input.outcome ?? (fromStatus === "not_interested" ? "prospect" : undefined));

  const now = input.now ?? new Date();
  let updated: typeof salesLeads.$inferSelect | undefined;
  try {
    [updated] = await tx.transaction(async (sp) =>
      sp
        .update(salesLeads)
        .set({
          status: input.toStatus,
          ...(nextOutcome !== undefined ? { outcome: nextOutcome } : {}),
          ...(input.toStatus === "not_interested" ? { remarks: remark } : {}),
          ...(input.nextVisitAt !== undefined ? { nextVisitAt: input.nextVisitAt } : {}),
          ...(input.newOwnerId !== undefined && input.newOwnerId !== null
            ? { ownerEmployeeId: input.newOwnerId }
            : {}),
          ...(input.applicationId !== undefined ? { applicationId: input.applicationId } : {}),
          ...(input.agentId !== undefined ? { agentId: input.agentId } : {}),
          ...(input.kycSubmittedAt !== undefined ? { kycSubmittedAt: input.kycSubmittedAt } : {}),
          version: sql`${salesLeads.version} + 1`,
          updatedAt: now,
        })
        .where(eq(salesLeads.id, input.leadId))
        .returning(),
    );
  } catch (error) {
    if (isPgUniqueViolation(error, "sales_leads_open_rmn_idx")) {
      throw new ApplicationError(409, "LEAD_RMN_EXISTS", "This mobile number already exists.", {
        reason: "SALES_LEAD_REOPEN_RMN_EXISTS",
      });
    }
    throw error;
  }

  const eventType =
    input.toStatus === "new" && fromStatus === "not_interested" ? "reopened" : "status_changed";

  const ownerChanged =
    input.newOwnerId !== undefined &&
    input.newOwnerId !== null &&
    input.newOwnerId !== current.ownerEmployeeId;

  await tx.insert(salesLeadEvents).values({
    leadId: input.leadId,
    eventType,
    actorType: input.actorType,
    actorEmployeeId: input.actorEmployeeId ?? null,
    fromStatus,
    toStatus: input.toStatus,
    fromOwnerId: ownerChanged ? current.ownerEmployeeId : null,
    toOwnerId: ownerChanged ? input.newOwnerId! : null,
    changes: input.changes ?? {},
    remark,
    requestId: input.requestId ?? null,
    createdAt: now,
  });

  return updated!;
}
