import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setLanguage, type PackFetcher } from "@rd/ui";
import { App } from "../src/App";

const origin = "https://kyc-api.example.test";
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

function renderKyc(packFetcher: PackFetcher) {
  return render(
    <MemoryRouter
      initialEntries={["/login"]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <App adminApiUrl={origin} packFetcher={packFetcher} />
    </MemoryRouter>,
  );
}

describe("kyc-web locale packs and switcher", () => {
  it("renders bundled EN offline and falls back cleanly", async () => {
    const offlineFetcher: PackFetcher = {
      async locales() {
        throw new Error("offline");
      },
      async pack() {
        throw new Error("offline");
      },
    };
    renderKyc(offlineFetcher);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByTestId("kyc-language-switch")).toBeInTheDocument();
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
            "kyc.messages.signIn": "केवायसी साइन इन",
          };
        }
        return {};
      },
    };

    renderKyc(fakeFetcher);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("kyc-language-switch"));
    const mrOption = await screen.findByTestId("kyc-language-switch-mr");
    fireEvent.click(mrOption);

    await waitFor(() => {
      expect(document.documentElement.lang).toBe("mr");
      expect(document.documentElement.dir).toBe("ltr");
      expect(screen.getByRole("heading", { name: "केवायसी साइन इन" })).toBeInTheDocument();
    });
  });
});
