import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [
    { path: "/dmt", lazy: () => import("./DmtPage") },
    {
      path: "/dmt/history",
      lazy: () =>
        import("./DmtPage").then(({ HistoryRedirect }) => ({ Component: HistoryRedirect })),
    },
  ],
  services: [
    {
      code: "bc",
      name: "Money transfer",
      path: "/dmt",
      icon: "transfer",
      entitlement: "bc",
      reportService: "bc",
    },
  ],
} satisfies RemoteRoutes;
