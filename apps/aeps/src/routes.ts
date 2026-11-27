import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [
    { path: "/aeps", lazy: () => import("./AepsPage") },
    { path: "/aeps/history", lazy: () => import("./HistoryRedirect") },
  ],
  services: [
    {
      code: "aeps",
      name: "AePS",
      path: "/aeps",
      icon: "fingerprint",
      entitlement: "aeps",
      reportService: "aeps",
    },
  ],
} satisfies RemoteRoutes;
