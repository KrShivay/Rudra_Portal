import { useEffect, useId, useState, type FormEvent } from "react";
import CheckIcon from "@mui/icons-material/Check";
import { Box, Button, Chip, Menu, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { tabularNumerals } from "@rd/ui";
import { statuses } from "./labels";
import type { ReportColumn, ReportRow, ReportState } from "./reportColumns";

export type RangeTools = {
  counts?: Record<ReportState, number>;
  onSearch: (value: string) => void;
  exporting: boolean;
  exportError?: string;
};

type Props = {
  range?: RangeTools;
  columns: readonly ReportColumn[];
  visible: readonly ReportColumn[];
  onToggleColumn: (key: ReportColumn["key"]) => void;
  search: string;
  onSearch: (value: string) => void;
  states: readonly ReportState[];
  state?: ReportState;
  onState: (value: ReportState | undefined) => void;
  matches: readonly ReportRow[];
  compact: boolean;
  onToggleDensity: () => void;
  onExport: () => void;
  canExport: boolean;
  cursorPaged: boolean;
  mobile: boolean;
  mobileStatusFilter: boolean;
};

export function ReportToolbar({
  range,
  columns,
  visible,
  onToggleColumn,
  search,
  onSearch,
  states,
  state,
  onState,
  matches,
  compact,
  onToggleDensity,
  onExport,
  canExport,
  cursorPaged,
  mobile,
  mobileStatusFilter,
}: Props) {
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search]);
  const counts = { success: 0, pending: 0, failed: 0, reversed: 0 };
  for (const row of matches) counts[row.state]++;
  const rangeCounts = range?.counts;
  const total = rangeCounts && Object.values(rangeCounts).reduce((sum, count) => sum + count, 0);

  function submit(event: FormEvent) {
    event.preventDefault();
    range?.onSearch(draft.trim());
  }

  return (
    <Stack gap={1} sx={{ p: 1.5, flexShrink: 0, borderBottom: 1, borderColor: "divider" }}>
      <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
        {range ? (
          <Box
            component="form"
            onSubmit={submit}
            autoComplete="off"
            sx={{ display: "flex", gap: 1, flex: "1 1 270px", minWidth: 0 }}
          >
            <TextField
              id={id + "-reference"}
              size="small"
              type="search"
              label="Search references"
              value={draft}
              inputProps={{ maxLength: 120 }}
              onChange={(event) => setDraft(event.target.value)}
              sx={{ flex: 1, minWidth: 0 }}
            />
            <Button size="small" type="submit" variant="outlined">
              Search
            </Button>
          </Box>
        ) : (
          <TextField
            id={id + "-search"}
            size="small"
            type="search"
            label={cursorPaged ? "Search this page" : "Search report"}
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            sx={{ flexGrow: 1, mr: "auto" }}
          />
        )}
        {!mobile && (
          <>
            <Button
              id={id + "-trigger"}
              size="small"
              variant="outlined"
              aria-haspopup="menu"
              aria-controls={anchor ? id : undefined}
              aria-expanded={Boolean(anchor)}
              onClick={(event) => setAnchor(event.currentTarget)}
            >
              Columns
            </Button>
            <Menu
              anchorEl={anchor}
              open={Boolean(anchor)}
              onClose={() => setAnchor(null)}
              MenuListProps={{ id, "aria-labelledby": id + "-trigger" }}
              variant="menu"
            >
              {columns
                .filter(({ key }) => key !== "invoice")
                .map(({ key, label }) => {
                  const shown = visible.some((column) => column.key === key);
                  return (
                    <MenuItem
                      key={key}
                      role="menuitemcheckbox"
                      aria-checked={shown}
                      onClick={() => onToggleColumn(key)}
                    >
                      <Box component="span" sx={{ width: 24, display: "inline-flex", mr: 1 }}>
                        {shown && <CheckIcon fontSize="small" />}
                      </Box>
                      {label}
                    </MenuItem>
                  );
                })}
            </Menu>
            <Button
              size="small"
              variant={compact ? "contained" : "outlined"}
              aria-pressed={compact}
              onClick={onToggleDensity}
            >
              Compact rows
            </Button>
          </>
        )}
        <Button size="small" variant="outlined" onClick={onExport} disabled={!canExport}>
          {range
            ? range.exporting
              ? "Exporting…"
              : total === undefined
                ? "Export CSV"
                : `Export CSV (all ${total} ${total === 1 ? "result" : "results"})`
            : "Export this page"}
        </Button>
      </Stack>
      {range?.exportError && (
        <Typography role="alert" color="error.main" variant="body2">
          {range.exportError}
        </Typography>
      )}
      {range ? (
        rangeCounts && (
          <Typography variant="caption" color="var(--rd-fx-muted)">
            Status counts for matching records ·{" "}
            {states.map((value) => `${statuses[value].label} ${rangeCounts[value]}`).join(" · ")}
          </Typography>
        )
      ) : mobile && mobileStatusFilter ? (
        <Typography variant="caption" color="var(--rd-fx-muted)">
          {states.map((value) => `${statuses[value].label} ${counts[value]}`).join(" · ")} on this
          page
        </Typography>
      ) : (
        <>
          <Typography variant="caption" color="var(--rd-fx-muted)">
            {cursorPaged ? "Status counts on this page" : "Status counts for matching records"}
          </Typography>
          <Stack
            direction="row"
            flexWrap="wrap"
            gap={0.75}
            role="group"
            aria-label={cursorPaged ? "Filter this page by status" : "Filter by status"}
          >
            {[undefined, ...states].map((filter) => {
              const label = filter ? statuses[filter].label : "All";
              const count = filter ? counts[filter] : matches.length;
              return (
                <Chip
                  key={filter ?? "all"}
                  label={label + " (" + count + ")"}
                  aria-pressed={filter === state}
                  size="small"
                  color={filter === state ? "primary" : "default"}
                  variant={filter === state ? "filled" : "outlined"}
                  onClick={() => onState(filter)}
                  sx={tabularNumerals}
                />
              );
            })}
          </Stack>
        </>
      )}
    </Stack>
  );
}
