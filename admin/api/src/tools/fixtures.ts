import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { isIP } from "node:net";
import { fileURLToPath } from "node:url";
import { and, eq, sql } from "drizzle-orm";
import { appendAudit } from "../platform/audit.js";
import { loadConfig, type Config } from "../platform/config.js";
import { createDatabase } from "../platform/db.js";
import { backofficeUsers, banners, creditAccounts, kycGrants } from "../platform/db-schema.js";
import { hashPassword } from "@rd/server-kit/password";
import { createRedis, redisPrefix } from "../platform/redis.js";

// Match both titles used in e2e/admin/backoffice.spec.ts.
const e2eBannerTitle =
  "^Test banner [0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}( edited)?$";

const fictionalStaff = [
  { role: "admin", email: "admin@backoffice.example" },
  { role: "manager", email: "manager@backoffice.example" },
  { role: "officer", email: "officer@backoffice.example" },
  { role: "support", email: "support@backoffice.example" },
  { role: "kyc_officer", email: "kyc_officer@backoffice.example", name: "Fictional KYC Officer" },
  {
    role: "kyc_officer",
    email: "kyc_officer_2@backoffice.example",
    name: "Fictional KYC Officer Two",
  },
  { role: "kyc_manager", email: "kyc_manager@backoffice.example", name: "Fictional KYC Manager" },
] as const;

const fictionalAccounts = [
  {
    bankName: "Fictional Bank",
    accountLast4: "0001",
    ifsc: "FICT0000001",
    accountRef: "fict-bank-0001",
    modes: ["neft", "rtgs", "imps"],
  },
  {
    bankName: "Fictional Cooperative Bank",
    accountLast4: "0002",
    ifsc: "FICT0000002",
    accountRef: "fict-coop-0002",
    modes: ["neft", "imps", "cash"],
  },
] satisfies (typeof creditAccounts.$inferInsert)[];

async function clearStaffLoginCounters(config: Config) {
  const redis = createRedis(config);
  try {
    await redis.connect();
    await redis.del(
      ...fictionalStaff.map(
        ({ email }) => `login:email:${createHash("sha256").update(email).digest("hex")}`,
      ),
    );

    // The rate-limit store appends the method and full route to its namespace.
    const loginIpPrefix = `${redisPrefix}login:ip:POST/admin/auth/v1/login-`;
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(cursor, "MATCH", `${loginIpPrefix}*`, "COUNT", 100);
      // SCAN returns physical keys. DEL adds the client prefix itself.
      const loginKeys = keys
        .filter((key) => isIP(key.slice(loginIpPrefix.length)))
        .map((key) => key.slice(redisPrefix.length));
      if (loginKeys.length) await redis.del(...loginKeys);
      cursor = next;
    } while (cursor !== "0");
  } finally {
    redis.disconnect();
  }
}

async function provision(reset: boolean, password: string) {
  const config = loadConfig();
  const database = createDatabase(config);
  try {
    const passwordHash = await hashPassword(password);
    await database.db.transaction(async (tx) => {
      if (reset) {
        await tx
          .update(banners)
          .set({ removedAt: new Date() })
          .where(
            and(
              sql`${banners.title} ~ ${e2eBannerTitle}`,
              eq(banners.body, "Fictional test announcement"),
            ),
          );
      }
      for (const account of fictionalAccounts) {
        const insert = tx.insert(creditAccounts).values(account);
        if (reset)
          await insert.onConflictDoUpdate({
            target: creditAccounts.accountRef,
            set: { ...account, active: true, updatedAt: new Date() },
          });
        else await insert.onConflictDoNothing({ target: creditAccounts.accountRef });
      }
      for (const staff of fictionalStaff) {
        const { role, email } = staff;
        const name =
          "name" in staff ? staff.name : `Fictional ${role[0]!.toUpperCase()}${role.slice(1)}`;
        const state = {
          name,
          role,
          grants:
            role === "kyc_manager"
              ? [...kycGrants]
              : role === "kyc_officer"
                ? ["kyc_document_verification" as const]
                : [],
          passwordHash,
          mustChange: false,
          temporaryExpiresAt: null,
          disabledAt: null,
          lockedUntil: null,
          failedCount: 0,
        };
        const [inserted] = await tx
          .insert(backofficeUsers)
          .values({ email, ...state })
          .onConflictDoNothing()
          .returning({ id: backofficeUsers.id, role: backofficeUsers.role });
        const [updated] =
          reset && !inserted
            ? await tx
                .update(backofficeUsers)
                .set({
                  ...state,
                  generation: sql`${backofficeUsers.generation} + 1`,
                  updatedAt: new Date(),
                })
                .where(sql`lower(${backofficeUsers.email}) = ${email}`)
                .returning({ id: backofficeUsers.id, role: backofficeUsers.role })
            : [];
        const actor = inserted ?? updated;
        if (actor)
          await appendAudit(
            tx,
            { requestId: randomUUID(), ip: "127.0.0.1", actor },
            reset ? "user.fixture_reset" : "user.fixture_create",
            actor.id,
          );
      }
    });
    if (reset) await clearStaffLoginCounters(config);
  } finally {
    await database.close();
  }
}

export async function runFixtures() {
  if (
    process.env.DEPLOY_ENV !== "test" ||
    !existsSync(process.env.TEST_AUTH_HOST_MARKER || "/etc/rudra-test-auth")
  )
    throw new Error("Admin fixtures require DEPLOY_ENV=test and the test-auth host marker");
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--reset"))
    throw new Error("Usage: fixtures [--reset]");
  const password = process.env.ADMIN_FIXTURE_PASSWORD;
  if (!password || password.length < 12 || password.length > 128)
    throw new Error("ADMIN_FIXTURE_PASSWORD must contain 12–128 characters");
  try {
    await provision(args[0] === "--reset", password);
  } catch {
    // Driver errors can include SQL parameters and connection credentials.
    throw new Error("Unable to provision back-office fixtures");
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await runFixtures();
