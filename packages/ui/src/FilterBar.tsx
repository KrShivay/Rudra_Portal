import type { FormEventHandler, PropsWithChildren, ReactNode, Ref } from "react";
import { Box, Button, Stack } from "@mui/material";
import { cssVar } from "@rd/tokens";

export type FilterBarProps = PropsWithChildren<{
  actions?: ReactNode;
  form?: {
    onSubmit: FormEventHandler<HTMLFormElement>;
    label: string;
    disabled?: boolean;
    noValidate?: boolean;
    ref?: Ref<HTMLFormElement>;
    key?: string | number;
  };
  onClear?: () => void;
  clearLabel?: string;
  hasActiveFilters?: boolean;
  fieldHeight?: 36 | 44;
  label?: string;
  testId?: string;
}>;

/** Filters wrap on the left while the secondary actions move together to the next line. */
export function FilterBar({
  children,
  actions,
  form,
  onClear,
  clearLabel = "Clear filters",
  hasActiveFilters = false,
  fieldHeight = 36,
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
        gap: 1,
        minWidth: 0,
        "& .MuiFormControl-root": {
          maxWidth: "100%",
        },
        "& .MuiInputBase-root": {
          minHeight: fieldHeight,
        },
        "& .MuiInputBase-root, & .MuiInputLabel-root": {
          fontSize: cssVar("fx-type-small"),
        },
        "& .MuiOutlinedInput-input": {
          py: "7.5px",
        },
      }}
    >
      <Stack<"form" | "div">
        key={form?.key}
        component={form ? "form" : "div"}
        autoComplete={form && "off"}
        onSubmit={form?.onSubmit}
        noValidate={form?.noValidate}
        ref={form?.ref}
        direction="row"
        flexWrap="wrap"
        alignItems="center"
        gap={1}
        sx={{ minWidth: 0, flex: "1 1 auto" }}
      >
        {children}
        {form && (
          <Button
            type="submit"
            size="small"
            variant="contained"
            disabled={form.disabled}
            data-testid={testId && `${testId}-submit`}
          >
            {form.label}
          </Button>
        )}
        {showClear && (
          <Button
            size="small"
            variant="text"
            onClick={onClear}
            data-testid={testId && `${testId}-clear`}
            sx={{ whiteSpace: "nowrap" }}
          >
            {clearLabel}
          </Button>
        )}
      </Stack>

      {actions && (
        <Stack
          direction="row"
          flexWrap="wrap"
          alignItems="center"
          gap={1}
          sx={{ marginInlineStart: "auto", minWidth: 0, maxWidth: "100%" }}
        >
          {actions}
        </Stack>
      )}
    </Box>
  );
}
