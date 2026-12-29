import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  LanguageSwitch,
  LocaleProvider,
  createPackFetcher,
  setLanguage,
  useLocale,
  usePackMessages,
  type PackFetcher,
} from "../src";

afterEach(() => {
  localStorage.removeItem("rd.language");
  setLanguage("en");
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
});

function Probe() {
  const { locale, dir } = useLocale();
  const msg = usePackMessages("test", {
    title: "Default title",
    nested: { label: "Default label" },
  });
  return (
    <div>
      <LanguageSwitch testId="ui-lang" />
      <span data-testid="probe-locale">{locale}</span>
      <span data-testid="probe-dir">{dir}</span>
      <span data-testid="probe-title">{msg.title}</span>
      <span data-testid="probe-nested">{msg.nested.label}</span>
    </div>
  );
}

describe("@rd/ui LocaleProvider and LanguageSwitch", () => {
  it("loads server locales, applies third locale + rtl dir, and overlays nested keys", async () => {
    const fetcher: PackFetcher = {
      async locales() {
        return [
          { tag: "en", nativeName: "English", direction: "ltr", fallbackChain: [] },
          { tag: "ur", nativeName: "اردو", direction: "rtl", fallbackChain: ["hi", "en"] },
        ];
      },
      async pack(tag): Promise<Record<string, string>> {
        if (tag === "ur") {
          return {
            "test.title": "عنوان",
            "test.nested.label": "لیبل",
          };
        }
        return {};
      },
    };

    render(
      <LocaleProvider fetcher={fetcher}>
        <Probe />
      </LocaleProvider>,
    );

    fireEvent.click(screen.getByTestId("ui-lang"));
    const urItem = await screen.findByTestId("ui-lang-ur");
    fireEvent.click(urItem);

    await waitFor(() => {
      expect(screen.getByTestId("probe-locale")).toHaveTextContent("ur");
      expect(screen.getByTestId("probe-dir")).toHaveTextContent("rtl");
      expect(document.documentElement.lang).toBe("ur");
      expect(document.documentElement.dir).toBe("rtl");
      expect(screen.getByTestId("probe-title")).toHaveTextContent("عنوان");
      expect(screen.getByTestId("probe-nested")).toHaveTextContent("لیبل");
    });
  });

  it("keeps bundled EN/HI when fetcher fails", async () => {
    const failingFetcher: PackFetcher = {
      async locales() {
        throw new Error("offline");
      },
      async pack() {
        throw new Error("offline");
      },
    };

    render(
      <LocaleProvider fetcher={failingFetcher}>
        <Probe />
      </LocaleProvider>,
    );

    expect(screen.getByTestId("probe-title")).toHaveTextContent("Default title");
    fireEvent.click(screen.getByTestId("ui-lang"));
    expect(screen.getByTestId("ui-lang-en")).toBeInTheDocument();
    expect(screen.getByTestId("ui-lang-hi")).toBeInTheDocument();
  });

  it("builds surface pack fetcher URLs", async () => {
    const calls: string[] = [];
    const fetcher = createPackFetcher("https://admin-api.test/kyc/i18n/v1", "kyc", (async (
      url: string,
    ) => {
      calls.push(url);
      if (url.endsWith("/locales")) {
        return new Response(JSON.stringify([{ tag: "en", nativeName: "English" }]), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ messages: { "kyc.messages.app": "KYC" } }), {
        status: 200,
      });
    }) as typeof fetch);

    expect(await fetcher.locales()).toHaveLength(1);
    expect(await fetcher.pack("en")).toEqual({ "kyc.messages.app": "KYC" });
    expect(calls).toEqual([
      "https://admin-api.test/kyc/i18n/v1/locales",
      "https://admin-api.test/kyc/i18n/v1/packs/en?ns=kyc",
    ]);
  });

  it("UX-4.51 renders a script-neutral globe icon in LanguageSwitch", () => {
    render(<LanguageSwitch testId="ui-lang" />);
    const button = screen.getByTestId("ui-lang");
    expect(button.querySelector('[data-testid="LanguageOutlinedIcon"]')).toBeInTheDocument();
    expect(button.querySelector('[data-testid="TranslateOutlinedIcon"]')).toBeNull();
  });
});
