import type { RemoteRoutes } from "@rd/platform";

// Pages in a group already load together. Import them together so Rspack can
// reuse their imports in the same scope.
function groupRoutes<Pages>(load: () => Promise<Pages>) {
  return <Key extends keyof Pages>(path: RemoteRoutes["routes"][number]["path"], page: Key) => ({
    path,
    lazy: async () => ({ Component: (await load())[page] }),
  });
}

const account = groupRoutes(() => import(/* webpackChunkName: "account" */ "./account-routes"));
const history = groupRoutes(() => import(/* webpackChunkName: "history" */ "./history-routes"));

export const routes = {
  routes: [
    history("/dashboard", "Dashboard"),
    history("/reports", "Reports"),
    account("/profile", "Profile"),
    account("/downloads", "Downloads"),
    account("/profile/security", "Security"),
    history("/statement", "Statement"),
    account("/kyc", "Kyc"),
    account("/kyc/partners/:id", "KycRecord"),
    account("/subagents", "Subagents"),
    account("/subagents/:id", "SubagentDetail"),
    history("/refunds", "Refunds"),
    history("/commission", "Commission"),
    account("/profile/details", "ProfileDetails"),
    account("/profile/iibf", "Iibf"),
    account("/profile/referrals", "Referrals"),
    account("/profile/terms", "ProfileTerms"),
    account("/profile/print", "ProfilePrint"),
    account("/profile/pin", "ChangePin"),
    account("/profile/tpin", "ChangeTpin"),
    account("/profile/password", "ChangePassword"),
  ],
  services: [
    { code: "refunds", name: "Refunds", path: "/refunds", icon: "receipt" },
    { code: "commission", name: "My commission", path: "/commission", icon: "wallet" },
  ],
} satisfies RemoteRoutes;
