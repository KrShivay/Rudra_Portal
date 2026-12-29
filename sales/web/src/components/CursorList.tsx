import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@rd/ui";
import type { SalesError } from "../api";
import type { Messages } from "../messages";
import { EmptyState, ErrorState, LoadingState } from "./States";

type Page<T> = { items: T[]; nextCursor: string | null };

export function CursorList<T>({
  load,
  rowId,
  children,
  prefix,
  empty,
  m,
}: {
  load: (cursor?: string) => Promise<Page<T>>;
  rowId: (row: T) => string;
  children: (items: T[]) => ReactNode;
  prefix: string;
  empty: string;
  m: Messages;
}) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<SalesError>();
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(undefined);
    void load(cursor).then(
      (page) => {
        if (!active) return;
        setItems((previous) => {
          const rows = new Map<string, T>();
          if (cursor) for (const item of previous) rows.set(rowId(item), item);
          for (const item of page.items) rows.set(rowId(item), item);
          return Array.from(rows.values());
        });
        setNext(page.nextCursor);
        setLoading(false);
      },
      (err: SalesError) => {
        if (active) {
          setError(err);
          setLoading(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [load, rowId, cursor, retry]);

  return (
    <>
      {items.length > 0 && children(items)}
      {loading ? (
        <LoadingState testId={`${prefix}-loading`} m={m} />
      ) : error ? (
        <ErrorState
          testId={`${prefix}-error`}
          retryTestId={`${prefix}-retry`}
          m={m}
          error={error}
          onRetry={() => setRetry((n) => n + 1)}
        />
      ) : next ? (
        <Button
          testId={`${prefix}-load-more`}
          sx={{ minHeight: 44 }}
          onClick={() => setCursor(next)}
        >
          {m.member.loadMore}
        </Button>
      ) : (
        !items.length && <EmptyState testId={`${prefix}-empty`} text={empty} />
      )}
    </>
  );
}
