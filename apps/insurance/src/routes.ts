import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [{ path: "/insurance", lazy: () => import("./InsurancePage") }],
  services: [
    {
      code: "insurance",
      name: "Insurance & LIC",
      path: "/insurance",
      icon: "shield",
      entitlement: "insurance",
    },
  ],
} satisfies RemoteRoutes;
