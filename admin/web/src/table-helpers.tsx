import { useMemo, useState } from "react";
import { PaginationBar } from "@rd/ui";
import { messages as m } from "./messages";

export const activeFilters = [
  { value: "active", label: m.active },
  { value: "inactive", label: m.inactive },
] as const;

/** Client-side search, status filter, and pagination state for DataTable. */
export function useLocalTable<T>({
  rows,
  getStatus,
  getSearchText,
  initialPageSize = 20,
  testId,
}: {
  rows?: readonly T[];
  getStatus: (row: T) => string;
  getSearchText?: (row: T) => string;
  initialPageSize?: number;
  testId?: string;
}) {
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const matches = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return (rows ?? []).filter(
      (row) =>
        (!status || status === getStatus(row)) &&
        (!needle || getSearchText?.(row).toLowerCase().includes(needle)),
    );
  }, [rows, term, status, getStatus, getSearchText]);

  const currentPage = Math.min(page, Math.max(0, Math.ceil(matches.length / pageSize) - 1));
  const pagedRows = useMemo(
    () => matches.slice(currentPage * pageSize, (currentPage + 1) * pageSize),
    [matches, currentPage, pageSize],
  );

  const hasActiveFilters = Boolean(term.trim() || status);

  function clearFilters() {
    setTerm("");
    setStatus("");
    setPage(0);
  }

  return {
    term,
    setTerm: (next: string) => {
      setTerm(next);
      setPage(0);
    },
    status,
    setStatus: (next: string) => {
      setStatus(next);
      setPage(0);
    },
    page: currentPage,
    setPage,
    pageSize,
    setPageSize: (size: number) => {
      setPageSize(size);
      setPage(0);
    },
    matches,
    pagedRows,
    hasActiveFilters,
    clearFilters,
    pagination:
      rows && rows.length > 0 ? (
        <PaginationBar
          testId={testId && `${testId}-pagination`}
          total={matches.length}
          page={currentPage}
          rowsPerPage={pageSize}
          rowsPerPageOptions={[10, 20, 50]}
          onPageChange={setPage}
          onRowsPerPageChange={(size) => {
            setPageSize(size);
            setPage(0);
          }}
        />
      ) : undefined,
  };
}
