import { useEffect, useState } from "react";

const storageKey = (agentId: string) => `rd-shell-notifications-read:${agentId}`;
const changeEvent = "rd-notifications-read";

function readNoticeIds(agentId?: string): ReadonlySet<string> {
  if (agentId) {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(storageKey(agentId)) ?? "[]");
      if (Array.isArray(saved)) return new Set(saved.filter((id) => typeof id === "string"));
    } catch {
      // Treat inaccessible or invalid storage as empty.
    }
  }
  return new Set();
}

export function useReadNoticeIds(agentId?: string) {
  const [read, setRead] = useState(() => readNoticeIds(agentId));
  useEffect(() => {
    setRead(readNoticeIds(agentId));
    if (!agentId) return;
    const key = storageKey(agentId);
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) setRead(readNoticeIds(agentId));
    }
    function update(event: Event) {
      const { detail } = event as CustomEvent<{ agentId: string; ids: ReadonlySet<string> }>;
      if (detail.agentId === agentId) setRead(detail.ids);
    }
    window.addEventListener("storage", sync);
    window.addEventListener(changeEvent, update);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(changeEvent, update);
    };
  }, [agentId]);
  return read;
}

export function writeReadNoticeIds(agentId: string, ids: ReadonlySet<string>) {
  try {
    window.localStorage.setItem(storageKey(agentId), JSON.stringify([...ids]));
  } catch {
    // The preference still applies for this visit.
  }
  window.dispatchEvent(new CustomEvent(changeEvent, { detail: { agentId, ids } }));
}
