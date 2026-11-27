import { CoreUnavailableError } from "../contract/client.js";

export function createBulkhead(limit: number) {
  const active = new Map<string, number>();
  return {
    acquire(key: string): () => void {
      const count = active.get(key) ?? 0;
      if (count >= limit) throw new CoreUnavailableError("bulkhead_full");
      active.set(key, count + 1);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const remaining = (active.get(key) ?? 1) - 1;
        if (remaining) active.set(key, remaining);
        else active.delete(key);
      };
    },
  };
}
