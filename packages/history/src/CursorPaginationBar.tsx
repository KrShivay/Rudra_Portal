import { PaginationBar } from "@rd/ui";

export function CursorPaginationBar({
  page,
  limit,
  rows,
  total,
  filteredPageSize,
  hasNext,
  onNext,
  onPrevious,
  onLimitChange,
  label = "Report pagination",
}: {
  page: number;
  limit: number;
  rows: number;
  total?: number;
  filteredPageSize?: number;
  hasNext: boolean;
  onNext: () => void;
  onPrevious: () => void;
  onLimitChange?: (limit: number) => void;
  label?: string;
}) {
  const offset = (page - 1) * limit;
  const range = rows === 0 ? "0" : `${offset + 1}–${offset + rows}`;
  const summary =
    filteredPageSize !== undefined
      ? `${rows} of ${filteredPageSize} on this page`
      : total !== undefined
        ? `${range} of ${total}`
        : range;

  return (
    <PaginationBar
      label={label}
      page={page - 1}
      rowsPerPage={limit}
      rangeLabel={`Page ${page} · ${summary}`}
      hasNext={hasNext}
      onPageChange={(nextPage) => (nextPage < page - 1 ? onPrevious() : onNext())}
      onRowsPerPageChange={onLimitChange}
    />
  );
}
