import {
  Children,
  Fragment,
  cloneElement,
  isValidElement,
  useId,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import MoreVert from "@mui/icons-material/MoreVert";
import {
  Alert,
  Box,
  Button,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
} from "@mui/material";
import { cssVar } from "@rd/tokens";
import { EmptyState } from "./home";
import { FilterBar, type FilterBarProps } from "./FilterBar";
import { tabularNumerals } from "./theme";

export type DataTableColumn =
  | string
  | {
      key?: string;
      label: string;
      /** Opt-in concise label rendered above the cell value in mobile card mode. */
      mobileLabel?: string;
      numeric?: boolean;
      align?: "left" | "right" | "center";
      minWidth?: number | string;
      width?: number | string;
      sortable?: boolean;
      sortDirection?: "asc" | "desc" | false;
      onSort?: () => void;
    };

export type DataTableRowAction = {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "danger";
};

export function DataTableRowActions({
  actions,
  label = "Row actions",
}: {
  actions: readonly DataTableRowAction[];
  label?: string;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const buttonId = useId();

  if (actions.length === 0) return null;

  return (
    <>
      <IconButton
        id={buttonId}
        size="small"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchor)}
        onClick={(event: MouseEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          setAnchor(event.currentTarget);
        }}
      >
        <MoreVert fontSize="small" />
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        MenuListProps={{ "aria-labelledby": buttonId }}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        onClick={(event) => event.stopPropagation()}
        disableScrollLock
      >
        {actions.map((action, index) => (
          <MenuItem
            key={`${action.label}-${index}`}
            disabled={action.disabled}
            onClick={() => {
              setAnchor(null);
              action.onClick();
            }}
            sx={{
              gap: 1.25,
              color:
                action.tone === "danger" ? cssVar("fx-status-failed-fg") : cssVar("fx-foreground"),
            }}
          >
            {action.icon}
            {action.label}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

export type DataTableProps = {
  title: string;
  /** Keyed body rows use their keys as ID suffixes. Use stable kebab-case keys without user data. */
  testId?: string;
  columns: readonly DataTableColumn[];
  toolbar?: ReactNode;
  filters?: FilterBarProps;
  actions?: ReactNode;
  loading?: boolean;
  error?: ReactNode | string | boolean;
  onRetry?: () => void;
  retryLabel?: string;
  empty?: string;
  emptyDescription?: ReactNode;
  emptyAction?: ReactNode;
  pagination?: ReactNode;
  compact?: boolean;
  defaultCompact?: boolean;
  onCompactChange?: (compact: boolean) => void;
  showCompactToggle?: boolean;
  mobileCards?: boolean;
  maxHeight?: number | string;
  children?: ReactNode;
};

function prepareRows(
  children: ReactNode,
  testId: string | undefined,
  mobileLabels: readonly (string | undefined)[] | undefined,
): ReactNode {
  return Children.map(children, (child) => {
    if (!isValidElement<{ children?: ReactNode; "data-testid"?: string }>(child)) return child;
    if (child.type === Fragment) {
      return cloneElement(child, {}, prepareRows(child.props.children, testId, mobileLabels));
    }
    if (child.type !== TableRow && child.type !== "tr") return child;
    const nextProps: Record<string, unknown> = {};
    if (testId && child.key !== null) {
      nextProps["data-testid"] = child.props["data-testid"] ?? `${testId}-row-${child.key}`;
    }
    if (mobileLabels && child.props.children !== undefined) {
      let colIndex = 0;
      nextProps.children = Children.map(child.props.children, (cell) => {
        if (!isValidElement<{ colSpan?: number; "data-mobile-label"?: string }>(cell)) return cell;
        const span = cell.props.colSpan ?? 1;
        const label = span === 1 ? mobileLabels[colIndex] : undefined;
        colIndex += span;
        if (!label || cell.props["data-mobile-label"] !== undefined) return cell;
        return cloneElement(cell, { "data-mobile-label": label });
      });
    }
    return Object.keys(nextProps).length > 0 ? cloneElement(child, nextProps) : child;
  });
}

/** Unified back-office data table with sticky header, horizontal scroll, states, and aligned pagination. */
export function DataTable({
  title,
  testId,
  columns,
  toolbar,
  filters,
  actions,
  loading = false,
  error,
  onRetry,
  retryLabel = "Retry",
  empty,
  emptyDescription = "Change or clear the filters to see more results.",
  emptyAction,
  pagination,
  compact: controlledCompact,
  defaultCompact = false,
  onCompactChange,
  showCompactToggle = false,
  mobileCards = false,
  maxHeight = "max(250px, min(62vh, 680px))",
  children,
}: DataTableProps) {
  const [uncontrolledCompact, setUncontrolledCompact] = useState(defaultCompact);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const compact = controlledCompact ?? uncontrolledCompact;
  const hasControls = filters || actions || showCompactToggle;
  const hasToolbarArea = Boolean(hasControls || toolbar || error);
  const rawMobileLabels = mobileCards
    ? columns.map((column) => (typeof column === "string" ? undefined : column.mobileLabel))
    : undefined;
  const mobileLabels = rawMobileLabels?.some(Boolean) ? rawMobileLabels : undefined;

  function toggleCompact() {
    const next = !compact;
    if (controlledCompact === undefined) {
      setUncontrolledCompact(next);
    }
    onCompactChange?.(next);
  }

  return (
    <Paper variant="outlined" sx={{ minWidth: 0, overflow: "hidden" }}>
      {mobileCards && (filters || toolbar || actions) && (
        <Button
          size="small"
          data-testid={filters?.testId && `${filters.testId}-toggle`}
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((open) => !open)}
          sx={{ display: { xs: "inline-flex", sm: "none" }, m: 1 }}
        >
          Filters
        </Button>
      )}

      {hasToolbarArea && (
        <Stack
          gap={1.5}
          sx={{
            display: mobileCards && !filtersOpen && !error ? { xs: "none", sm: "flex" } : "flex",
            px: { xs: 2, sm: 2.5 },
            py: 1.75,
          }}
        >
          {hasControls && (
            <FilterBar
              {...filters}
              actions={
                <>
                  {showCompactToggle && (
                    <Button
                      size="small"
                      variant="outlined"
                      aria-pressed={compact}
                      onClick={toggleCompact}
                      data-testid={filters?.testId && `${filters.testId}-density`}
                      sx={{
                        ...(mobileCards && { display: { xs: "none", sm: "inline-flex" } }),
                        '&[aria-pressed="true"]': {
                          bgcolor: cssVar("fx-brand-soft"),
                          borderColor: cssVar("fx-primary"),
                          color: cssVar("fx-brand-text"),
                        },
                      }}
                    >
                      Compact rows
                    </Button>
                  )}
                  {actions}
                  {filters?.actions}
                </>
              }
            />
          )}
          {toolbar}

          {Boolean(error) && (
            <Alert
              severity="error"
              action={
                onRetry && (
                  <Button color="inherit" size="small" onClick={onRetry}>
                    {retryLabel}
                  </Button>
                )
              }
            >
              {typeof error === "boolean" ? "Could not load table data." : error}
            </Alert>
          )}
        </Stack>
      )}

      <TableContainer
        role="region"
        aria-label={`${title} results`}
        tabIndex={0}
        aria-busy={loading || undefined}
        sx={{
          position: "relative",
          maxHeight: mobileCards ? { xs: "none", sm: maxHeight } : maxHeight,
          overflowX: "auto",
          borderTop: hasToolbarArea ? `1px solid ${cssVar("fx-border")}` : "none",
          "&:focus-visible": {
            outline: `2px solid ${cssVar("fx-brand-text")}`,
            outlineOffset: -2,
          },
        }}
      >
        <Table
          stickyHeader
          data-testid={testId}
          aria-label={title}
          size={compact ? "small" : "medium"}
          sx={{
            ...tabularNumerals,
            "& th, & td": {
              px: 1.5,
              py: compact ? 0.5 : 0.75,
            },
            "& thead th": {
              height: 36,
              bgcolor: cssVar("fx-surface-raised"),
              color: cssVar("fx-text-tertiary"),
              fontSize: cssVar("fx-type-caption"),
              fontWeight: 600,
              whiteSpace: "nowrap",
              borderBottom: `1px solid ${cssVar("fx-border")}`,
            },
            "& tbody tr": { height: compact ? 36 : 44 },
            "& tbody .MuiButton-sizeSmall": { minHeight: compact ? 28 : 32 },
            "& tbody tr:last-child > *": { borderBottom: 0 },
            ...(mobileCards && {
              "@media (max-width: 599.95px)": {
                display: "block",
                "& thead": { display: "none" },
                "& tbody": { display: "grid", gap: 1, p: 1 },
                "& tbody tr": {
                  display: "grid",
                  gridTemplateColumns: "minmax(0, 1fr) auto",
                  minHeight: 0,
                  height: "auto",
                  alignItems: "center",
                  border: `1px solid ${cssVar("fx-border")}`,
                  borderRadius: 2,
                  p: 0.5,
                },
                "& tbody tr > *": { display: "block", border: 0, minWidth: 0, px: 1, py: 0.5 },
                "& tbody tr > [data-mobile-label]::before": {
                  content: "attr(data-mobile-label)",
                  display: "block",
                  color: cssVar("fx-text-tertiary"),
                  fontSize: cssVar("fx-type-caption"),
                  fontWeight: 600,
                  lineHeight: 1.3,
                  marginBottom: 0.25,
                },
                "& [data-desktop]": { display: "none" },
                "& [colspan], & [data-wide]": { gridColumn: "1 / -1" },
              },
            }),
          }}
        >
          <TableHead>
            <TableRow>
              {columns.map((column, index) => {
                const col = typeof column === "string" ? { label: column } : column;
                const align = col.align ?? (col.numeric ? "right" : "left");
                return (
                  <TableCell
                    key={col.key ?? `${col.label}-${index}`}
                    scope="col"
                    align={align}
                    sortDirection={col.sortDirection || false}
                    sx={{
                      minWidth: col.minWidth,
                      width: col.width,
                      textAlign: align,
                    }}
                  >
                    {col.sortable && col.onSort ? (
                      <TableSortLabel
                        active={Boolean(col.sortDirection)}
                        direction={col.sortDirection || "asc"}
                        onClick={col.onSort}
                      >
                        {col.label}
                      </TableSortLabel>
                    ) : (
                      col.label
                    )}
                  </TableCell>
                );
              })}
            </TableRow>
          </TableHead>
          <TableBody>
            {testId || mobileLabels ? prepareRows(children, testId, mobileLabels) : children}
            {loading && (
              <TableRow>
                <TableCell colSpan={columns.length}>
                  <Stack role="status" aria-label="Loading" spacing={0.5} sx={{ py: 1 }}>
                    {[0, 1, 2].map((index) => (
                      <Skeleton key={index} animation={false} height={24} />
                    ))}
                  </Stack>
                </TableCell>
              </TableRow>
            )}
            {!loading && !error && empty && (
              <TableRow>
                <TableCell colSpan={columns.length} sx={{ whiteSpace: "normal !important" }}>
                  <EmptyState title={empty} description={emptyDescription} action={emptyAction} />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {pagination && (
        <Box
          sx={{
            px: { xs: 1.5, sm: 2 },
            borderTop: `1px solid ${cssVar("fx-border")}`,
            bgcolor: cssVar("fx-surface"),
          }}
        >
          {pagination}
        </Box>
      )}
    </Paper>
  );
}
