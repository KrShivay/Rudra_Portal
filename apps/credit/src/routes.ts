import { replace } from "react-router-dom";
import type { RemoteRoutes } from "@rd/platform";

export const routes = {
  routes: [
    { path: "/credit", lazy: () => import("./LoadWalletPage") },
    { path: "/credit/deposit-banks", lazy: () => import("./DepositBanksPage") },
    {
      path: "/credit/requests",
      lazy: () => Promise.resolve({ loader: () => replace("/credit?tab=today") }),
    },
  ],
  services: [
    {
      code: "credit",
      name: "Load wallet",
      path: "/credit",
      icon: "wallet",
      reportService: "credit",
    },
  ],
} satisfies RemoteRoutes;
