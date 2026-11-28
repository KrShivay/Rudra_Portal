import { renderStandalone } from "@rd/platform/standalone";
import { routes } from "./routes";

renderStandalone({
  routes,
  label: "dashboard",
  autoLogin: false,
  transactionEvents: false,
  apiErrorToasts: false,
});
