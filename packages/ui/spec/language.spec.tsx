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
