import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [
    { path: "/pg", lazy: () => import("./PgPage") },
    { path: "/pg/return", lazy: () => import("./ReturnPage") },
  ],
  services: [
    {
      code: "pg",
      name: "Card payments",
      path: "/pg",
      icon: "card",
      entitlement: "pg",
    },
  ],
} satisfies RemoteRoutes;
