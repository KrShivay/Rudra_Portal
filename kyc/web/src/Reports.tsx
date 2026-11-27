import { useCallback, useState, type FormEvent } from "react";
import { MenuItem, TableCell, TableRow, TextField } from "@mui/material";
import FileDownloadOutlined from "@mui/icons-material/FileDownloadOutlined";
import { Alert, Button, Stack, Typography } from "@rd/ui";
import { Link, useLocation } from "react-router-dom";
import { addDays, istBounds, istToday, type KycApi, type ReportFilters as ApiFilters } from "./api";
import { RequestError, useQuery, useSubmission } from "./forms";
import { messages as m, statuses } from "./messages";
import { CaseBadge, CursorNav, DataTable, dateTime, useCursor } from "./tables";

// Dates are IST calendar days; the API receives exact instants for their bounds.
type ReportFilters = {
  submittedFrom: string;
  submittedTo: string;
  status?: ApiFilters["status"];
  agentMobile?: string;
};
const maxDays = 7;
const endLimit = (from: string) => addDays(from, maxDays - 1);
const apiFilters = ({ submittedFrom, submittedTo, status, agentMobile }: ReportFilters) => ({
  ...istBounds(submittedFrom, submittedTo),
  status,
  agentMobile,
});

export function Reports({ api, manager }: { api: KycApi; manager: boolean }) {
  const title = manager ? "Report" : "My report";
  const { state } = useLocation();
  const agentMobile = state?.agentMobile;
  const [draft, setDraft] = useState<ReportFilters>(() => ({
    submittedFrom: addDays(istToday(), 1 - maxDays),
    submittedTo: istToday(),
    agentMobile:
      typeof agentMobile === "string" && /^[6-9][0-9]{9}$/.test(agentMobile)
        ? agentMobile
        : undefined,
  }));
  const [filters, setFilters] = useState(draft);
  const [notice, setNotice] = useState<string>();
  const cursor = useCursor();
  const current = cursor.current;
  const load = useCallback(
    (signal: AbortSignal) => api.report({ ...apiFilters(filters), cursor: current }, signal),
    [api, filters, current],
  );
  const query = useQuery(load);
  const csv = useSubmission();
  const maxTo = draft.submittedFrom
    ? [istToday(), endLimit(draft.submittedFrom)].sort()[0]!
    : istToday();
  const valid =
    draft.submittedFrom &&
    draft.submittedTo &&
    draft.submittedTo >= draft.submittedFrom &&
    draft.submittedTo <= maxTo;
  const rangeError = !valid
    ? !draft.submittedFrom || !draft.submittedTo
      ? "Enter both dates."
      : draft.submittedTo < draft.submittedFrom
        ? "To must not be before From."
        : "Choose a range of up to 7 days that ends today (IST) or earlier."
    : undefined;
  const filterChanged =
    draft.submittedFrom !== filters.submittedFrom ||
    draft.submittedTo !== filters.submittedTo ||
    draft.status !== filters.status ||
    draft.agentMobile !== filters.agentMobile;
  const rows = query.data?.items ?? [];
  const columns = [
    "Agent mobile",
    "Submitted (IST)",
    "Status",
    ...(manager ? ["Officer"] : []),
    "Decided (IST)",
    "Action",
  ];

  function changeFrom(from: string) {
    const { submittedTo } = draft;
    if (!from || !submittedTo || (submittedTo >= from && submittedTo <= endLimit(from))) {
      setNotice(undefined);
      setDraft({ ...draft, submittedFrom: from });
      return;
    }
    // Keep a still-valid To; otherwise move it and say so.
    const adjusted = submittedTo < from ? from : [endLimit(from), istToday()].sort()[0]!;
    setNotice(
      `To changed to ${adjusted} because ${
        submittedTo < from ? "it was before From" : "the range is limited to 7 days"
      }.`,
    );
    setDraft({ ...draft, submittedFrom: from, submittedTo: adjusted });
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    csv.clear();
    cursor.reset();
    setFilters({ ...draft });
  }

  function exportCsv() {
    void csv.run(async () => {
      const url = URL.createObjectURL(await api.csv(apiFilters(filters)));
      try {
        const link = document.createElement("a");
        link.href = url;
        link.download = `kyc-reviews-${filters.submittedFrom}-to-${filters.submittedTo}-ist.csv`;
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    });
  }

  return (
    <Stack gap={2}>
      <Typography component="h1" variant="h1">
        {title}
      </Typography>
      <DataTable
        title={title}
        columns={columns}
        loading={!query.data && !query.error}
        error={query.error}
        retry={query.reload}
        empty={query.data && !rows.length ? m.noCases : undefined}
        toolbar={
          <Stack gap={1.5}>
            <Stack component="form" onSubmit={apply} autoComplete="off" gap={1.5}>
              <Stack
                direction="row"
                alignItems="start"
                flexWrap="wrap"
                gap={1.5}
                sx={{
                  "& > .MuiFormControl-root": {
                    flex: { xs: "1 1 100%", sm: "0 1 165px" },
                    minWidth: 0,
                  },
                }}
              >
                <TextField
                  select
                  label="Status"
                  size="small"
                  value={draft.status ?? ""}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      status: (event.target.value || undefined) as ReportFilters["status"],
                    })
                  }
                >
                  <MenuItem value="">All statuses</MenuItem>
                  {Object.entries(statuses).map(([value, label]) => (
                    <MenuItem key={value} value={value}>
                      {label}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  label="From (IST)"
                  type="date"
                  size="small"
                  value={draft.submittedFrom}
                  required
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ max: istToday() }}
                  onChange={(event) => changeFrom(event.target.value)}
                />
                <TextField
                  label="To (IST)"
                  error={!!rangeError}
                  type="date"
                  size="small"
                  value={draft.submittedTo}
                  required
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ min: draft.submittedFrom, max: maxTo }}
                  onChange={(event) => {
                    setNotice(undefined);
                    setDraft({ ...draft, submittedTo: event.target.value });
                  }}
                />
                <TextField
                  label="Agent mobile"
                  type="search"
                  size="small"
                  value={draft.agentMobile ?? ""}
                  inputProps={{ inputMode: "numeric", pattern: "[6-9][0-9]{9}", maxLength: 10 }}
                  onChange={(event) =>
                    setDraft({ ...draft, agentMobile: event.target.value || undefined })
                  }
                />
              </Stack>
              <Typography variant="caption" color="text.secondary">
                Dates are IST calendar days (00:00 to 24:00 IST), up to 7 days, inclusive. Enter the
                full 10-digit mobile number to search. CSV timestamps are UTC.
              </Typography>
              {rangeError && (
                <Typography variant="caption" color="error" role="alert">
                  {rangeError}
                </Typography>
              )}
              {notice && (
                <Typography variant="caption" role="status">
                  {notice}
                </Typography>
              )}
              <Stack direction="row" flexWrap="wrap" gap={1}>
                <Button type="submit" variant="contained" disabled={!valid}>
                  Apply filters
                </Button>
                {manager && (
                  <Button
                    variant="outlined"
                    startIcon={<FileDownloadOutlined />}
                    onClick={exportCsv}
                    disabled={!query.data || query.data.syncPending || filterChanged || csv.busy}
                  >
                    Export CSV
                  </Button>
                )}
              </Stack>
            </Stack>
            {query.data?.syncPending && (
              <Alert severity="info" action={<Button onClick={query.reload}>Refresh</Button>}>
                {m.syncPending}
              </Alert>
            )}
            {!!csv.error && <RequestError error={csv.error} />}
          </Stack>
        }
        pagination={query.data && <CursorNav cursor={cursor} next={query.data.nextCursor} />}
      >
        {rows.map((row) => (
          <TableRow key={row.reviewId}>
            <TableCell>{row.agentMobile}</TableCell>
            <TableCell>{dateTime(row.submittedAt)}</TableCell>
            <TableCell>
              <CaseBadge status={row.status} />
            </TableCell>
            {manager && <TableCell>{row.officer?.name ?? "Unassigned"}</TableCell>}
            <TableCell>{row.decidedAt ? dateTime(row.decidedAt) : "—"}</TableCell>
            <TableCell>
              <Button
                size="small"
                component={Link}
                to={`/${manager ? "manager" : "officer/report"}/cases/${encodeURIComponent(row.reviewId)}`}
              >
                View case
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </DataTable>
    </Stack>
  );
}
