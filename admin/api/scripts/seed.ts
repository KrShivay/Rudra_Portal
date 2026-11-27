import { randomUUID } from "node:crypto";
import { appendAudit } from "../src/platform/audit.js";
import { loadConfig } from "../src/platform/config.js";
import { createDatabase } from "../src/platform/db.js";
import { backofficeUsers, kycGrants } from "../src/platform/db-schema.js";
import { hashPassword } from "@rd/server-kit/password";

if (process.env.NODE_ENV !== "development") throw new Error("Seed requires NODE_ENV=development");
const database = createDatabase(loadConfig());
try {
  const passwordHash = await hashPassword("Fake-backoffice-only!42");
  await database.db.transaction(async (tx) => {
    for (const [role, name] of [
      ["admin", "Fictional Administrator"],
      ["manager", "Fictional Manager"],
      ["officer", "Fictional Officer"],
      ["support", "Fictional Support"],
      ["kyc_officer", "Fictional KYC Officer"],
      ["kyc_manager", "Fictional KYC Manager"],
    ] as const) {
      const [actor] = await tx
        .insert(backofficeUsers)
        .values({
          email: `${role}@backoffice.example`,
          name,
          role,
          grants:
            role === "kyc_manager"
              ? [...kycGrants]
              : role === "kyc_officer"
                ? ["kyc_document_verification"]
                : [],
          passwordHash,
          mustChange: true,
        })
        .onConflictDoNothing()
        .returning({ id: backofficeUsers.id, role: backofficeUsers.role });
      if (actor)
        await appendAudit(
          tx,
          { requestId: randomUUID(), ip: "127.0.0.1", actor },
          "user.seed",
          actor.id,
        );
    }
  });
} finally {
  await database.close();
}
