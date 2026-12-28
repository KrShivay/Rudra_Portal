import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { Database } from "../../platform/db.js";
import type { Config } from "../../platform/config.js";
import {
  agents,
  agentCredentials,
  entitlements,
  termsAcceptances,
} from "../../platform/db-schema.js";
import { termsVersions } from "../profile/schemas.js";
import { dummyPasswordHash, verifyPassword } from "@rd/server-kit/password";

type SetupItem = "password_change" | "pin_setup" | "tpin_setup";
interface Profile {
  id: string;
  agentCode: string;
  mobile: string;
  name: string;
  role: string;
  entitlements: Array<{ serviceCode: string; enabled: boolean }>;
}
type AgentProfile = Profile & {
  status: string;
  createdAt: Date;
  tpinChangedAt: Date | null;
  required: SetupItem[];
  moneyBlockedUntil: Date | null;
  termsAccepted?: boolean;
  generation?: number;
};
type LoginResult =
  | { agentId: string; generation?: number }
  | { reason: string; deniedAgentId?: string; wrongPasswordFor?: string; justLocked?: boolean };

export function passwordFailure(
  config: Config,
  row: Pick<typeof agentCredentials.$inferSelect, "lockedUntil" | "failedCount">,
  now: Date,
) {
  const failedCount = (row.lockedUntil ? 0 : row.failedCount) + 1;
  const lockedUntil =
    failedCount >= config.AUTH_LOCK_THRESHOLD
      ? new Date(now.getTime() + config.AUTH_LOCK_SECONDS * 1000)
      : null;
  return { failedCount, lockedUntil };
}
export interface AuthRepository {
  completeLogin(agentId: string, generation: number): Promise<boolean>;
  authenticate(mobile: string, password: string): Promise<LoginResult>;
  profile(agentId: string): Promise<AgentProfile | null>;
}

export function createAuthRepository(database: Database, config: Config): AuthRepository {
  return {
    async authenticate(mobile, password) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const [snapshot] = await database.db
          .select({ agentId: agents.id, passwordHash: agentCredentials.passwordHash })
          .from(agents)
          .leftJoin(agentCredentials, eq(agentCredentials.agentId, agents.id))
          .where(eq(agents.mobile, mobile));
        const verified = await verifyPassword(
          snapshot?.passwordHash ?? (await dummyPasswordHash),
          password,
        );
        const result = await database.db.transaction(async (tx): Promise<LoginResult | null> => {
          // Serialize login decisions with status changes and concurrent failed attempts.
          const [agent] = await tx
            .select()
            .from(agents)
            .where(eq(agents.mobile, mobile))
            .for("update");
          const [credential] = agent
            ? await tx
                .select()
                .from(agentCredentials)
                .where(eq(agentCredentials.agentId, agent.id))
                .for("update")
            : [];
          if (!agent || !credential) return { reason: "INVALID_CREDENTIALS" };
          if (agent.id !== snapshot?.agentId || credential.passwordHash !== snapshot.passwordHash)
            return null;
          const now = new Date();
          const wrong = !verified ? { wrongPasswordFor: agent.id } : {};
          if (credential.lockedUntil && credential.lockedUntil > now)
            return { reason: "ACCOUNT_LOCKED", deniedAgentId: agent.id, ...wrong };
          if (agent.status !== "active") return { reason: "ACCOUNT_DISABLED", ...wrong };
          if (!verified) {
            const failure = passwordFailure(config, credential, now);
            await tx
              .update(agentCredentials)
              .set(failure)
              .where(eq(agentCredentials.agentId, agent.id));
            return {
              reason: "INVALID_CREDENTIALS",
              deniedAgentId: agent.id,
              ...wrong,
              justLocked: !!failure.lockedUntil,
            };
          }
          if (
            credential.mustChange &&
            credential.temporaryExpiresAt &&
            credential.temporaryExpiresAt <= now
          )
            return { reason: "temporary_expired", deniedAgentId: agent.id };
          return { agentId: agent.id, generation: credential.generation };
        });
        // A concurrent reset or replacement requires a fresh verification after unlocking.
        if (result) return result;
      }
      return { reason: "INVALID_CREDENTIALS" };
    },
    async completeLogin(agentId, generation) {
      const now = new Date();
      const rows = await database.db
        .update(agentCredentials)
        .set({ failedCount: 0, lockedUntil: null })
        .where(
          and(
            eq(agentCredentials.agentId, agentId),
            eq(agentCredentials.generation, generation),
            or(isNull(agentCredentials.lockedUntil), lte(agentCredentials.lockedUntil, now)),
          ),
        )
        .returning({ id: agentCredentials.agentId });
      return rows.length === 1;
    },
    async profile(agentId) {
      // One round trip: the session guard calls this on every protected request.
      // agentCredentials is 1:1; entitlements repeat the agent row.
      const rows = await database.db
        .select({
          agent: agents,
          generation: agentCredentials.generation,
          mustChange: agentCredentials.mustChange,
          hasPin: sql<boolean>`${agentCredentials.pinHash} is not null`,
          hasTpin: sql<boolean>`${agentCredentials.tpinHash} is not null`,
          moneyBlockedUntil: agentCredentials.moneyBlockedUntil,
          tpinChangedAt: agentCredentials.tpinChangedAt,
          serviceCode: entitlements.serviceCode,
          enabled: entitlements.enabled,
          termsAccepted: sql<boolean>`${termsAcceptances.agentId} is not null`,
        })
        .from(agents)
        .leftJoin(agentCredentials, eq(agentCredentials.agentId, agents.id))
        .leftJoin(entitlements, eq(entitlements.agentId, agents.id))
        .leftJoin(
          termsAcceptances,
          and(
            eq(termsAcceptances.agentId, agents.id),
            eq(termsAcceptances.document, "terms"),
            eq(termsAcceptances.version, termsVersions.terms),
          ),
        )
        .where(eq(agents.id, agentId));
      const [first] = rows;
      if (!first || first.agent.status !== "active") return null;
      const { agent } = first;
      const permissions = rows.flatMap(({ serviceCode, enabled }) =>
        serviceCode === null || enabled === null ? [] : [{ serviceCode, enabled }],
      );
      return {
        generation: first.generation ?? 0,
        id: agent.id,
        agentCode: agent.agentCode.toString(),
        mobile: agent.mobile,
        name: agent.name,
        role: agent.role,
        status: agent.status,
        createdAt: agent.createdAt,
        tpinChangedAt: first.tpinChangedAt,
        entitlements: permissions,
        required: [
          ...(first.mustChange ? (["password_change"] as const) : []),
          ...(first.hasPin ? [] : (["pin_setup"] as const)),
          ...(first.hasTpin ? [] : (["tpin_setup"] as const)),
        ],
        moneyBlockedUntil: first.moneyBlockedUntil,
        termsAccepted: Boolean(first.termsAccepted),
      };
    },
  };
}
