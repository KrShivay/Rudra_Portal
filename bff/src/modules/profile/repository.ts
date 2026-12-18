import { randomBytes, createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import type { AuditEvent } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  agentIibfCertificates,
  agentProfiles,
  agentReferralCodes,
  agentReferrals,
  agents,
  auditLog,
  postalCodes,
  termsAcceptances,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { seal, unseal } from "../../platform/sealed.js";
import {
  termsVersions,
  type AcceptTermsBody,
  type DetailsBody,
  type DetailsView,
  type IibfView,
} from "./schemas.js";

type Context = Pick<AuditEvent, "requestId" | "ip">;
const pageSize = 20;
// No 0/O/1/I so codes survive being read out over the phone.
const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () =>
  Array.from(randomBytes(8), (byte) => codeAlphabet[byte % codeAlphabet.length]).join("");

export function createProfileRepository(db: Database["db"], keyring: Parameters<typeof seal>[0]) {
  const audit = (
    tx: Pick<typeof db, "insert">,
    agentId: string,
    context: Context,
    action: string,
    meta: Record<string, unknown> = {},
  ) => tx.insert(auditLog).values({ ...context, actorId: agentId, action, target: agentId, meta });

  return {
    async details(agentId: string): Promise<DetailsView> {
      const [row] = await db
        .select({ name: agents.name, mobile: agents.mobile, profile: agentProfiles })
        .from(agents)
        .leftJoin(agentProfiles, eq(agentProfiles.agentId, agents.id))
        .where(eq(agents.id, agentId));
      if (!row)
        throw new ApplicationError(404, "NOT_FOUND", "Agent not found", {
          reason: "PROFILE_AGENT_RECORD_MISSING",
        });
      const { profile } = row;
      return {
        ownerName: row.name,
        mobileLast4: row.mobile.slice(-4),
        businessName: profile?.businessName ?? null,
        email: profile?.emailEnc ? unseal(keyring, profile.emailEnc) : null,
        address: profile
          ? {
              line1: unseal(keyring, profile.line1Enc),
              line2: profile.line2Enc ? unseal(keyring, profile.line2Enc) : null,
              pinCode: profile.pinCode,
              postOffice: profile.postOffice,
              district: profile.district,
              state: profile.state,
            }
          : null,
        updatedAt: profile?.updatedAt.toISOString() ?? null,
      };
    },
    async postalOffices(pinCode: string) {
      return db
        .select({
          postOffice: postalCodes.postOffice,
          district: postalCodes.district,
          state: postalCodes.state,
        })
        .from(postalCodes)
        .where(eq(postalCodes.pinCode, pinCode))
        .orderBy(postalCodes.postOffice);
    },
    async saveDetails(agentId: string, body: DetailsBody, context: Context) {
      await db.transaction(async (tx) => {
        const [office] = await tx
          .select({ district: postalCodes.district, state: postalCodes.state })
          .from(postalCodes)
          .where(
            and(eq(postalCodes.pinCode, body.pinCode), eq(postalCodes.postOffice, body.postOffice)),
          );
        // The location comes from the directory, never from the client.
        if (!office)
          throw new ApplicationError(
            422,
            "INVALID_POSTAL",
            "Choose a post office for the PIN code",
            { reason: "PROFILE_POST_OFFICE_INVALID" },
          );
        const values = {
          businessName: body.businessName,
          emailEnc: body.email ? seal(keyring, body.email) : null,
          line1Enc: seal(keyring, body.line1),
          line2Enc: body.line2 ? seal(keyring, body.line2) : null,
          pinCode: body.pinCode,
          postOffice: body.postOffice,
          ...office,
          updatedAt: new Date(),
        };
        await tx
          .insert(agentProfiles)
          .values({ agentId, ...values })
          .onConflictDoUpdate({ target: agentProfiles.agentId, set: values });
        await audit(tx, agentId, context, "profile.details.updated", {
          pinCode: body.pinCode,
          emailChanged: Boolean(body.email),
        });
      });
    },

    async iibf(agentId: string): Promise<IibfView> {
      const [row] = await db
        .select({
          status: agentIibfCertificates.status,
          contentType: agentIibfCertificates.contentType,
          size: agentIibfCertificates.size,
          uploadedAt: agentIibfCertificates.uploadedAt,
          reviewReason: agentIibfCertificates.reviewReason,
        })
        .from(agentIibfCertificates)
        .where(eq(agentIibfCertificates.agentId, agentId));
      return row
        ? { ...row, uploadedAt: row.uploadedAt.toISOString() }
        : {
            status: "not_uploaded",
            contentType: null,
            size: null,
            uploadedAt: null,
            reviewReason: null,
          };
    },
    async saveIibf(
      agentId: string,
      contentType: "image/png" | "image/jpeg" | "application/pdf",
      data: Buffer,
      context: Context,
    ) {
      await db.transaction(async (tx) => {
        // Serialize concurrent uploads for one agent.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`iibf:${agentId}`}, 0))`,
        );
        const [existing] = await tx
          .select({ status: agentIibfCertificates.status })
          .from(agentIibfCertificates)
          .where(eq(agentIibfCertificates.agentId, agentId));
        if (existing?.status === "approved")
          throw new ApplicationError(409, "IIBF_APPROVED", "Certificate is already approved", {
            reason: "PROFILE_IIBF_CERTIFICATE_ALREADY_APPROVED",
          });
        const values = {
          contentType,
          size: data.length,
          sha256: createHash("sha256").update(data).digest("hex"),
          data,
          status: "pending_review" as const,
          uploadedAt: new Date(),
          reviewReason: null,
          reviewedAt: null,
        };
        await tx
          .insert(agentIibfCertificates)
          .values({ agentId, ...values })
          .onConflictDoUpdate({ target: agentIibfCertificates.agentId, set: values });
        await audit(tx, agentId, context, "profile.iibf.uploaded", {
          contentType,
          size: data.length,
        });
      });
    },
    async iibfFile(agentId: string) {
      const [row] = await db
        .select({
          contentType: agentIibfCertificates.contentType,
          data: agentIibfCertificates.data,
        })
        .from(agentIibfCertificates)
        .where(eq(agentIibfCertificates.agentId, agentId));
      return row;
    },

    async referralCode(agentId: string) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const [existing] = await db
          .select({ code: agentReferralCodes.code })
          .from(agentReferralCodes)
          .where(eq(agentReferralCodes.agentId, agentId));
        if (existing) return existing.code;
        await db
          .insert(agentReferralCodes)
          .values({ agentId, code: newCode() })
          .onConflictDoNothing();
      }
      throw new Error("Referral code could not be allocated");
    },
    async referrals(agentId: string, page: number) {
      const rows = await db
        .select({
          name: agents.name,
          mobile: agents.mobile,
          status: agents.status,
          joinedAt: agentReferrals.createdAt,
          total: sql<number>`count(*) over ()`.mapWith(Number),
        })
        .from(agentReferrals)
        .innerJoin(agents, eq(agents.id, agentReferrals.referredAgentId))
        .where(eq(agentReferrals.referrerId, agentId))
        .orderBy(desc(agentReferrals.createdAt), desc(agentReferrals.referredAgentId))
        .limit(pageSize + 1)
        .offset((page - 1) * pageSize);
      let total = rows[0]?.total ?? 0;
      if (!rows.length && page > 1) {
        const [count] = await db
          .select({ value: sql<number>`count(*)`.mapWith(Number) })
          .from(agentReferrals)
          .where(eq(agentReferrals.referrerId, agentId));
        total = count?.value ?? 0;
      }
      return {
        total,
        hasMore: rows.length > pageSize,
        items: rows.slice(0, pageSize).map((row) => ({
          name: row.name,
          mobileLast4: row.mobile.slice(-4),
          status: row.status,
          joinedAt: row.joinedAt.toISOString(),
        })),
      };
    },

    async terms(agentId: string) {
      const rows = await db
        .select({
          document: termsAcceptances.document,
          version: termsAcceptances.version,
          acceptedAt: termsAcceptances.acceptedAt,
        })
        .from(termsAcceptances)
        .where(eq(termsAcceptances.agentId, agentId))
        .orderBy(desc(termsAcceptances.acceptedAt));
      return (Object.keys(termsVersions) as (keyof typeof termsVersions)[]).map((document) => {
        // Acceptance of the current version counts; otherwise show the latest older one.
        const accepted =
          rows.find(
            (row) => row.document === document && row.version === termsVersions[document],
          ) ?? rows.find((row) => row.document === document);
        return {
          document,
          currentVersion: termsVersions[document],
          acceptedVersion: accepted?.version ?? null,
          acceptedAt: accepted?.acceptedAt.toISOString() ?? null,
        };
      });
    },
    async acceptTerms(agentId: string, body: AcceptTermsBody, context: Context) {
      if (termsVersions[body.document] !== body.version)
        throw new ApplicationError(409, "TERMS_VERSION_CHANGED", "These terms have been updated", {
          reason: "PROFILE_TERMS_VERSION_STALE",
        });
      await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(termsAcceptances)
          .values({ agentId, document: body.document, version: body.version })
          .onConflictDoNothing()
          .returning({ document: termsAcceptances.document });
        // A repeat click records nothing and audits nothing.
        if (inserted.length)
          await audit(tx, agentId, context, "profile.terms.accepted", {
            document: body.document,
            version: body.version,
          });
      });
    },
  };
}
