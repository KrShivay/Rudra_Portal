import { useEffect, useState } from "react";

export const MAX_SERVICE_FAVOURITES = 8;

const storageKey = (agentId: string) => `rd-service-favourites:${agentId}`;
const changeEvent = "rd-service-favourites";

function normaliseFavourites(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string" || !item || seen.has(item)) continue;
    seen.add(item);
    unique.push(item);
    if (unique.length >= MAX_SERVICE_FAVOURITES) break;
  }
  return unique;
}

export function readServiceFavourites(agentId?: string): readonly string[] {
  if (!agentId) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(agentId));
    if (!raw) return [];
    return normaliseFavourites(JSON.parse(raw));
  } catch {
    // Treat inaccessible or invalid storage as empty.
    return [];
  }
}

function writeServiceFavourites(agentId: string, codes: readonly string[]): readonly string[] {
  const next = normaliseFavourites(codes);
  try {
    window.localStorage.setItem(storageKey(agentId), JSON.stringify(next));
  } catch {
    // The preference still applies for this visit.
  }
  window.dispatchEvent(new CustomEvent(changeEvent, { detail: { agentId, codes: next } }));
  return next;
}

export function toggleServiceFavourite(agentId: string, code: string): readonly string[] {
  if (!agentId || !code) return [];
  const current = readServiceFavourites(agentId);
  if (current.includes(code)) {
    return writeServiceFavourites(
      agentId,
      current.filter((item) => item !== code),
    );
  }
  if (current.length >= MAX_SERVICE_FAVOURITES) return current;
  return writeServiceFavourites(agentId, [...current, code]);
}

export function subscribeServiceFavourites(
  agentId: string | undefined,
  onChange: (codes: readonly string[]) => void,
): () => void {
  if (!agentId) return () => {};
  const key = storageKey(agentId);
  function sync(event: StorageEvent) {
    if (event.key === key || event.key === null) onChange(readServiceFavourites(agentId));
  }
  function update(event: Event) {
    const { detail } = event as CustomEvent<{ agentId: string; codes: readonly string[] }>;
    if (detail.agentId === agentId) onChange(detail.codes);
  }
  window.addEventListener("storage", sync);
  window.addEventListener(changeEvent, update);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(changeEvent, update);
  };
}

export function useServiceFavourites(agentId?: string): readonly string[] {
  const [favourites, setFavourites] = useState(() => readServiceFavourites(agentId));
  useEffect(() => {
    setFavourites(readServiceFavourites(agentId));
    return subscribeServiceFavourites(agentId, setFavourites);
  }, [agentId]);
  return favourites;
}

export type ServiceUsage = { readonly service: string; readonly count: number };

type SummaryQueryState = {
  readonly data?: { readonly serviceMix?: readonly ServiceUsage[] };
  readonly currentData?: { readonly serviceMix?: readonly ServiceUsage[] };
  readonly isSuccess?: boolean;
  readonly isError?: boolean;
};

/**
 * Latch the first settled serviceMix for the current view key so loading keeps
 * favourites-only order and background refetches never reorder visible tiles.
 */
export function useSettledServiceMix(
  summary: SummaryQueryState,
  resetKey = "",
): readonly ServiceUsage[] | undefined {
  const [settled, setSettled] = useState<{
    key: string;
    serviceMix: readonly ServiceUsage[];
  }>();
  const current = settled?.key === resetKey ? settled : undefined;
  if (!current && (summary.isSuccess || summary.isError)) {
    const next = {
      key: resetKey,
      serviceMix: summary.isError ? [] : ((summary.data ?? summary.currentData)?.serviceMix ?? []),
    };
    setSettled(next);
    return next.serviceMix;
  }
  return current?.serviceMix;
}

export type OrderedServices<T> = {
  ordered: T[];
  favourites: T[];
  mostUsed: T[];
  other: T[];
};

/**
 * Order entitled services: pinned favourites first, then 7-day usage descending (> 0),
 * then remaining services in catalogue order.
 */
export function orderServices<T>(
  services: readonly T[],
  getCode: (service: T) => string,
  {
    favourites = [],
    serviceMix = [],
  }: {
    favourites?: readonly string[];
    serviceMix?: readonly ServiceUsage[];
  } = {},
): OrderedServices<T> {
  const byCode = new Map<string, T>();
  for (const item of services) {
    const code = getCode(item);
    if (!byCode.has(code)) byCode.set(code, item);
  }

  const placed = new Set<string>();
  const favouriteItems: T[] = [];
  for (const code of favourites) {
    if (placed.has(code)) continue;
    const item = byCode.get(code);
    if (!item) continue;
    placed.add(code);
    favouriteItems.push(item);
  }

  const usageByCode = new Map<string, number>();
  for (const { service, count } of serviceMix) {
    if (count > 0) usageByCode.set(service, (usageByCode.get(service) ?? 0) + count);
  }

  const mostUsedItems = services
    .filter((item) => {
      const code = getCode(item);
      return !placed.has(code) && (usageByCode.get(code) ?? 0) > 0;
    })
    .sort(
      (left, right) =>
        (usageByCode.get(getCode(right)) ?? 0) - (usageByCode.get(getCode(left)) ?? 0),
    );

  for (const item of mostUsedItems) placed.add(getCode(item));

  const otherItems = services.filter((item) => !placed.has(getCode(item)));
  return {
    ordered: [...favouriteItems, ...mostUsedItems, ...otherItems],
    favourites: favouriteItems,
    mostUsed: mostUsedItems,
    other: otherItems,
  };
}
