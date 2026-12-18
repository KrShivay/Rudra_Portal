import type { PropsWithChildren, ReactNode } from "react";
import ClearOutlined from "@mui/icons-material/ClearOutlined";
import { Box, Button, Stack } from "@mui/material";
import { cssVar } from "@rd/tokens";

export type FilterBarProps = PropsWithChildren<{
  actions?: ReactNode;
  onClear?: () => void;
  clearLabel?: string;
  hasActiveFilters?: boolean;
  compact?: boolean;
  label?: string;
  testId?: string;
}>;

/** Consistent back-office filter toolbar with aligned 36px controls, wrapping, and right-aligned actions. */
export function FilterBar({
  children,
  actions,
  onClear,
  clearLabel = "Clear filters",
  hasActiveFilters = false,
  compact = false,
  label = "Filters",
  testId,
}: FilterBarProps) {
  const showClear = Boolean(onClear && hasActiveFilters);

  return (
    <Box
      role="search"
      data-testid={testId}
      aria-label={label}
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: compact ? 1 : { xs: 1, md: 1.5 },
        minWidth: 0,
        width: "100%",
        // Normalize outlined inputs, selects, and buttons onto a consistent 36px baseline.
        "& .MuiFormControl-root": {
          minWidth: 0,
        },
        "& .MuiInputBase-root": {
          minHeight: 36,
          fontSize: cssVar("fx-type-small"),
        },
        "& .MuiInputLabel-root": {
          fontSize: cssVar("fx-type-small"),
        },
        "& .MuiOutlinedInput-input": {
          py: "7.5px",
        },
        "& .MuiSelect-select": {
          py: "7.5px",
        },
        "& .MuiButton-root": {
          minHeight: 36,
          whiteSpace: "nowrap",
        },
      }}
    >
      <Stack
        direction="row"
        flexWrap="wrap"
        alignItems="center"
        gap={compact ? 1 : { xs: 1, md: 1.5 }}
        sx={{ minWidth: 0, flex: "1 1 auto" }}
      >
        {children}
      </Stack>

      {(showClear || actions) && (
        <Stack
          direction="row"
          flexWrap="wrap"
          alignItems="center"
          gap={1}
          sx={{ marginInlineStart: { sm: "auto" }, flexShrink: 0 }}
        >
          {showClear && (
            <Button
              type="button"
              size="small"
              variant="text"
              startIcon={<ClearOutlined fontSize="small" />}
              onClick={onClear}
            >
              {clearLabel}
            </Button>
          )}
          {actions}
        </Stack>
      )}
    </Box>
  );
}
