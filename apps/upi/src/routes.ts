import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [{ path: "/upi", lazy: () => import("./UpiPage") }],
  services: [
    {
      code: "upi",
      name: "UPI cash withdrawal",
      path: "/upi",
      icon: "qr",
      entitlement: "upi",
    },
  ],
} satisfies RemoteRoutes;
