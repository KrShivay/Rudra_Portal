import { Button, Stack } from "@mui/material";

export type StatusFilterOption<T extends string = string> = {
  value: T;
  label: string;
};

export type StatusFiltersProps<T extends string = string> = {
  options: readonly StatusFilterOption<T>[];
  value: T | "";
  onChange: (value: T | "") => void;
  all?: string;
  label?: string;
};

/** Segmented status filter pills; hides itself when no specific status options are present. */
export function StatusFilters<T extends string>({
  options,
  value,
  onChange,
  all = "All statuses",
  label = "Filter by status",
}: StatusFiltersProps<T>) {
  if (options.length === 0) return null;

  return (
    <Stack
      direction="row"
      flexWrap="wrap"
      gap={0.5}
      role="group"
      aria-label={label}
      sx={{
        p: "2px",
        width: "fit-content",
        maxWidth: "100%",
        border: "1px solid var(--rd-fx-border)",
        borderRadius: "var(--rd-fx-radius-control)",
        bgcolor: "var(--rd-fx-surface-raised)",
      }}
    >
      {[{ value: "" as const, label: all }, ...options].map((option) => (
        <Button
          key={option.value}
          type="button"
          size="small"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          sx={{
            minHeight: 28,
            minWidth: 0,
            px: 1,
            py: 0,
            color: "text.secondary",
            border: "1px solid transparent",
            borderRadius: "calc(var(--rd-fx-radius-control) - 2px)",
            '&[aria-pressed="true"]': {
              bgcolor: "var(--rd-fx-surface)",
              color: "text.primary",
              borderColor: "var(--rd-fx-border-strong)",
            },
          }}
        >
          {option.label}
        </Button>
      ))}
    </Stack>
  );
}
