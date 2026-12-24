import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import {
  registerLocales,
  setLanguage,
  setMessagePack,
  useLanguage,
  useTranslate,
  type LocaleDescriptor,
} from "./language";

/** Where a surface reads published language packs. Any object with these two calls works. */
export type PackFetcher = {
  locales(): Promise<readonly LocaleDescriptor[]>;
  pack(tag: string): Promise<Readonly<Record<string, string>>>;
};

export const bundledLocales: readonly LocaleDescriptor[] = [
  { tag: "en", nativeName: "English", direction: "ltr", fallbackChain: [] },
  { tag: "hi", nativeName: "हिंदी", direction: "ltr", fallbackChain: ["en"] },
];

type LocaleWire = Partial<LocaleDescriptor> & { tag?: unknown };

/** Creates a pack fetcher for a surface endpoint base (e.g. `${adminApiUrl}/kyc/i18n/v1`) and namespace. */
export function createPackFetcher(
  baseUrl: string,
  namespace: string,
  fetcher: typeof fetch = fetch,
): PackFetcher {
  const base = baseUrl.replace(/\/+$/, "");
  const nsQuery = encodeURIComponent(namespace);
  const read = async (path: string) => {
    const response = await fetcher(`${base}${path}`, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Language pack request failed (${response.status})`);
    return (await response.json()) as unknown;
  };
  return {
    async locales() {
      const rows = (await read("/locales")) as LocaleWire[];
      return rows
        .filter((row) => typeof row.tag === "string")
        .map((row) => ({
          tag: row.tag as string,
          nativeName: row.nativeName || (row.tag as string),
          direction: row.direction === "rtl" ? ("rtl" as const) : ("ltr" as const),
          fallbackChain: row.fallbackChain ?? [],
        }));
    },
    async pack(tag) {
      const body = (await read(`/packs/${encodeURIComponent(tag)}?ns=${nsQuery}`)) as {
        messages?: Record<string, string>;
      };
      return body.messages ?? {};
    },
  };
}

type LocaleValue = {
  locale: string;
  dir: "ltr" | "rtl";
  locales: readonly LocaleDescriptor[];
  setLocale: (tag: string) => void;
  t: (key: string, fallback: string) => string;
};

const LocaleContext = createContext<readonly LocaleDescriptor[]>(bundledLocales);

/** Loads the server locale list and the active locale's packs. EN/HI keep working if it fails. */
export function LocaleProvider({ fetcher, children }: PropsWithChildren<{ fetcher: PackFetcher }>) {
  const [locales, setLocales] = useState<readonly LocaleDescriptor[]>(bundledLocales);
  const { locale } = useLanguage();
  const loaded = useRef(new Set<string>());

  useEffect(() => {
    let live = true;
    fetcher
      .locales()
      .then((list) => {
        if (!live || list.length === 0) return;
        registerLocales(list);
        const tags = new Set(list.map((item) => item.tag));
        setLocales([...bundledLocales.filter((item) => !tags.has(item.tag)), ...list]);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [fetcher]);

  useEffect(() => {
    const chain = locales.find((item) => item.tag === locale)?.fallbackChain ?? [];
    for (const tag of [locale, ...chain]) {
      if (loaded.current.has(tag)) continue;
      loaded.current.add(tag);
      fetcher
        .pack(tag)
        .then((messages) => setMessagePack(tag, messages))
        .catch(() => loaded.current.delete(tag));
    }
  }, [fetcher, locale, locales]);

  return <LocaleContext.Provider value={locales}>{children}</LocaleContext.Provider>;
}

/** Active locale, the choices, a persisted `setLocale`, and `t(key, englishDefault)`. */
export function useLocale(): LocaleValue {
  const locales = useContext(LocaleContext);
  const { locale } = useLanguage();
  const t = useTranslate();
  const dir = locales.find((item) => item.tag === locale)?.direction ?? "ltr";
  return useMemo(
    () => ({ locale, dir, locales, setLocale: setLanguage, t }),
    [locale, dir, locales, t],
  );
}
