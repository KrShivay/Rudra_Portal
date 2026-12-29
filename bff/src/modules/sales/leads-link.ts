import { and, eq, isNotNull } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import { onboardingBindings, salesLeads } from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { isPgUniqueViolation, transitionLeadStatus } from "./leads-status.js";

/**
 * System-actor lead status linking for assisted onboarding.
 *
 * Lock order: sales.employees -> sales.leads (this file locks only sales.leads).
 * Every transition is idempotent so retries after lost responses, crashed BFF
 * processes, or repeated KYC decision feed events converge safely.
 */

type Tx = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];

// One application belongs to one lead (unique index); a second lead is refused.
async function linkTransaction<T>(db: Database["db"], run: (tx: Tx) => Promise<T>) {
  try {
    return await db.transaction(run);
  } catch (error) {
    if (isPgUniqueViolation(error, "sales_leads_application_idx"))
      throw new ApplicationError(
        409,
        "SALES_LEAD_APPLICATION_CONFLICT",
        "Application is already linked to another lead",
        { reason: "SALES_LEAD_LINK_APPLICATION_TAKEN" },
      );
    throw error;
  }
}

/** The lead already holding the application, else the lead stored when it was reserved. */
async function lockLeadByApplication(tx: Tx, applicationId: string) {
  const [linked] = await tx
    .select()
    .from(salesLeads)
    .where(eq(salesLeads.applicationId, applicationId))
    .for("update");
  if (linked) return linked;
  const [binding] = await tx
    .select({ assistLeadId: onboardingBindings.assistLeadId })
    .from(onboardingBindings)
    .where(eq(onboardingBindings.applicationId, applicationId))
    .limit(1);
  if (!binding?.assistLeadId) return undefined;
  const [reserved] = await tx
    .select()
    .from(salesLeads)
    .where(eq(salesLeads.id, binding.assistLeadId))
    .for("update");
  return reserved;
}

export async function linkLeadOnApplicationCreated(
  db: Database["db"],
  input: {
    leadId: string;
    applicationId: string;
    requestId?: string | null;
    now?: Date;
  },
) {
  const now = input.now ?? new Date();
  return linkTransaction(db, async (tx) => {
    const [lead] = await tx
      .select()
      .from(salesLeads)
      .where(eq(salesLeads.id, input.leadId))
      .for("update");

    if (!lead) {
      throw new ApplicationError(404, "SALES_LEAD_NOT_FOUND", "Lead not found", {
        reason: "SALES_LEAD_LINK_CREATE_NOT_FOUND",
      });
    }

    if (lead.applicationId && lead.applicationId !== input.applicationId) {
      throw new ApplicationError(
        409,
        "SALES_LEAD_APPLICATION_CONFLICT",
        "Lead is already linked to another application",
        { reason: "SALES_LEAD_LINK_CREATE_CONFLICT" },
      );
    }

    if (lead.status === "new") {
      return transitionLeadStatus(tx, {
        leadId: lead.id,
        toStatus: "onboarding_in_progress",
        actorType: "system",
        applicationId: input.applicationId,
        requestId: input.requestId,
        now,
      });
    }

    if (lead.status === "onboarding_in_progress" && !lead.applicationId) {
      const [updated] = await tx
        .update(salesLeads)
        .set({ applicationId: input.applicationId, updatedAt: now })
        .where(eq(salesLeads.id, lead.id))
        .returning();
      return updated!;
    }

    return lead;
  });
}

interface VerifiedCorrectionCandidate {
  leadId: string;
  sourceApplicationId: string;
}

async function resolveVerifiedCorrectionCandidate(
  db: Database["db"],
  input: {
    leadId?: string;
    mobile?: string;
    applicationId: string;
    verifySourceApplication: (leadApplicationId: string) => Promise<boolean>;
  },
): Promise<VerifiedCorrectionCandidate | null> {
  const candidates = input.leadId
    ? await db
        .select({
          id: salesLeads.id,
          status: salesLeads.status,
          applicationId: salesLeads.applicationId,
        })
        .from(salesLeads)
        .where(eq(salesLeads.id, input.leadId))
    : input.mobile
      ? await db
          .select({
            id: salesLeads.id,
            status: salesLeads.status,
            applicationId: salesLeads.applicationId,
          })
          .from(salesLeads)
          .where(
            and(
              eq(salesLeads.rmn, input.mobile),
              eq(salesLeads.status, "rejected"),
              isNotNull(salesLeads.applicationId),
            ),
          )
      : [];

  for (const candidate of candidates) {
    if (
      candidate.status === "rejected" &&
      candidate.applicationId &&
      candidate.applicationId !== input.applicationId &&
      (await input.verifySourceApplication(candidate.applicationId))
    ) {
      return { leadId: candidate.id, sourceApplicationId: candidate.applicationId };
    }
  }
  return null;
}

export async function linkLeadOnCorrectionCreated(
  db: Database["db"],
  input: {
    leadId?: string;
    mobile?: string;
    sourceReviewId: string;
    applicationId: string;
    verifySourceApplication: (leadApplicationId: string) => Promise<boolean>;
    requestId?: string | null;
    now?: Date;
  },
) {
  const now = input.now ?? new Date();
  const verified = await resolveVerifiedCorrectionCandidate(db, {
    leadId: input.leadId,
    mobile: input.mobile,
    applicationId: input.applicationId,
    verifySourceApplication: input.verifySourceApplication,
  });

  return linkTransaction(db, async (tx) => {
    let [lead] = await tx
      .select()
      .from(salesLeads)
      .where(eq(salesLeads.applicationId, input.applicationId))
      .for("update");

    if (!lead && input.leadId) {
      [lead] = await tx
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, input.leadId))
        .for("update");
    }

    if (!lead && verified) {
      [lead] = await tx
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, verified.leadId))
        .for("update");
    }

    if (!lead) return null;

    if (lead.applicationId === input.applicationId) {
      return lead;
    }

    if (
      !verified ||
      lead.id !== verified.leadId ||
      lead.applicationId !== verified.sourceApplicationId
    ) {
      throw new ApplicationError(
        409,
        "SALES_LEAD_APPLICATION_CONFLICT",
        "Lead is already linked to another application",
        { reason: "SALES_LEAD_LINK_CORRECTION_CONFLICT" },
      );
    }

    if (lead.status !== "rejected") {
      throw new ApplicationError(
        409,
        "SALES_LEAD_APPLICATION_CONFLICT",
        "Lead is not in rejected status for correction",
        { reason: "SALES_LEAD_LINK_CORRECTION_STATUS_CONFLICT" },
      );
    }

    return transitionLeadStatus(tx, {
      leadId: lead.id,
      toStatus: "onboarding_in_progress",
      actorType: "system",
      applicationId: input.applicationId,
      changes: {
        previousApplicationId: verified.sourceApplicationId,
        applicationId: input.applicationId,
      },
      requestId: input.requestId,
      now,
    });
  });
}

export interface CorrectionLinkContext {
  mobile: string;
  sourceReviewId: string;
  verifySourceApplication: (leadApplicationId: string) => Promise<boolean>;
}

export async function linkLeadOnSubmitted(
  db: Database["db"],
  input: {
    leadId?: string;
    applicationId: string;
    correction?: CorrectionLinkContext;
    kycSubmittedAt?: Date;
    requestId?: string | null;
    now?: Date;
  },
) {
  const now = input.now ?? new Date();
  const kycSubmittedAt = input.kycSubmittedAt ?? now;
  const verified = input.correction
    ? await resolveVerifiedCorrectionCandidate(db, {
        leadId: input.leadId,
        mobile: input.correction.mobile,
        applicationId: input.applicationId,
        verifySourceApplication: input.correction.verifySourceApplication,
      })
    : null;

  return linkTransaction(db, async (tx) => {
    let lead = await lockLeadByApplication(tx, input.applicationId);
    if (!lead && input.leadId) {
      [lead] = await tx
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, input.leadId))
        .for("update");
    }
    if (!lead && verified) {
      [lead] = await tx
        .select()
        .from(salesLeads)
        .where(eq(salesLeads.id, verified.leadId))
        .for("update");
    }
    // An application without a lead has nothing to update.
    if (!lead) return null;

    if (
      lead.status === "rejected" &&
      verified &&
      lead.id === verified.leadId &&
      lead.applicationId === verified.sourceApplicationId
    ) {
      lead = await transitionLeadStatus(tx, {
        leadId: lead.id,
        toStatus: "onboarding_in_progress",
        actorType: "system",
        applicationId: input.applicationId,
        changes: {
          previousApplicationId: verified.sourceApplicationId,
          applicationId: input.applicationId,
        },
        requestId: input.requestId,
        now,
      });
    }

    if (lead.applicationId && lead.applicationId !== input.applicationId) {
      throw new ApplicationError(
        409,
        "SALES_LEAD_APPLICATION_CONFLICT",
        "Lead is already linked to another application",
        { reason: "SALES_LEAD_LINK_SUBMIT_CONFLICT" },
      );
    }

    if (
      lead.status === "kyc_submitted" ||
      lead.status === "approved" ||
      lead.status === "rejected"
    ) {
      return lead;
    }

    if (lead.status === "new") {
      lead = await transitionLeadStatus(tx, {
        leadId: lead.id,
        toStatus: "onboarding_in_progress",
        actorType: "system",
        applicationId: input.applicationId,
        requestId: input.requestId,
        now,
      });
    }

    if (lead.status === "onboarding_in_progress") {
      return transitionLeadStatus(tx, {
        leadId: lead.id,
        toStatus: "kyc_submitted",
        actorType: "system",
        applicationId: input.applicationId,
        kycSubmittedAt,
        requestId: input.requestId,
        now,
      });
    }

    return lead;
  });
}

export async function linkLeadOnDecision(
  db: Database["db"],
  input: {
    applicationId: string;
    outcome: "approved" | "rejected";
    agentId: string;
    resolveCorrection?: () => Promise<CorrectionLinkContext | null>;
    requestId?: string | null;
    now?: Date;
  },
): Promise<{ linked: boolean; leadId?: string; skipped?: boolean }> {
  const now = input.now ?? new Date();
  const attempt = (verified?: VerifiedCorrectionCandidate | null) =>
    linkTransaction(db, async (tx) => {
      let lead = await lockLeadByApplication(tx, input.applicationId);
      if (!lead && verified) {
        [lead] = await tx
          .select()
          .from(salesLeads)
          .where(eq(salesLeads.id, verified.leadId))
          .for("update");
      }
      if (!lead) return { linked: false as const };

      if (
        lead.status === "rejected" &&
        verified &&
        lead.id === verified.leadId &&
        lead.applicationId === verified.sourceApplicationId
      ) {
        lead = await transitionLeadStatus(tx, {
          leadId: lead.id,
          toStatus: "onboarding_in_progress",
          actorType: "system",
          applicationId: input.applicationId,
          changes: {
            previousApplicationId: verified.sourceApplicationId,
            applicationId: input.applicationId,
          },
          requestId: input.requestId,
          now,
        });
      }

      if (lead.applicationId && lead.applicationId !== input.applicationId) {
        throw new ApplicationError(
          409,
          "SALES_LEAD_APPLICATION_CONFLICT",
          "Lead is already linked to another application",
          { reason: "SALES_LEAD_LINK_DECISION_CONFLICT" },
        );
      }

      if (lead.status === input.outcome) {
        if (input.outcome === "approved" && lead.agentId && lead.agentId !== input.agentId) {
          throw new ApplicationError(
            409,
            "SALES_LEAD_APPLICATION_CONFLICT",
            "Lead is already linked to another agent",
            { reason: "SALES_LEAD_LINK_DECISION_AGENT_CONFLICT" },
          );
        }
        if (input.outcome === "approved" && !lead.agentId) {
          await tx
            .update(salesLeads)
            .set({ agentId: input.agentId, updatedAt: now })
            .where(eq(salesLeads.id, lead.id));
        }
        return { linked: true as const, leadId: lead.id, skipped: true as const };
      }

      if (lead.status === "new") {
        lead = await transitionLeadStatus(tx, {
          leadId: lead.id,
          toStatus: "onboarding_in_progress",
          actorType: "system",
          applicationId: input.applicationId,
          requestId: input.requestId,
          now,
        });
      }

      if (lead.status === "onboarding_in_progress") {
        lead = await transitionLeadStatus(tx, {
          leadId: lead.id,
          toStatus: "kyc_submitted",
          actorType: "system",
          applicationId: input.applicationId,
          kycSubmittedAt: now,
          requestId: input.requestId,
          now,
        });
      }

      await transitionLeadStatus(tx, {
        leadId: lead.id,
        toStatus: input.outcome,
        actorType: "system",
        applicationId: input.applicationId,
        ...(input.outcome === "approved" ? { agentId: input.agentId } : {}),
        requestId: input.requestId,
        now,
      });

      return { linked: true as const, leadId: lead.id };
    });

  const resolveVerified = async () => {
    if (!input.resolveCorrection) return null;
    const correction = await input.resolveCorrection();
    if (!correction) return null;
    return resolveVerifiedCorrectionCandidate(db, {
      mobile: correction.mobile,
      applicationId: input.applicationId,
      verifySourceApplication: correction.verifySourceApplication,
    });
  };

  try {
    const first = await attempt(null);
    if (!first.linked) {
      const verified = await resolveVerified();
      if (verified) {
        return await attempt(verified);
      }
    }
    return first;
  } catch (error) {
    if (
      error instanceof ApplicationError &&
      error.reason === "SALES_LEAD_LINK_DECISION_CONFLICT" &&
      input.resolveCorrection
    ) {
      const verified = await resolveVerified();
      if (verified) {
        return attempt(verified);
      }
    }
    throw error;
  }
}
