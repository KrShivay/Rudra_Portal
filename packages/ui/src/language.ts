import { useEffect, useSyncExternalStore } from "react";

export type Language = "en" | "hi";

const storageKey = "rd.language";
const changeEvent = "rd:language-change";
const defaultLanguage = (): Language => "en";

function readPreference(): Language {
  try {
    return window.localStorage.getItem(storageKey) === "hi" ? "hi" : "en";
  } catch {
    return "en";
  }
}

// The document holds the live value for every federated copy and the API client.
function currentLanguage(): Language {
  return typeof document !== "undefined" && document.documentElement.lang === "hi" ? "hi" : "en";
}

function applyLanguage(language: Language) {
  if (document.documentElement.lang === language) return;
  document.documentElement.lang = language;
  window.dispatchEvent(new Event(changeEvent));
}

if (typeof window !== "undefined" && !document.documentElement.hasAttribute("data-rd-language")) {
  document.documentElement.setAttribute("data-rd-language", "");
  applyLanguage(readPreference());
  window.addEventListener("storage", (event) => {
    if (
      event.storageArea === window.localStorage &&
      (event.key === storageKey || event.key === null)
    ) {
      applyLanguage(readPreference());
    }
  });
}

export function setLanguage(language: Language) {
  if (typeof window === "undefined" || (language !== "en" && language !== "hi")) return;
  try {
    window.localStorage.setItem(storageKey, language);
  } catch {
    // The current tab still works when browser storage is unavailable.
  }
  applyLanguage(language);
}

export function subscribeLanguage(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  return () => window.removeEventListener(changeEvent, listener);
}

export function useLanguage() {
  return { language: useSyncExternalStore(subscribeLanguage, currentLanguage, defaultLanguage) };
}

/**
 * English messages ship with the package; the Hindi pack is a lazy chunk so it
 * costs nothing until the language is Hindi. Until it arrives, English shows.
 */
export function lazyMessages<T>(english: T, loadHindi: () => Promise<T>) {
  let hindi: T | undefined;
  let loading: Promise<void> | undefined;
  const listeners = new Set<() => void>();

  const load = () =>
    (loading ??= loadHindi()
      .then((pack) => {
        hindi = pack;
        listeners.forEach((listener) => listener());
      })
      .catch((error: unknown) => {
        loading = undefined;
        throw error;
      }));
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const getHindi = () => hindi ?? english;
  const getEnglish = () => english;

  return {
    /** Resolved messages for non-hook callers; `load()` first to get Hindi. */
    get: (language: Language): T => (language === "hi" ? getHindi() : english),
    load,
    use(language: Language): T {
      useEffect(() => {
        if (language === "hi") void load().catch(() => {});
      }, [language]);
      return useSyncExternalStore(subscribe, language === "hi" ? getHindi : getEnglish, getEnglish);
    },
  };
}
