import { useState } from "react";
import { useListReportQuery, type ListReportApiArg } from "@rd/api-client";

export type UseReportArgs = Omit<ListReportApiArg, "cursor">;

export function useReport({
  service,
  from,
  to,
  kind,
  category,
  mode,
  transferDirection,
  cardType,
  cardNetwork,
  search,
  sort,
  direction,
  limit = 25,
}: UseReportArgs) {
  const key = JSON.stringify([
    service,
    from,
    to,
    kind,
    category,
    mode,
    transferDirection,
    cardType,
    cardNetwork,
    search,
    sort,
    direction,
    limit,
  ]);
  const [pagination, setPagination] = useState<{ key: string; cursors: string[] }>({
    key,
    cursors: [],
  });
  // Reset before querying so a changed filter never sends a cursor from the old query.
  const cursors = pagination.key === key ? pagination.cursors : [];
  if (pagination.key !== key) setPagination({ key, cursors });

  const query = useListReportQuery(
    {
      service,
      from,
      to,
      kind,
      category,
      mode,
      transferDirection,
      cardType,
      cardNetwork,
      search,
      sort,
      direction,
      limit,
      cursor: cursors.at(-1),
    },
    { refetchOnMountOrArgChange: true },
  );
  const next = query.currentData?.nextCursor;
  const loading = !query.currentData && (query.isFetching || query.isUninitialized);
  const failed = !query.currentData && query.isError && !loading;

  return {
    rows: query.currentData?.items ?? [],
    counts: query.currentData?.counts,
    filters: query.currentData?.filters,
    page: cursors.length + 1,
    hasNext: Boolean(next),
    loading,
    refreshing: Boolean(query.currentData && query.isFetching),
    failed,
    retry: () => void query.refetch(),
    onNext: () => {
      if (next) setPagination({ key, cursors: [...cursors, next] });
    },
    onPrevious: () => {
      if (cursors.length) setPagination({ key, cursors: cursors.slice(0, -1) });
    },
  };
}
