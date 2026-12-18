import { Box } from "@mui/material";
import { PaginationBar } from "./PaginationBar";

export type CursorPaginationState = {
  number: number;
  previous: () => void;
  next: (cursor: string) => void;
};

type BasePagePaginationProps = {
  range?: string;
  rowsPerPage?: number;
  rowsPerPageOptions?: readonly number[];
  onRowsPerPageChange?: (size: number) => void;
  pageLabel?: string;
  label?: string;
  previousLabel?: string;
  nextLabel?: string;
  rowsLabel?: string;
  rowsPerPageLabel?: string;
  testId?: string;
};

export type PagePaginationProps = BasePagePaginationProps &
  (
    | {
        page: number;
        hasMore?: boolean;
        onPageChange: (next: number) => void;
        cursor?: never;
        nextCursor?: never;
      }
    | {
        cursor: CursorPaginationState;
        nextCursor?: string | null;
        page?: never;
        hasMore?: never;
        onPageChange?: never;
      }
  );

/** Compact table pagination bar supporting 1-based page numbers and cursor navigation. */
export function PagePagination({
  page,
  hasMore,
  onPageChange,
  cursor,
  nextCursor,
  range,
  rowsPerPage = 1,
  rowsPerPageOptions = [10, 20, 50],
  onRowsPerPageChange,
  pageLabel = "Page",
  label,
  previousLabel,
  nextLabel,
  rowsLabel,
  rowsPerPageLabel,
  testId,
}: PagePaginationProps) {
  const currentPage = cursor ? cursor.number : page;
  const hasNext = cursor ? Boolean(nextCursor) : Boolean(hasMore);

  if (currentPage <= 1 && !hasNext && !onRowsPerPageChange && range === undefined) {
    return null;
  }

  const handlePageChange = (nextZeroBased: number) => {
    if (cursor) {
      if (nextZeroBased < cursor.number - 1) cursor.previous();
      else if (nextCursor) cursor.next(nextCursor);
      return;
    }
    onPageChange?.(nextZeroBased + 1);
  };

  return (
    <Box data-testid={testId} sx={{ px: 1.5 }}>
      <PaginationBar
        page={currentPage - 1}
        rowsPerPage={rowsPerPage}
        rowsPerPageOptions={rowsPerPageOptions}
        // The endpoint exposes whether a next page exists, without a total count.
        total={currentPage * rowsPerPage + Number(hasNext)}
        hasPrevious={currentPage > 1}
        hasNext={hasNext}
        rangeLabel={range ?? `${pageLabel} ${currentPage}`}
        onPageChange={handlePageChange}
        onRowsPerPageChange={onRowsPerPageChange}
        label={label}
        previousLabel={previousLabel}
        nextLabel={nextLabel}
        rowsLabel={rowsLabel}
        rowsPerPageLabel={rowsPerPageLabel}
      />
    </Box>
  );
}
