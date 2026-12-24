import { IconButton, MenuItem, Select, Stack, Typography } from "@mui/material";
import type { HTMLAttributes } from "react";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import { tabularNumerals } from "./theme";

export type PaginationBarProps = {
  testId?: string;
  page: number;
  rowsPerPage: number;
  total?: number;
  rangeLabel?: string;
  hasPrevious?: boolean;
  hasNext?: boolean;
  rowsPerPageOptions?: readonly number[];
  onPageChange: (nextPage: number) => void;
  onRowsPerPageChange?: (nextRowsPerPage: number) => void;
  label?: string;
  previousLabel?: string;
  nextLabel?: string;
  rowsLabel?: string;
  rowsPerPageLabel?: string;
};

/** Shared pagination bar with rows-per-page selector, range summary, and Previous/Next controls. */
export function PaginationBar({
  testId,
  page,
  rowsPerPage,
  total = 0,
  rangeLabel,
  hasPrevious,
  hasNext,
  rowsPerPageOptions = [10, 25, 50],
  onPageChange,
  onRowsPerPageChange,
  label = "Pagination",
  previousLabel = "Previous page",
  nextLabel = "Next page",
  rowsLabel = "Rows",
  rowsPerPageLabel = "Rows per page",
}: PaginationBarProps) {
  const safeRowsPerPage = Math.max(1, rowsPerPage);
  const start = total === 0 ? 0 : page * safeRowsPerPage + 1;
  const end = Math.min(total, (page + 1) * safeRowsPerPage);
  const rangeText = total === 0 ? "0 of 0" : `${start}–${end} of ${total}`;

  return (
    <Stack
      component="nav"
      data-testid={testId}
      aria-label={label}
      direction="row"
      alignItems="center"
      justifyContent="space-between"
      flexWrap="wrap"
      gap={1}
      sx={{ py: 1 }}
    >
      {onRowsPerPageChange ? (
        <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1} sx={{ minWidth: 0 }}>
          <Typography variant="body2" color="text.secondary">
            {rowsLabel}
          </Typography>
          <Select
            SelectDisplayProps={
              { "data-testid": testId && `${testId}-size` } as HTMLAttributes<HTMLDivElement>
            }
            size="small"
            value={safeRowsPerPage}
            onChange={(event) => onRowsPerPageChange(Number(event.target.value))}
            inputProps={{ "aria-label": `${rowsPerPageLabel} ${safeRowsPerPage}` }}
            sx={{ minWidth: 68 }}
          >
            {rowsPerPageOptions.map((option) => (
              <MenuItem
                key={option}
                value={option}
                data-testid={testId && `${testId}-size-${option}`}
              >
                {option}
              </MenuItem>
            ))}
          </Select>
        </Stack>
      ) : (
        <span />
      )}
      <Stack
        direction="row"
        flexWrap="wrap"
        alignItems="center"
        gap={0.5}
        sx={{ minWidth: 0, maxWidth: "100%", ml: "auto" }}
      >
        <Typography
          variant="body2"
          color="text.secondary"
          aria-live={rangeLabel === undefined ? undefined : "polite"}
          sx={{ ...tabularNumerals, mr: 0.5 }}
        >
          {rangeLabel ?? rangeText}
        </Typography>
        <Stack direction="row" alignItems="center" gap={0.5} sx={{ flexShrink: 0 }}>
          <IconButton
            data-testid={testId && `${testId}-previous`}
            size="small"
            aria-label={previousLabel}
            disabled={!(hasPrevious ?? page > 0)}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft fontSize="small" />
          </IconButton>
          <IconButton
            data-testid={testId && `${testId}-next`}
            size="small"
            aria-label={nextLabel}
            disabled={!(hasNext ?? (page + 1) * safeRowsPerPage < total)}
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRight fontSize="small" />
          </IconButton>
        </Stack>
      </Stack>
    </Stack>
  );
}
