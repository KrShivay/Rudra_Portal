import { useHistoryMessages } from "./i18n";
import { useEffect, useId, useState, type FormEvent } from "react";
import CheckIcon from "@mui/icons-material/Check";
import { Box, Button, Menu, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { fieldWidth } from "@rd/ui";
import type { ReportColumn } from "./reportColumns";

export type RangeTools = {
  counts?: { success: number };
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
  compact: boolean;
  onToggleDensity: () => void;
  onExport: () => void;
  canExport: boolean;
  cursorPaged: boolean;
  mobile: boolean;
};

export function ReportToolbar({
  range,
  columns,
  visible,
  onToggleColumn,
  search,
  onSearch,
  compact,
  onToggleDensity,
  onExport,
  canExport,
  cursorPaged,
  mobile,
}: Props) {
  const msg = useHistoryMessages();
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [draft, setDraft] = useState(search);
  useEffect(() => setDraft(search), [search]);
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
            sx={{
              display: "flex",
              gap: 1,
              flex: "1 1 270px",
              minWidth: 0,
              mr: "auto",
              maxWidth: fieldWidth.search + 80,
            }}
          >
            <TextField
              id={id + "-reference"}
              size="small"
              type="search"
              label={msg.searchReferences}
              value={draft}
              inputProps={{ maxLength: 120 }}
              onChange={(event) => setDraft(event.target.value)}
              sx={{ flex: 1, minWidth: 0, maxWidth: fieldWidth.search }}
            />
            <Button size="small" type="submit">
              {msg.search}
            </Button>
          </Box>
        ) : (
          <TextField
            id={id + "-search"}
            size="small"
            type="search"
            label={cursorPaged ? msg.searchThisPage : msg.searchReport}
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            sx={{ flexGrow: 1, mr: "auto", maxWidth: fieldWidth.search }}
          />
        )}
        {!mobile && (
          <>
            <Button
              id={id + "-trigger"}
              size="small"
              aria-haspopup="menu"
              aria-controls={anchor ? id : undefined}
              aria-expanded={Boolean(anchor)}
              onClick={(event) => setAnchor(event.currentTarget)}
            >
              {msg.columns}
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
            <Button size="small" aria-pressed={compact} onClick={onToggleDensity}>
              {msg.compactRows}
            </Button>
          </>
        )}
        <Button
          size="small"
          variant="contained"
          onClick={onExport}
          aria-busy={range?.exporting || undefined}
          disabled={!canExport}
        >
          {range
            ? range.exporting
              ? msg.exporting
              : total === undefined
                ? msg.exportCsv
                : msg.exportAllCsv(total)
            : msg.exportPage}
        </Button>
      </Stack>
      {range?.exportError && (
        <Typography role="alert" color="error.main" variant="body2">
          {range.exportError}
        </Typography>
      )}
    </Stack>
  );
}
