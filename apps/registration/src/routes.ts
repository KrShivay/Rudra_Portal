import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [
    { path: "/registration", lazy: () => import("./RegistrationPage") },
    { path: "/registration/:option", lazy: () => import("./RegistrationPage") },
  ],
  services: [],
} satisfies RemoteRoutes;
