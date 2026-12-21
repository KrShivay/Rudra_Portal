import { useHistoryMessages } from "./i18n";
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
  label,
  testId,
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
  testId?: string;
}) {
  const msg = useHistoryMessages();
  const offset = (page - 1) * limit;
  const range = rows === 0 ? "0" : `${offset + 1}–${offset + rows}`;
  const summary =
    filteredPageSize !== undefined
      ? msg.rowsOnPage(rows, filteredPageSize)
      : total !== undefined
        ? msg.rangeOfTotal(range, total)
        : range;

  return (
    <PaginationBar
      testId={testId}
      label={label ?? msg.reportPagination}
      page={page - 1}
      rowsPerPage={limit}
      rangeLabel={msg.pageRange(page, summary)}
      hasNext={hasNext}
      onPageChange={(nextPage) => (nextPage < page - 1 ? onPrevious() : onNext())}
      onRowsPerPageChange={onLimitChange}
    />
  );
}
