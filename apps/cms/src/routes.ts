import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [{ path: "/cms", lazy: () => import("./CmsPage") }],
  services: [
    {
      code: "cms",
      name: "Cash collection",
      path: "/cms",
      icon: "payments",
      entitlement: "cms",
    },
  ],
} satisfies RemoteRoutes;
