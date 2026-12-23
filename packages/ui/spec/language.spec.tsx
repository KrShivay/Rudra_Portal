import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

async function loadStore(saved?: string) {
  vi.resetModules();
  document.documentElement.removeAttribute("data-rd-language");
  if (saved === undefined) localStorage.removeItem("rd.language");
  else localStorage.setItem("rd.language", saved);
  return import("../src/language");
}

afterEach(() => {
  localStorage.removeItem("rd.language");
  document.documentElement.lang = "en";
});

it.each([undefined, "fr"])("defaults to English with stored preference %s", async (saved) => {
  const { useLanguage } = await loadStore(saved);
  expect(renderHook(useLanguage).result.current.language).toBe("en");
  expect(document.documentElement.lang).toBe("en");
});

it("persists Hindi, updates the document, and notifies subscribers", async () => {
  const { setLanguage, subscribeLanguage, useLanguage } = await loadStore();
  const listener = vi.fn();
  const unsubscribe = subscribeLanguage(listener);
  const { result, unmount } = renderHook(useLanguage);
  act(() => setLanguage("hi"));
  expect(result.current.language).toBe("hi");
  expect(document.documentElement.lang).toBe("hi");
  expect(localStorage.getItem("rd.language")).toBe("hi");
  expect(listener).toHaveBeenCalledOnce();
  act(() => setLanguage("hi"));
  expect(listener).toHaveBeenCalledOnce();
  unsubscribe();
  unmount();

  const reloaded = await loadStore(localStorage.getItem("rd.language")!);
  expect(renderHook(reloaded.useLanguage).result.current.language).toBe("hi");
});

it("receives changes and preference removal from another tab", async () => {
  const { useLanguage } = await loadStore();
  const { result } = renderHook(useLanguage);
  act(() => {
    localStorage.setItem("rd.language", "hi");
    window.dispatchEvent(
      new StorageEvent("storage", { key: "rd.language", storageArea: localStorage }),
    );
  });
  expect(result.current.language).toBe("hi");
  act(() => {
    localStorage.removeItem("rd.language");
    window.dispatchEvent(
      new StorageEvent("storage", { key: "rd.language", storageArea: localStorage }),
    );
  });
  expect(result.current.language).toBe("en");
});

it("shares the live language with a second federated copy in the same document", async () => {
  const shell = await loadStore();
  const host = renderHook(shell.useLanguage);
  vi.resetModules();
  const remote = await import("../src/language");
  const consumer = renderHook(remote.useLanguage);

  act(() => shell.setLanguage("hi"));
  expect(host.result.current.language).toBe("hi");
  expect(consumer.result.current.language).toBe("hi");
  act(() => remote.setLanguage("en"));
  expect(host.result.current.language).toBe("en");
});

function resetShared() {
  const host = globalThis as unknown as Record<string, unknown>;
  delete host.__rdLocaleRegistry;
  delete host.__rdMessagePacks;
}

const marathi = {
  tag: "mr",
  nativeName: "मराठी",
  direction: "ltr",
  fallbackChain: ["hi", "en"],
} as const;
const urdu = { tag: "ur", nativeName: "اردو", direction: "rtl", fallbackChain: ["en"] } as const;

it("accepts a server locale with no rebuild, sets lang/dir and keeps the bundled base", async () => {
  resetShared();
  const { registerLocales, setLanguage, useLanguage } = await loadStore();
  const { result } = renderHook(useLanguage);
  act(() => setLanguage("mr"));
  expect(result.current.locale).toBe("en"); // unknown until the server list arrives
  act(() => registerLocales([marathi, urdu]));
  act(() => setLanguage("mr"));
  expect(result.current).toEqual({ language: "hi", locale: "mr" });
  expect(document.documentElement.lang).toBe("mr");
  act(() => setLanguage("ur"));
  expect(document.documentElement.dir).toBe("rtl");
  expect(result.current).toEqual({ language: "en", locale: "ur" });
  act(() => setLanguage("en"));
  expect(document.documentElement.dir).toBe("ltr");
  resetShared();
});

it("applies a saved server locale once the list arrives", async () => {
  resetShared();
  const { registerLocales, useLanguage } = await loadStore("mr");
  const { result } = renderHook(useLanguage);
  expect(result.current.locale).toBe("en");
  act(() => registerLocales([marathi]));
  expect(result.current.locale).toBe("mr");
  resetShared();
});

it("overlays pack strings on a catalogue, falling back along the chain to bundled text", async () => {
  resetShared();
  const { lazyMessages, registerLocales, setLanguage, setMessagePack, translate } =
    await loadStore();
  const catalogue = lazyMessages(
    { greet: "Hello", bye: "Bye", count: (n: number) => `${n}` },
    async () => ({ greet: "नमस्ते", bye: "अलविदा", count: (n: number) => `${n}` }),
    "demo",
  );
  await catalogue.load();
  registerLocales([marathi]);
  setLanguage("mr");
  const { result } = renderHook(() => catalogue.use("hi"));
  expect(result.current.greet).toBe("नमस्ते");
  act(() => setMessagePack("mr", { "demo.greet": "नमस्कार", "demo.count": "ignored" }));
  expect(result.current.greet).toBe("नमस्कार");
  expect(result.current.bye).toBe("अलविदा");
  expect(result.current.count(2)).toBe("2");
  expect(translate("mr", "x.y", "dflt")).toBe("dflt");
  act(() => setMessagePack("hi", { "x.y": "हिंदी" }));
  expect(translate("mr", "x.y", "dflt")).toBe("हिंदी");
  resetShared();
});
