import { createHmac, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Config } from "../../platform/config.js";
import type { Database } from "../../platform/db.js";
import { agentIdentityProofs } from "../../platform/db-schema.js";

type ProofKind = "pan" | "dob";
type PepperVersion = Config["IDENTITY_PEPPER_CURRENT_VERSION"];
type ProofDatabase = Pick<Database["db"], "select" | "insert">;
const normalizePan = (value: string) => value.trim().toUpperCase();
export const panValue = z
  .string()
  .max(64)
  .refine((value) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalizePan(value)));
export const dobValue = z.iso.date();
export const fixtureProofs = { pan: "ABCDE1234F", dob: "1990-01-01" };
export const absentAgentId = "00000000-0000-0000-0000-000000000000";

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
    async checkProof(agentId: string | null, kind: ProofKind, value: string) {
      const [row] = await db
        .select()
        .from(agentIdentityProofs)
        .where(eq(agentIdentityProofs.agentId, agentId ?? absentAgentId));
      const version = row?.pepperVersion;
      const knownVersion = version === "1" || version === "2";
      const expected = kind === "pan" ? row?.panHmac : row?.dobHmac;
      const usable =
        knownVersion && !!pepper(version) && !!expected && /^[a-f0-9]{64}$/.test(expected);
      const actual = proofHmac(
        kind,
        value,
        knownVersion && pepper(version) ? version : currentVersion,
      );
      const matches = timingSafeEqual(
        Buffer.from(actual, "hex"),
        usable ? Buffer.from(expected, "hex") : Buffer.alloc(32),
      );
      return matches && usable && agentId !== null;
    },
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
      if (!updated) throw new Error("Pepper rotation requires both existing identity proofs");
    },
  };
}
