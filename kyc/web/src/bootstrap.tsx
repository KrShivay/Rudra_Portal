import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Alert, ThemeModeProvider, applyCachedBrand, refreshBrandConfig } from "@rd/ui";
import { App } from "./App";
import { AuthCard } from "./auth";
import { Frame } from "./Frame";
import { Loading } from "./forms";
import { messages as m } from "./messages";

const root = createRoot(document.getElementById("root")!);

function renderStatus(failed = false) {
  root.render(
    <ThemeModeProvider>
      <Frame>
        <AuthCard>{failed ? <Alert severity="error">{m.config}</Alert> : <Loading />}</AuthCard>
      </Frame>
    </ThemeModeProvider>,
  );
}

async function apiConfig(): Promise<{ origin: string; releaseId?: string }> {
  if (process.env.NODE_ENV === "development" && process.env.KYC_MOCK === "1") {
    const { startMocks } = await import("./mocks/browser");
    await startMocks(window.location.origin);
    return { origin: window.location.origin };
  }
  const response = await fetch("/config.json", { cache: "no-store" });
  if (!response.ok) throw new Error(m.config);
  const config: unknown = await response.json();
  if (
    !config ||
    typeof config !== "object" ||
    !("adminApiUrl" in config) ||
    typeof config.adminApiUrl !== "string"
  )
    throw new Error(m.config);
  const url = new URL(config.adminApiUrl);
  if (
    config.adminApiUrl !== url.origin ||
    (url.protocol !== "https:" &&
      !(process.env.NODE_ENV === "development" && url.protocol === "http:"))
  )
    throw new Error(m.config);
  if ("devTools" in config && process.env.NODE_ENV === "production") {
    throw new Error(m.config);
  }
  const releaseId =
    "releaseId" in config && typeof config.releaseId === "string" ? config.releaseId : undefined;
  return { origin: url.origin, releaseId };
}

applyCachedBrand();
renderStatus();
void apiConfig()
  .then(({ origin, releaseId }) => {
    void refreshBrandConfig({ url: `${origin}/admin/config/v1/brand` });
    root.render(
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App adminApiUrl={origin} releaseId={releaseId} />
      </BrowserRouter>,
    );
  })
  .catch(() => renderStatus(true));
