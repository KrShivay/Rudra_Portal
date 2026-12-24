import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { BrowserRouter } from "react-router-dom";
import {
  Alert,
  Box,
  ThemeModeProvider,
  Typography,
  applyCachedBrand,
  refreshBrandConfig,
} from "@rd/ui";
import { App } from "./App";
import { AuthCard } from "./auth";
import { messages as m } from "./messages";
import { createAdminStore } from "./store";

const root = createRoot(document.getElementById("root")!);

async function start() {
  const response = await fetch("/config.json", { cache: "no-store" });
  if (!response.ok) throw new Error(m.configError);
  const config: unknown = await response.json();
  if (
    !config ||
    typeof config !== "object" ||
    !("adminApiUrl" in config) ||
    typeof config.adminApiUrl !== "string"
  )
    throw new Error(m.configError);
  const url = new URL(config.adminApiUrl);
  if (
    url.origin !== config.adminApiUrl ||
    (url.protocol !== "https:" &&
      !(process.env.NODE_ENV === "development" && url.protocol === "http:"))
  )
    throw new Error(m.configError);
  if ("devTools" in config && process.env.NODE_ENV === "production") {
    throw new Error(m.configError);
  }
  const releaseId =
    "releaseId" in config && typeof config.releaseId === "string" ? config.releaseId : undefined;
  void refreshBrandConfig({ url: `${url.origin}/admin/config/v1/brand` });
  root.render(
    <Provider store={createAdminStore(url.origin)}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App adminApiUrl={url.origin} releaseId={releaseId} />
      </BrowserRouter>
    </Provider>,
  );
}

function renderStatus(failed = false) {
  root.render(
    <ThemeModeProvider>
      <Box sx={{ display: "flex", minHeight: "100dvh", bgcolor: "var(--rd-fx-background)" }}>
        <AuthCard>
          {failed ? (
            <Alert severity="error">{m.configError}</Alert>
          ) : (
            <Typography role="status">{m.loading}</Typography>
          )}
        </AuthCard>
      </Box>
    </ThemeModeProvider>,
  );
}

applyCachedBrand();
renderStatus();
void start().catch(() => renderStatus(true));
