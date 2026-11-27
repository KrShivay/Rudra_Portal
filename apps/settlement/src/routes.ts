import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [{ path: "/settlement", lazy: () => import("./SettlementPage") }],
  services: [
    {
      code: "settlement",
      name: "Settlement",
      path: "/settlement",
      icon: "settlement",
      entitlement: "settlement",
    },
  ],
} satisfies RemoteRoutes;
