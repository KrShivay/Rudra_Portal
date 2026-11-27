import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [{ path: "/network", lazy: () => import("./NetworkPage") }],
  services: [
    {
      code: "network",
      name: "Network transfers",
      path: "/network",
      icon: "hub",
      entitlement: "network",
    },
  ],
} satisfies RemoteRoutes;
