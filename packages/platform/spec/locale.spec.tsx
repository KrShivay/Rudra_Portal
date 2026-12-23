import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { platformHindi } from "../src/messages.hi";
import * as english from "../src/messages";
import { useLanguage, usePlatformMessages } from "../src/i18n";
import { LocaleProvider, createPackFetcher, useLocale, type PackFetcher } from "../src/locale";

const marathi = {
  tag: "mr",
  nativeName: "मराठी",
  direction: "ltr",
  fallbackChain: ["hi", "en"],
} as const;
const urdu = { tag: "ur", nativeName: "اردو", direction: "rtl", fallbackChain: ["en"] } as const;

afterEach(() => {
  localStorage.removeItem("rd.language");
  const host = globalThis as unknown as Record<string, unknown>;
  delete host.__rdLocaleRegistry;
  delete host.__rdMessagePacks;
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
  document.documentElement.setAttribute("data-rd-base-language", "en");
});

function fake(packs: Record<string, Record<string, string>>, list = [marathi, urdu]): PackFetcher {
  return {
    locales: vi.fn(async () => list),
    pack: vi.fn(async (tag: string) => packs[tag] ?? {}),
  };
}

const wrap =
  (fetcher: PackFetcher) =>
  ({ children }: { children: React.ReactNode }) => (
    <LocaleProvider fetcher={fetcher}>{children}</LocaleProvider>
  );

it("offers EN/HI before and without the server, then adds a published locale with no rebuild", async () => {
  const failing: PackFetcher = {
    locales: async () => Promise.reject(new Error("offline")),
    pack: async () => Promise.reject(new Error("offline")),
  };
  const offline = renderHook(useLocale, { wrapper: wrap(failing) });
  await act(async () => {});
  expect(offline.result.current.locales.map((l) => l.tag)).toEqual(["en", "hi"]);
  offline.unmount();

  const fetcher = fake({ mr: { "platform.stay": "थांबा", "shell.chrome.Home": "मुख्यपृष्ठ" } });
  const { result } = renderHook(() => ({ locale: useLocale(), messages: usePlatformMessages() }), {
    wrapper: wrap(fetcher),
  });
  await waitFor(() => expect(result.current.locale.locales.map((l) => l.tag)).toContain("mr"));
  expect(result.current.messages.stay).toBe(english.stay);
  act(() => result.current.locale.setLocale("mr"));
  await waitFor(() => expect(result.current.messages.stay).toBe("थांबा"));
  expect(result.current.locale.t("shell.chrome.Home", "Home")).toBe("मुख्यपृष्ठ");
  // Keys missing from the mr pack fall back through hi to the bundled text.
  expect(result.current.messages.leave).toBe(platformHindi.leave);
  expect(localStorage.getItem("rd.language")).toBe("mr");
  expect(document.documentElement.lang).toBe("mr");
});

it("sets dir for an RTL locale", async () => {
  const { result } = renderHook(useLocale, { wrapper: wrap(fake({})) });
  await waitFor(() => expect(result.current.locales.some((l) => l.tag === "ur")).toBe(true));
  act(() => result.current.setLocale("ur"));
  expect(result.current.dir).toBe("rtl");
  expect(document.documentElement.dir).toBe("rtl");
});

it("renders EN and HI exactly as the bundled catalogues when packs mirror them", async () => {
  const mirror = (source: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(source)
        .filter(([, value]) => typeof value === "string")
        .map(([key, value]) => [`platform.${key}`, value as string]),
    );
  const fetcher = fake({ en: mirror(english), hi: mirror(platformHindi) }, []);
  const { result } = renderHook(
    () => ({ ...useLanguage(), messages: usePlatformMessages(), l: useLocale() }),
    {
      wrapper: wrap(fetcher),
    },
  );
  await act(async () => {});
  for (const key of Object.keys(english) as (keyof typeof english)[]) {
    if (typeof english[key] === "string") expect(result.current.messages[key]).toBe(english[key]);
  }
  act(() => result.current.l.setLocale("hi"));
  await waitFor(() => expect(result.current.messages.stay).toBe(platformHindi.stay));
  for (const key of Object.keys(platformHindi) as (keyof typeof platformHindi)[]) {
    if (typeof platformHindi[key] === "string") {
      expect(result.current.messages[key]).toBe(platformHindi[key]);
    }
  }
});

it("reads the portal i18n routes", async () => {
  const calls: string[] = [];
  const http = vi.fn(async (url: RequestInfo | URL) => {
    calls.push(String(url));
    return new Response(
      JSON.stringify(
        String(url).endsWith("/locales")
          ? [{ ...marathi, status: "enabled" }]
          : { messages: { a: "b" } },
      ),
    );
  }) as unknown as typeof fetch;
  const fetcher = createPackFetcher("https://api.test/", http);
  expect((await fetcher.locales())[0]).toMatchObject({ tag: "mr", direction: "ltr" });
  expect(await fetcher.pack("mr")).toEqual({ a: "b" });
  expect(calls).toEqual([
    "https://api.test/portal/i18n/v1/locales",
    "https://api.test/portal/i18n/v1/packs/mr?ns=portal",
  ]);
});
