import { redirect } from "react-router-dom";
import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [
    { path: "/bbps", lazy: () => import("./BbpsPage") },
    { path: "/bbps/history", lazy: async () => ({ loader: () => redirect("/bbps?tab=today") }) },
  ],
  services: [
    {
      code: "bbps",
      name: "Bill payments",
      path: "/bbps",
      icon: "receipt",
      entitlement: "bbps",
      reportService: "bbps",
    },
  ],
} satisfies RemoteRoutes;
