import type { GetHomeApiResponse } from "@rd/api-client";
import { serviceIcons, serviceLabels, type RemoteRoutes } from "@rd/platform";
import type { LoadedRemote } from "./remotes";

export const overviewPages = [
  { path: "/dashboard", label: "Home" },
  { path: "/reports", label: "Reports" },
  { path: "/statement", label: "Statement" },
] as const;

export const profilePages = [
  { path: "/profile", label: "Profile" },
  { path: "/profile/pin", label: "Change PIN" },
  { path: "/profile/tpin", label: "Change TPIN" },
  { path: "/profile/password", label: "Change password" },
] as const;

export const [profilePage, ...securityPages] = profilePages;
// Reached from the Profile page; listed so search and page titles know them.
export const profileSectionPages = [
  { path: "/profile/details", label: "My details" },
  { path: "/profile/iibf", label: "IIBF certificate" },
  { path: "/profile/referrals", label: "Referrals" },
  { path: "/profile/terms", label: "Terms and conditions" },
  { path: "/profile/print", label: "Print profile" },
] as const;
export const downloadsPage = { path: "/downloads", label: "Downloads" } as const;
export const kycPage = { path: "/kyc", label: "KYC" } as const;
export const registrationPage = { path: "/registration", label: "Registration" } as const;
export const kycPartnerPage = { path: "/kyc/partners/:id", label: "Partner KYC" } as const;
export const securityPage = { path: "/profile/security", label: "Security" } as const;
// Only distributors see this entry; the BFF refuses everyone else.
export const subagentsPage = { path: "/subagents", label: "Sub-agents" } as const;
export const subagentDetailPage = { path: "/subagents/:id", label: "Sub-agent" } as const;
export const creditDepositBanksPage = {
  path: "/credit/deposit-banks",
  label: "Where to deposit",
} as const;
export const pages = [
  ...overviewPages,
  ...profilePages,
  ...profileSectionPages,
  downloadsPage,
  kycPage,
  registrationPage,
  securityPage,
];

type Service = RemoteRoutes["services"][number];
export type ShellService = Service & { availability: "available" | "not_enabled" | "unavailable" };

// Use the catalogue paths for retry links when a remote cannot supply its registration.
const catalogue = [
  { code: "refunds", name: "Refunds", path: "/refunds", icon: "receipt" },
  { code: "commission", name: "My commission", path: "/commission", icon: "wallet" },
  {
    code: "devices",
    name: "Device booking",
    path: "/devices",
    icon: "device",
    entitlement: "aeps",
  },
  {
    code: "recharge",
    name: serviceLabels.recharge,
    path: "/recharge",
    icon: serviceIcons.recharge,
    entitlement: "recharge",
  },
  {
    code: "bbps",
    name: serviceLabels.bbps,
    path: "/bbps",
    icon: serviceIcons.bbps,
    entitlement: "bbps",
  },
  { code: "bc", name: serviceLabels.bc, path: "/dmt", icon: serviceIcons.bc, entitlement: "bc" },
  {
    code: "settlement",
    name: serviceLabels.settlement,
    path: "/settlement",
    icon: serviceIcons.settlement,
    entitlement: "settlement",
  },
  {
    code: "aeps",
    name: serviceLabels.aeps,
    path: "/aeps",
    icon: serviceIcons.aeps,
    entitlement: "aeps",
  },
  { code: "pg", name: serviceLabels.pg, path: "/pg", icon: serviceIcons.pg, entitlement: "pg" },
  {
    code: "insurance",
    name: serviceLabels.insurance,
    path: "/insurance",
    icon: serviceIcons.insurance,
    entitlement: "insurance",
  },
  {
    code: "cms",
    name: serviceLabels.cms,
    path: "/cms",
    icon: serviceIcons.cms,
    entitlement: "cms",
  },
  {
    code: "network",
    name: serviceLabels.network,
    path: "/network",
    icon: serviceIcons.network,
    entitlement: "network",
  },
  {
    code: "upi",
    name: serviceLabels.upi,
    path: "/upi",
    icon: serviceIcons.upi,
    entitlement: "upi",
  },
  { code: "credit", name: "Wallet top-up", path: "/credit", icon: serviceIcons.credit },
] satisfies Service[];

const serviceRank = new Map(catalogue.map(({ code }, index) => [code, index]));

const serviceGroups = [
  "Send and collect",
  "Cash",
  "Bills and recharge",
  "Cards, loans, cover",
  "Other",
] as const;
type ServiceGroup = (typeof serviceGroups)[number];
const groupByCode = {
  bc: "Send and collect",
  network: "Send and collect",
  cms: "Cash",
  aeps: "Cash",
  upi: "Cash",
  settlement: "Cash",
  credit: "Cash",
  devices: "Cash",
  bbps: "Bills and recharge",
  recharge: "Bills and recharge",
  pg: "Cards, loans, cover",
  insurance: "Cards, loans, cover",
  refunds: "Other",
  commission: "Other",
} satisfies Record<(typeof catalogue)[number]["code"], ServiceGroup>;

export function groupServices(services: ShellService[]) {
  const groups = new Map(serviceGroups.map((label) => [label, [] as ShellService[]]));
  const groupLookup: Readonly<Partial<Record<string, ServiceGroup>>> = groupByCode;
  for (const service of services) {
    const group = Object.hasOwn(groupLookup, service.code) ? groupLookup[service.code] : undefined;
    groups.get(group ?? "Other")?.push(service);
  }
  return [...groups].filter(([, entries]) => entries.length > 0);
}

export function shellServices(
  remotes: LoadedRemote[],
  tiles: GetHomeApiResponse["tiles"] = [],
): ShellService[] {
  const services = remotes.flatMap((remote): ShellService[] => {
    if (remote.failed) {
      const service = catalogue.find(({ path }) => path === `/${remote.name}`);
      return service
        ? [
            {
              ...service,
              availability: tiles.some(({ code, available }) => code === service.code && !available)
                ? "not_enabled"
                : "unavailable",
            },
          ]
        : [];
    }
    return remote.contract.services.map((service) => ({
      ...service,
      name: service.code === "credit" ? "Wallet top-up" : service.name,
      availability: tiles.some(({ code, available }) => service.code === code && !available)
        ? "not_enabled"
        : "available",
    }));
  });

  return services.sort(
    (left, right) =>
      (serviceRank.get(left.code) ?? catalogue.length) -
        (serviceRank.get(right.code) ?? catalogue.length) || left.name.localeCompare(right.name),
  );
}

export const activeTint = { color: "var(--rd-fx-brand-text)", bgcolor: "var(--rd-fx-brand-soft)" };
