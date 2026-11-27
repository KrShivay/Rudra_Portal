import type { AuthRepository } from "../auth/repository.js";
import type { createDashboardRepository } from "./repository.js";
import { dashboardSummaryWindow, mapDashboardSummary } from "./summary.js";

type AgentProfile = NonNullable<Awaited<ReturnType<AuthRepository["profile"]>>>;
const enabledEntitlements = (profile: AgentProfile) =>
  profile.entitlements.filter(({ enabled }) => enabled).map(({ serviceCode }) => serviceCode);

export function dashboardProfile(profile: AgentProfile) {
  const { id, name, mobile, status, role, createdAt, required, tpinChangedAt, moneyBlockedUntil } =
    profile;
  return {
    id,
    name,
    mobile,
    status,
    role,
    createdAt: createdAt.toISOString(),
    entitlements: enabledEntitlements(profile).sort(),
    factors: {
      pinSet: !required.includes("pin_setup"),
      tpinSet: !required.includes("tpin_setup"),
      tpinChangedAt: tpinChangedAt?.toISOString() ?? null,
    },
    moneyBlockedUntil:
      moneyBlockedUntil && moneyBlockedUntil.getTime() > Date.now()
        ? moneyBlockedUntil.toISOString()
        : null,
  };
}

export function createDashboardService(repository: ReturnType<typeof createDashboardRepository>) {
  return {
    async summary(agentId: string) {
      const asOf = new Date();
      const { dates, from, until } = dashboardSummaryWindow(asOf);
      const rows = await repository.summaryRows(agentId, from, until);
      return mapDashboardSummary(asOf, dates, rows);
    },
    async home(
      profile: AgentProfile,
      logFailure: (section: "banners" | "notices" | "incidents") => void,
    ) {
      const content = async <T>(
        section: "banners" | "notices" | "incidents",
        query: () => PromiseLike<T[]>,
      ) => {
        try {
          return await query();
        } catch {
          logFailure(section);
          return [];
        }
      };
      const [catalogue, banners, notices, incidents, recentTransactions] = await Promise.all([
        repository.tiles(),
        content("banners", repository.banners),
        content("notices", repository.notices),
        content("incidents", () => repository.activeIncidents(new Date())),
        repository.recentTransactions(profile.id),
      ]);
      const incidentsByService = new Map(
        incidents.map(({ serviceCode, status, message }) => [serviceCode, { status, message }]),
      );
      const enabled = new Set(enabledEntitlements(profile));
      return {
        tiles: catalogue.map((tile) => ({
          ...tile,
          available: enabled.has(tile.code),
          incident: incidentsByService.get(tile.code) ?? null,
        })),
        banners,
        notices: notices.map(({ publishedAt, ...notice }) => ({
          ...notice,
          publishedAt: publishedAt.toISOString(),
        })),
        recentTransactions: recentTransactions.map(({ id, service, amount, state, createdAt }) => ({
          id,
          service,
          amount,
          state,
          createdAt,
        })),
      };
    },
  };
}
