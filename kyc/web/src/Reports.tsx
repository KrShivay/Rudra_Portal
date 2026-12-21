import { useCallback, useRef, useState, type FormEvent } from "react";
import { MenuItem, TableCell, TableRow, TextField } from "@mui/material";
import { Alert, Button, DataTable, PageHeader, PagePagination, Stack, Typography } from "@rd/ui";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  ApiError,
  addDays,
  agentIdentifierError,
  agentIdentifierInputPattern,
  isAgentIdentifier,
  istBounds,
  istToday,
  normalizeAgentIdentifier,
  type KycApi,
  type ReportFilters as ApiFilters,
} from "./api";
import { RequestError, focusFirstError, useQuery, useSubmission } from "./forms";
import { messages as m, statuses } from "./messages";
import { CaseBadge, dateTime } from "./tables";

// Dates are IST calendar days; the API receives exact instants for their bounds.
type ReportFilters = {
  submittedFrom: string;
  submittedTo: string;
  status?: ApiFilters["status"];
  agentMobile?: string;
  officerId?: string;
};
const maxDays = 7;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const endLimit = (from: string) => addDays(from, maxDays - 1);
const apiFilters = ({
  submittedFrom,
  submittedTo,
  status,
  agentMobile,
  officerId,
}: ReportFilters) => ({
  ...istBounds(submittedFrom, submittedTo),
  status,
  ...(officerId ? { officerId } : {}),
  agentMobile: agentMobile?.trim() ? normalizeAgentIdentifier(agentMobile) : undefined,
});

function defaultRange() {
  return {
    submittedFrom: addDays(istToday(), 1 - maxDays),
    submittedTo: istToday(),
  };
}

function parseStatusParam(raw: string | null): ApiFilters["status"] | undefined {
  if (raw && Object.hasOwn(statuses, raw)) {
    return raw as ApiFilters["status"];
  }
  return undefined;
}

function initialFiltersFromParams(
  searchParams: URLSearchParams,
  stateAgent?: unknown,
  manager?: boolean,
): ReportFilters {
  const defaults = defaultRange();
  const rawFrom = searchParams.get("from");
  const rawTo = searchParams.get("to");
  const from = rawFrom && dayPattern.test(rawFrom) ? rawFrom : defaults.submittedFrom;
  const maxTo = [istToday(), endLimit(from)].sort()[0]!;
  const to =
    rawTo && dayPattern.test(rawTo) && rawTo >= from
      ? [rawTo, maxTo].sort()[0]!
      : rawFrom && dayPattern.test(rawFrom)
        ? maxTo
        : defaults.submittedTo;
  const rawAgent = searchParams.get("agent") ?? (typeof stateAgent === "string" ? stateAgent : "");
  const officerId = manager ? searchParams.get("officerId") || undefined : undefined;
  return {
    submittedFrom: from,
    submittedTo: to,
    status: parseStatusParam(searchParams.get("status")),
    agentMobile:
      rawAgent && isAgentIdentifier(rawAgent) ? normalizeAgentIdentifier(rawAgent) : undefined,
    officerId,
  };
}

function toSearchParams(filters: ReportFilters, pages: string[] = []): URLSearchParams {
  const defaults = defaultRange();
  const next = new URLSearchParams();
  if (filters.status) next.set("status", filters.status);
  if (filters.submittedFrom !== defaults.submittedFrom) next.set("from", filters.submittedFrom);
  if (filters.submittedTo !== defaults.submittedTo) next.set("to", filters.submittedTo);
  if (filters.agentMobile) next.set("agent", filters.agentMobile);
  if (filters.officerId) next.set("officerId", filters.officerId);
  if (pages.length) next.set("pages", pages.join(","));
  return next;
}

export function Reports({ api, manager }: { api: KycApi; manager: boolean }) {
  const title = manager ? "Report" : "My report";
  const { state } = useLocation();
  const formRef = useRef<HTMLFormElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const agentMobile = state?.agentMobile;
  const [draft, setDraft] = useState<ReportFilters>(() =>
    initialFiltersFromParams(searchParams, agentMobile, manager),
  );
  const [filters, setFilters] = useState(draft);
  const [notice, setNotice] = useState<string>();
  const loadOfficers = useCallback(
    (signal: AbortSignal) => (manager ? api.officers(signal) : Promise.resolve([])),
    [api, manager],
  );
  const officers = useQuery(loadOfficers);
  const pages = (searchParams.get("pages") ?? "").split(",").filter(Boolean);
  const current = pages.at(-1);
  const cursor = {
    current,
    number: pages.length + 1,
    previous: () => setSearchParams(toSearchParams(filters, pages.slice(0, -1)), { replace: true }),
    next: (nextCursor: string) =>
      setSearchParams(toSearchParams(filters, [...pages, nextCursor]), { replace: true }),
    reset: () => setSearchParams(toSearchParams(filters, []), { replace: true }),
  };
  const load = useCallback(
    (signal: AbortSignal) => api.report({ ...apiFilters(filters), cursor: current }, signal),
    [api, filters, current],
  );
  const query = useQuery(load);
  const csv = useSubmission();
  const maxTo = draft.submittedFrom
    ? [istToday(), endLimit(draft.submittedFrom)].sort()[0]!
    : istToday();
  const agentValid = !draft.agentMobile?.trim() || isAgentIdentifier(draft.agentMobile);
  const rangeValid =
    draft.submittedFrom &&
    draft.submittedTo &&
    draft.submittedTo >= draft.submittedFrom &&
    draft.submittedTo <= maxTo;
  const valid = Boolean(rangeValid && agentValid);
  const rangeError = !rangeValid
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
    draft.agentMobile !== filters.agentMobile ||
    draft.officerId !== filters.officerId;
  const defaults = defaultRange();
  const hasActiveFilters = Boolean(
    filters.status ||
    filters.agentMobile ||
    filters.officerId ||
    filters.submittedFrom !== defaults.submittedFrom ||
    filters.submittedTo !== defaults.submittedTo ||
    draft.status ||
    draft.agentMobile ||
    draft.officerId,
  );
  const rows = query.data?.items ?? [];
  const columns = [
    "Submitted (IST)",
    "Agent mobile",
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
    if (!valid) {
      requestAnimationFrame(() => focusFirstError(formRef.current));
      return;
    }
    csv.clear();
    const nextFilters = { ...draft };
    setFilters(nextFilters);
    setSearchParams(toSearchParams(nextFilters, []), { replace: true });
  }

  function clearFilters() {
    const next = defaultRange();
    csv.clear();
    setNotice(undefined);
    setDraft(next);
    setFilters(next);
    setSearchParams({}, { replace: true });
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
    <Stack gap={2.5}>
      <PageHeader
        title={title}
        subtitle="Filter KYC review history by IST calendar day, status, or agent."
      />
      <DataTable
        title={title}
        testId="kyc-report-table"
        columns={columns}
        showCompactToggle
        loading={!query.data && !query.error}
        error={
          query.error
            ? query.error instanceof ApiError
              ? query.error.message
              : m.unavailable
            : undefined
        }
        onRetry={query.reload}
        retryLabel={m.retry}
        empty={query.data && !rows.length ? m.noCases : undefined}
        emptyAction={
          hasActiveFilters ? (
            <Button
              data-testid="kyc-report-clear-filters"
              size="small"
              variant="outlined"
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          ) : undefined
        }
        filters={{
          label: `Filter ${title.toLowerCase()}`,
          testId: "kyc-report-filters",
          hasActiveFilters,
          onClear: clearFilters,
          form: { onSubmit: apply, label: "Apply filters", disabled: !valid, ref: formRef },
          children: (
            <>
              <TextField
                data-testid="kyc-report-status"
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
                sx={{ minWidth: 140 }}
              >
                <MenuItem data-testid="kyc-report-status-all" value="">
                  All statuses
                </MenuItem>
                {Object.entries(statuses).map(([value, label]) => (
                  <MenuItem
                    data-testid={`kyc-report-status-option-${value.replaceAll("_", "-")}`}
                    key={value}
                    value={value}
                  >
                    {label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                data-testid="kyc-report-from"
                label="From (IST)"
                type="date"
                size="small"
                value={draft.submittedFrom}
                required
                InputLabelProps={{ shrink: true }}
                inputProps={{ max: istToday() }}
                onChange={(event) => changeFrom(event.target.value)}
                sx={{ width: 148 }}
              />
              <TextField
                data-testid="kyc-report-to"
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
                sx={{ width: 148 }}
              />
              <TextField
                data-testid="kyc-report-agent-field"
                label="Mobile, agent code, or PAN"
                type="search"
                size="small"
                placeholder="Mobile, code, or PAN"
                value={draft.agentMobile ?? ""}
                error={!agentValid}
                helperText={!agentValid ? agentIdentifierError : undefined}
                inputProps={{
                  pattern: agentIdentifierInputPattern,
                  maxLength: 10,
                  "data-testid": "kyc-report-agent-input",
                }}
                onChange={(event) =>
                  setDraft({ ...draft, agentMobile: event.target.value || undefined })
                }
                sx={{ width: { xs: "100%", sm: 200 } }}
              />
              {manager && officers.data && (
                <TextField
                  data-testid="kyc-report-officer"
                  select
                  label="Officer"
                  size="small"
                  value={draft.officerId ?? ""}
                  onChange={(event) =>
                    setDraft({ ...draft, officerId: event.target.value || undefined })
                  }
                  sx={{ minWidth: 160 }}
                >
                  <MenuItem data-testid="kyc-report-officer-all" value="">
                    All officers
                  </MenuItem>
                  {officers.data.map((officer) => (
                    <MenuItem
                      data-testid="kyc-report-officer-option"
                      key={officer.id}
                      value={officer.id}
                    >
                      {officer.name}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            </>
          ),
          actions: manager && (
            <Button
              size="small"
              variant="outlined"
              data-testid="kyc-report-export"
              onClick={exportCsv}
              disabled={!query.data || query.data.syncPending || filterChanged || csv.busy}
            >
              Export CSV
            </Button>
          ),
        }}
        toolbar={
          <>
            <Typography variant="caption" color="text.secondary">
              IST calendar days (max 7 days, inclusive). CSV timestamps are UTC.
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
            {query.data?.syncPending && (
              <Alert
                severity="info"
                action={
                  <Button testId="kyc-sync-refresh" onClick={query.reload}>
                    Refresh
                  </Button>
                }
              >
                {m.syncPending}
              </Alert>
            )}
            {!!csv.error && <RequestError error={csv.error} />}
          </>
        }
        pagination={
          query.data && (
            <PagePagination
              testId="kyc-report-pagination"
              cursor={cursor}
              nextCursor={query.data.nextCursor}
            />
          )
        }
      >
        {rows.map((row) => (
          <TableRow key={row.reviewId} hover>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{dateTime(row.submittedAt)}</TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{row.agentMobile}</TableCell>
            <TableCell>
              <CaseBadge status={row.status} />
            </TableCell>
            {manager && (
              <TableCell sx={{ whiteSpace: "nowrap" }}>
                {row.officer?.name ?? "Unassigned"}
              </TableCell>
            )}
            <TableCell sx={{ whiteSpace: "nowrap" }}>
              {row.decidedAt ? dateTime(row.decidedAt) : "—"}
            </TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>
              <Button
                data-testid="kyc-report-view-case"
                size="small"
                component={Link}
                to={`/${manager ? "manager" : "officer/report"}/cases/${encodeURIComponent(row.reviewId)}`}
                sx={{ whiteSpace: "nowrap" }}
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
