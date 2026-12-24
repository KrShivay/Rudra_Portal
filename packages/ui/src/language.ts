import { useEffect, useMemo, useSyncExternalStore } from "react";

export type Language = "en" | "hi";
/** A BCP 47 tag. `en` and `hi` are bundled; any other tag arrives from a language pack. */
export type Locale = string;
export type LocaleDescriptor = {
  tag: string;
  nativeName: string;
  direction: "ltr" | "rtl";
  fallbackChain: readonly string[];
};

const storageKey = "rd.language";
const changeEvent = "rd:language-change";
const baseAttribute = "data-rd-base-language";
const defaultLanguage = (): Language => "en";
const tagPattern = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;

// Known locales are shared by every federated copy through one global registry.
const registryKey = "__rdLocaleRegistry";
function registry(): Map<string, LocaleDescriptor> {
  const host = globalThis as unknown as Record<string, Map<string, LocaleDescriptor> | undefined>;
  return (host[registryKey] ??= new Map());
}

function readPreference(): string | null {
  try {
    const stored = window.localStorage.getItem(storageKey);
    return stored && tagPattern.test(stored) ? stored : null;
  } catch {
    return null;
  }
}

function isKnown(tag: string) {
  return tag === "en" || tag === "hi" || registry().has(tag);
}

/** First bundled catalogue (`hi` or `en`) along the locale's fallback chain. */
function baseLanguageOf(tag: string): Language {
  if (tag === "hi") return "hi";
  for (const next of registry().get(tag)?.fallbackChain ?? []) {
    if (next === "hi" || next === "en") return next;
  }
  return "en";
}

function directionOf(tag: string): "ltr" | "rtl" {
  return registry().get(tag)?.direction ?? "ltr";
}

// The document holds the live value for every federated copy and the API client.
function currentLanguage(): Language {
  return typeof document !== "undefined" &&
    document.documentElement.getAttribute(baseAttribute) === "hi"
    ? "hi"
    : "en";
}

function currentLocale(): Locale {
  return (typeof document !== "undefined" && document.documentElement.lang) || "en";
}

function applyLocale(requested: string | null) {
  const tag = requested && isKnown(requested) ? requested : "en";
  const root = document.documentElement;
  const base = baseLanguageOf(tag);
  const dir = directionOf(tag);
  if (root.lang === tag && root.dir === dir && root.getAttribute(baseAttribute) === base) {
    return;
  }
  root.lang = tag;
  root.dir = dir;
  root.setAttribute(baseAttribute, base);
  window.dispatchEvent(new Event(changeEvent));
}

if (typeof window !== "undefined" && !document.documentElement.hasAttribute("data-rd-language")) {
  document.documentElement.setAttribute("data-rd-language", "");
  applyLocale(readPreference());
  window.addEventListener("storage", (event) => {
    if (
      event.storageArea === window.localStorage &&
      (event.key === storageKey || event.key === null)
    ) {
      applyLocale(readPreference());
    }
  });
}

/** Adds server locales so their tags can be chosen; re-applies a saved choice that was waiting. */
export function registerLocales(locales: readonly LocaleDescriptor[]) {
  if (typeof window === "undefined") return;
  const known = registry();
  for (const locale of locales) known.set(locale.tag, locale);
  applyLocale(readPreference());
}

export function setLanguage(language: Locale) {
  if (typeof window === "undefined" || !tagPattern.test(language) || !isKnown(language)) return;
  try {
    window.localStorage.setItem(storageKey, language);
  } catch {
    // The current tab still works when browser storage is unavailable.
  }
  applyLocale(language);
}

export function subscribeLanguage(listener: () => void) {
  window.addEventListener(changeEvent, listener);
  return () => window.removeEventListener(changeEvent, listener);
}

/** `language` is the bundled catalogue to render (`en`/`hi`); `locale` is the chosen tag. */
export function useLanguage() {
  const language = useSyncExternalStore(subscribeLanguage, currentLanguage, defaultLanguage);
  const locale = useSyncExternalStore(subscribeLanguage, currentLocale, defaultLanguage);
  return { language, locale };
}

// Downloaded message packs, shared by every federated copy like the locale registry.
type PackStore = {
  packs: Map<string, Readonly<Record<string, string>>>;
  listeners: Set<() => void>;
  version: number;
};
function packStore(): PackStore {
  const host = globalThis as unknown as Record<string, PackStore | undefined>;
  return (host.__rdMessagePacks ??= { packs: new Map(), listeners: new Set(), version: 0 });
}

export function setMessagePack(locale: Locale, messages: Readonly<Record<string, string>>) {
  const store = packStore();
  store.packs.set(locale, messages);
  store.version += 1;
  store.listeners.forEach((listener) => listener());
}

function subscribePacks(listener: () => void) {
  const { listeners } = packStore();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Locale first, then its fallback chain; the caller's English default comes last. */
function packChain(locale: Locale): string[] {
  return [locale, ...(registry().get(locale)?.fallbackChain ?? [])];
}

export function translate(locale: Locale, key: string, fallback: string): string {
  const { packs } = packStore();
  for (const tag of packChain(locale)) {
    const value = packs.get(tag)?.[key];
    if (value !== undefined) return value;
  }
  return fallback;
}

/** `t(key, englishDefault)` for the active locale; re-renders when a pack arrives. */
export function useTranslate() {
  const { locale } = useLanguage();
  const version = useSyncExternalStore(subscribePacks, () => packStore().version);
  return useMemo(
    () => (key: string, fallback: string) => translate(locale, key, fallback),
    [locale, version],
  );
}

function overlayPackNode<T>(
  node: T,
  prefix: string,
  t: (key: string, fallback: string) => string,
): T {
  if (!node || typeof node !== "object" || Array.isArray(node)) return node;
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    const nextKey = `${prefix}.${key}`;
    if (typeof value === "string") {
      const next = t(nextKey, value);
      if (next !== value) changed = true;
      out[key] = next;
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      const next = overlayPackNode(value, nextKey, t);
      if (next !== value) changed = true;
      out[key] = next;
    } else {
      out[key] = value;
    }
  }
  return changed ? (out as T) : node;
}

/** Overlays string leaves of a catalogue object with `<prefix>.<path>` from the active pack. */
export function usePackMessages<T>(prefix: string, base: T): T {
  const t = useTranslate();
  return useMemo(() => overlayPackNode(base, prefix, t), [base, prefix, t]);
}

/**
 * English messages ship with the package; the Hindi pack is a lazy chunk so it
 * costs nothing until the language is Hindi. Until it arrives, English shows.
 * With an `id`, string entries are replaced by published pack keys `<id>.<name>`.
 */
export function lazyMessages<T>(english: T, loadHindi: () => Promise<T>, id?: string) {
  let hindi: T | undefined;
  let loading: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  const overlayed = new Map<Language, { base: T; locale: string; version: number; value: T }>();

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
    const stop = id ? subscribePacks(listener) : undefined;
    return () => {
      listeners.delete(listener);
      stop?.();
    };
  };
  const withPack = (base: T, slot: Language): T => {
    if (!id || typeof document === "undefined") return base;
    const locale = currentLocale();
    const { version } = packStore();
    const hit = overlayed.get(slot);
    if (hit && hit.base === base && hit.locale === locale && hit.version === version) {
      return hit.value;
    }
    const patch: Record<string, string> = {};
    for (const key of Object.keys(base as object)) {
      if (typeof (base as Record<string, unknown>)[key] !== "string") continue;
      const value = translate(locale, `${id}.${key}`, "\u0000");
      if (value !== "\u0000") patch[key] = value;
    }
    const value = Object.keys(patch).length ? ({ ...base, ...patch } as T) : base;
    overlayed.set(slot, { base, locale, version, value });
    return value;
  };
  const getHindi = () => withPack(hindi ?? english, "hi");
  const getEnglish = () => withPack(english, "en");

  return {
    /** Resolved messages for non-hook callers; `load()` first to get Hindi. */
    get: (language: Language): T => (language === "hi" ? getHindi() : getEnglish()),
    load,
    use(language: Language): T {
      useEffect(() => {
        if (language === "hi") void load().catch(() => {});
      }, [language]);
      return useSyncExternalStore(subscribe, language === "hi" ? getHindi : getEnglish, getEnglish);
    },
  };
}
