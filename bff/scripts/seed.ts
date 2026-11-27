import { and, eq, inArray, sql } from "drizzle-orm";
import { loadConfig } from "../src/platform/config.js";
import { createDatabase } from "../src/platform/db.js";
import { agents, agentCredentials, entitlements } from "../src/platform/db-schema.js";
import { createProofRepository, fixtureProofs } from "../src/modules/auth/proofs.js";
import { hashPassword } from "@rd/server-kit/password";

// Check the actual process environment before any connection or writes.
if (process.env.NODE_ENV === "production")
  throw new Error("Development seed forbidden in production");
const config = loadConfig();
if (config.NODE_ENV !== "development") throw new Error("Seed requires NODE_ENV=development");
const database = createDatabase(config);
try {
  const passwordHash = await hashPassword("Fake-development-only!42");
  const pinHash = await hashPassword("246810");
  const tpinHash = await hashPassword("135790");
  await database.db.transaction(async (tx) => {
    const proofs = createProofRepository(tx, config);
    // 1: ready; 2: first login (PIN and TPIN still to set); 3: suspended.
    for (const [index, status, ready] of [
      [1, "active", true],
      [2, "active", false],
      [3, "suspended", false],
    ] as const) {
      const [agent] = await tx
        .insert(agents)
        .values({
          mobile: `900000000${index}`,
          name: `Fictional Agent ${index}`,
          status,
        })
        .onConflictDoNothing()
        .returning();
      if (!agent) continue;
      await proofs.writeProofs(agent.id, fixtureProofs);
      await tx.insert(agentCredentials).values({
        agentId: agent.id,
        passwordHash,
        ...(ready ? { pinHash, tpinHash, tpinChangedAt: new Date() } : {}),
      });
      await tx.insert(entitlements).values([
        { agentId: agent.id, serviceCode: "recharge", enabled: true },
        { agentId: agent.id, serviceCode: "bbps", enabled: true },
      ]);
    }
    // Keep settlement in sync for development seed agents already entitled to BC.
    await tx
      .insert(entitlements)
      .select(
        tx
          .select({
            agentId: entitlements.agentId,
            serviceCode: sql<string>`'settlement'`.as("service_code"),
            enabled: sql<boolean>`true`.as("enabled"),
          })
          .from(entitlements)
          .innerJoin(agents, eq(agents.id, entitlements.agentId))
          .where(
            and(
              eq(entitlements.serviceCode, "bc"),
              eq(entitlements.enabled, true),
              inArray(agents.mobile, ["9000000001", "9000000002", "9000000003"]),
            ),
          ),
      )
      .onConflictDoNothing();
  });
} finally {
  await database.close();
}
