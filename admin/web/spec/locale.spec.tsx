import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setLanguage, type PackFetcher } from "@rd/ui";
import { App } from "../src/App";
import { createAdminStore } from "../src/store";

const origin = "https://admin-api.v2.localhost:8443";
const server = setupServer(
  http.get(`${origin}/admin/auth/v1/me`, () =>
    HttpResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  localStorage.removeItem("rd.language");
  setLanguage("en");
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
});
afterAll(() => server.close());

function renderAdmin(packFetcher: PackFetcher) {
  return render(
    <Provider store={createAdminStore(origin)}>
      <MemoryRouter
        initialEntries={["/login"]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <App adminApiUrl={origin} packFetcher={packFetcher} />
      </MemoryRouter>
    </Provider>,
  );
}

describe("admin-web locale packs and switcher", () => {
  it("renders bundled EN offline and falls back cleanly", async () => {
    const offlineFetcher: PackFetcher = {
      async locales() {
        throw new Error("offline");
      },
      async pack() {
        throw new Error("offline");
      },
    };
    renderAdmin(offlineFetcher);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByTestId("admin-language-switch")).toBeInTheDocument();
  });

  it("switches to a third locale from server pack without rebuild and updates html lang/dir", async () => {
    const fakeFetcher: PackFetcher = {
      async locales() {
        return [
          { tag: "en", nativeName: "English", direction: "ltr", fallbackChain: [] },
          { tag: "hi", nativeName: "हिन्दी", direction: "ltr", fallbackChain: ["en"] },
          { tag: "mr", nativeName: "मराठी", direction: "ltr", fallbackChain: ["hi", "en"] },
        ];
      },
      async pack(tag): Promise<Record<string, string>> {
        if (tag === "mr") {
          return {
            "admin.messages.login": "साइन इन करा",
            "admin.messages.email": "ईमेल पत्ता",
          };
        }
        return {};
      },
    };

    renderAdmin(fakeFetcher);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("admin-language-switch"));
    const mrOption = await screen.findByTestId("admin-language-switch-mr");
    fireEvent.click(mrOption);

    await waitFor(() => {
      expect(document.documentElement.lang).toBe("mr");
      expect(document.documentElement.dir).toBe("ltr");
      expect(screen.getByRole("heading", { name: "साइन इन करा" })).toBeInTheDocument();
    });
  });
});
