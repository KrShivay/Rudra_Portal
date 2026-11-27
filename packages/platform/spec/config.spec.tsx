import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { ConfigGate, useAppConfig, useLanguage, useSession } from "../src/index";
const config = {
  apiUrl: "https://api.example.test",
  remotes: { dashboard: "https://portal.example.test/dashboard/mf-manifest.json" },
  flags: { mockApi: false },
};
const server = setupServer(
  http.get("http://localhost/config.json", () => HttpResponse.json(config)),
);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
const fetcher: typeof fetch = (input, init) =>
  fetch(new URL(String(input), "http://localhost"), init);
function Consumer() {
  return (
    <p>
      {useAppConfig().apiUrl} {useSession().status} {useLanguage().language}
    </p>
  );
}
it("loads a valid config and provides config/session/language to children", async () => {
  render(<ConfigGate fetcher={fetcher}>{() => <Consumer />}</ConfigGate>);
  expect(await screen.findByText("https://api.example.test anonymous en")).toBeVisible();
});
it("shows a clear error screen for invalid config", async () => {
  server.use(
    http.get("http://localhost/config.json", () =>
      HttpResponse.json({ ...config, apiUrl: "bad-url" }),
    ),
  );
  render(<ConfigGate fetcher={fetcher}>{() => <Consumer />}</ConfigGate>);
  expect(await screen.findByRole("alert")).toHaveTextContent("Portal configuration unavailable");
  expect(screen.getByRole("button", { name: "Reload portal" })).toBeVisible();
});
it("shows the same error screen when fetching config fails", async () => {
  server.use(
    http.get("http://localhost/config.json", () => new HttpResponse(null, { status: 500 })),
  );
  render(<ConfigGate fetcher={fetcher}>{() => <Consumer />}</ConfigGate>);
  expect(await screen.findByRole("alert")).toHaveTextContent("Check /config.json");
});
