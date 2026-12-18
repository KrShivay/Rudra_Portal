import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { agentIdentityProofs } from "../../platform/db-schema.js";

type ProofKind = "pan" | "dob";
type PepperVersion = Config["IDENTITY_PEPPER_CURRENT_VERSION"];
type ProofDatabase = Pick<Database["db"], "insert">;
const normalizePan = (value: string) => value.trim().toUpperCase();
export const panValue = z
  .string()
  .max(64)
  .refine((value) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalizePan(value)));
export const dobValue = z.iso.date();
export function createProofRepository(db: ProofDatabase, config: Config) {
  const currentVersion = config.IDENTITY_PEPPER_CURRENT_VERSION;
  const pepper = (version: PepperVersion) => config[`IDENTITY_PEPPER_V${version}`];
  function proofHmac(kind: ProofKind, value: string, version: PepperVersion) {
    return createHmac("sha256", pepper(version))
      .update(`${kind}:${kind === "pan" ? normalizePan(value) : value}`)
      .digest("hex");
  }
  return {
    proofHmac,
    async writeProofs(agentId: string, { pan, dob }: { pan?: string; dob?: string }) {
      if (pan === undefined && dob === undefined) return;
      const values = {
        ...(pan === undefined
          ? {}
          : { panHmac: proofHmac("pan", panValue.parse(pan), currentVersion) }),
        ...(dob === undefined
          ? {}
          : { dobHmac: proofHmac("dob", dobValue.parse(dob), currentVersion) }),
        pepperVersion: currentVersion,
        updatedAt: new Date(),
      };
      // A partial write cannot relabel a retained HMAC made with another pepper.
      const [updated] = await db
        .insert(agentIdentityProofs)
        .values({ agentId, ...values })
        .onConflictDoUpdate({
          target: agentIdentityProofs.agentId,
          set: values,
          setWhere: sql`${agentIdentityProofs.pepperVersion} = ${currentVersion}
            OR (${pan !== undefined} OR ${agentIdentityProofs.panHmac} IS NULL)
            AND (${dob !== undefined} OR ${agentIdentityProofs.dobHmac} IS NULL)`,
        })
        .returning({ agentId: agentIdentityProofs.agentId });
      if (!updated)
        throw new ApplicationError(
          409,
          "PROOFS_REQUIRE_BOTH",
          "Pepper rotation requires both existing identity proofs",
          undefined,
          { reason: "STAFF_AGENT_PROOF_ROTATION_PAIR_MISSING" },
        );
    },
  };
}
