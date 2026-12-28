import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { validateConfig } from "./config";

async function load() {
  const origin = window.location.origin;
  if (process.env.NODE_ENV === "development" && process.env.SALES_MOCK === "1") {
    const { startMocks } = await import("./mocks/browser");
    await startMocks(origin);
    return origin;
  }
  const response = await fetch("/config.json", {
    cache: "no-store",
    redirect: "error",
    credentials: "omit",
  });
  if (!response.ok) throw new Error();
  return validateConfig(await response.json(), origin);
}
const root = createRoot(document.getElementById("root")!);
function render(origin?: string) {
  root.render(
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App origin={origin} />
    </BrowserRouter>,
  );
}
void load().then(render, () => render());
