import { renderStandalone } from "@rd/platform/standalone";
import { routes } from "./routes";

renderStandalone({ routes, label: "wallet funding", apiErrorToasts: false });
