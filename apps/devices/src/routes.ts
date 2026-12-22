import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [{ path: "/devices", lazy: () => import("./DevicesPage") }],
  services: [
    {
      code: "devices",
      name: "Device booking",
      path: "/devices",
      icon: "device",
      entitlement: "aeps",
    },
  ],
} satisfies RemoteRoutes;
