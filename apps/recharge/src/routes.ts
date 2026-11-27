import { redirect } from "react-router-dom";
import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [
    { path: "/recharge", lazy: () => import("./RechargePage") },
    {
      path: "/recharge/history",
      lazy: async () => ({ loader: () => redirect("/recharge?tab=today") }),
    },
  ],
  services: [
    {
      code: "recharge",
      name: "Recharge",
      path: "/recharge",
      icon: "smartphone",
      entitlement: "recharge",
      reportService: "recharge",
    },
  ],
} satisfies RemoteRoutes;
