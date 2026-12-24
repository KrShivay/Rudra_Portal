import { useHistoryMessages } from "./i18n";
import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import CheckIcon from "@mui/icons-material/Check";
import { Box, Button, Menu, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { fieldWidth, FilterBar } from "@rd/ui";
import type { ReportColumn } from "./reportColumns";

export type RangeTools = {
  counts?: { success: number };
  onSearch: (value: string) => void;
  exporting: boolean;
  exportError?: string;
};

type Props = {
  range?: RangeTools;
  filters?: ReactNode;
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
  filters,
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
      <FilterBar
        fieldHeight={44}
        label={msg.searchReport}
        testId="report-filters"
        form={range && { onSubmit: submit, label: msg.search }}
        actions={
          <>
            {!mobile && (
              <>
                <Button
                  size="small"
                  variant="outlined"
                  data-testid="report-density"
                  aria-pressed={compact}
                  onClick={onToggleDensity}
                  sx={{
                    '&[aria-pressed="true"]': {
                      bgcolor: "var(--rd-fx-brand-soft)",
                      borderColor: "var(--rd-fx-primary)",
                      color: "var(--rd-fx-brand-text)",
                    },
                  }}
                >
                  {msg.compactRows}
                </Button>
                <Button
                  id={id + "-trigger"}
                  size="small"
                  variant="outlined"
                  data-testid="report-columns"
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
                          data-testid={`report-column-${key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`}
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
              </>
            )}
            <Button
              size="small"
              variant="outlined"
              data-testid="report-export"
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
          </>
        }
      >
        {filters}
        <TextField
          id={id + "-search"}
          size="small"
          type="search"
          label={range ? msg.searchReferences : cursorPaged ? msg.searchThisPage : msg.searchReport}
          value={range ? draft : search}
          inputProps={{ "data-testid": "report-search-input", maxLength: range ? 120 : undefined }}
          onChange={(event) => (range ? setDraft : onSearch)(event.target.value)}
          sx={{ flex: "1 1 185px", maxWidth: fieldWidth.search }}
        />
      </FilterBar>
      {range?.exportError && (
        <Typography role="alert" color="error.main" variant="body2">
          {range.exportError}
        </Typography>
      )}
    </Stack>
  );
}
