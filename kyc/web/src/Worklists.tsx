import { useCallback, useState, type FormEvent } from "react";
import AssignmentIndOutlined from "@mui/icons-material/AssignmentIndOutlined";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline";
import ErrorOutline from "@mui/icons-material/ErrorOutline";
import HourglassEmptyOutlined from "@mui/icons-material/HourglassEmptyOutlined";
import {
  CardActionArea,
  Checkbox,
  FormControlLabel,
  MenuItem,
  TableCell,
  TableRow,
  TextField,
} from "@mui/material";
import {
  Alert,
  Box,
  Button,
  DataTable,
  FilterBar,
  PageHeader,
  PagePagination,
  Paper,
  Stack,
  StatCard,
  Typography,
  monoSx,
  tabularNumerals,
} from "@rd/ui";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  ApiError,
  addDays,
  agentIdentifierError,
  agentIdentifierInputPattern,
  isAgentIdentifier,
  istToday,
  normalizeAgentIdentifier,
  type CaseSummary,
  type KycApi,
  type OfficerActivity,
  type QueueSort,
} from "./api";
import { ReassignDialog } from "./CaseReview";
import { RequestError, useQuery } from "./forms";
import { messages as m, statuses } from "./messages";
import { CaseBadge, caseAge, dateTime } from "./tables";

const sortOptions = {
  submitted_desc: "Newest first / youngest first",
  submitted_asc: "Oldest first / oldest age first",
  status_asc: "Status A–Z",
  status_desc: "Status Z–A",
} as const;
const referencePattern = /^[A-Za-z0-9_-]{1,64}$/;

function errorText(error: unknown): string | undefined {
  if (!error) return undefined;
  return error instanceof ApiError ? error.message : m.unavailable;
}

function sortDirections(sort: QueueSort) {
  const submittedDirection: "asc" | "desc" | false = sort.startsWith("submitted_")
    ? sort.endsWith("_asc")
      ? "asc"
      : "desc"
    : false;
  const statusDirection: "asc" | "desc" | false = sort.startsWith("status_")
    ? sort.endsWith("_asc")
      ? "asc"
      : "desc"
    : false;
  return { submittedDirection, statusDirection };
}

// Filters and the cursor trail live in the URL so returning from a case restores them.
function useQueueParams() {
  const [params, setParams] = useSearchParams();
  const reference = params.get("reference") ?? "";
  const agentMobile = params.get("mobile") ?? "";
  const pages = (params.get("pages") ?? "").split(",").filter(Boolean);
  const actionable = params.get("all") !== "1";
  const rawSort = params.get("sort") ?? "submitted_desc";
  const sort: QueueSort = Object.hasOwn(sortOptions, rawSort)
    ? (rawSort as QueueSort)
    : "submitted_desc";
  function update(next: {
    reference?: string;
    agentMobile?: string;
    actionable?: boolean;
    pages?: string[];
    sort?: QueueSort;
  }) {
    const merged = { reference, agentMobile, actionable, pages, sort, ...next };
    const query = new URLSearchParams();
    if (merged.sort !== "submitted_desc") query.set("sort", merged.sort);
    if (merged.reference) query.set("reference", merged.reference);
    if (merged.agentMobile) query.set("mobile", merged.agentMobile);
    if (!merged.actionable) query.set("all", "1");
    if (merged.pages.length) query.set("pages", merged.pages.join(","));
    setParams(query);
  }
  return { reference, agentMobile, actionable, pages, sort, update };
}

export function Queue({ api }: { api: KycApi }) {
  const filters = useQueueParams();
  const { reference, agentMobile, actionable, pages, sort } = filters;
  const location = useLocation();
  const navigate = useNavigate();
  const cursor = pages.at(-1);
  const [search, setSearch] = useState(reference);
  const [mobileSearch, setMobileSearch] = useState(agentMobile);
  const searchValid = !search.trim() || referencePattern.test(search.trim());
  const mobileValid = !mobileSearch.trim() || isAgentIdentifier(mobileSearch);
  const load = useCallback(
    (signal: AbortSignal) =>
      api.queue(
        {
          cursor,
          reference: reference || undefined,
          agentMobile: agentMobile || undefined,
          actionable,
          sort,
        },
        signal,
      ),
    [api, cursor, reference, agentMobile, actionable, sort],
  );
  const query = useQuery(load);
  const counts = useQuery(api.queueCounts);
  const changeSort = (sort: QueueSort) => filters.update({ sort, pages: [] });
  const { submittedDirection, statusDirection } = sortDirections(sort);
  const filtered = !!reference || !!agentMobile || !actionable;

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (searchValid && mobileValid) {
      filters.update({
        reference: search.trim(),
        agentMobile: mobileSearch.trim() ? normalizeAgentIdentifier(mobileSearch) : "",
        pages: [],
      });
    }
  }

  function clear() {
    setSearch("");
    setMobileSearch("");
    filters.update({ reference: "", agentMobile: "", actionable: true, pages: [] });
  }

  return (
    <Stack gap={{ xs: 1.5, sm: 2.5 }}>
      <PageHeader title="My queue" subtitle="New cases are shared between officers in turn." />
      {counts.data && (
        <CountCards
          counts={counts.data.counts}
          onSelectStatus={(status) => navigate(`/officer/report?status=${status}`)}
        />
      )}
      {!!counts.error && <RequestError error={counts.error} retry={counts.reload} />}
      {(query.data?.syncPending || counts.data?.syncPending) && (
        <Alert
          severity="info"
          action={
            <Button
              testId="kyc-sync-refresh"
              onClick={() => {
                query.reload();
                counts.reload();
              }}
            >
              Refresh
            </Button>
          }
        >
          {m.syncPending}
        </Alert>
      )}
      <DataTable
        title="My queue"
        testId="kyc-queue-table"
        mobileCards
        showCompactToggle
        columns={[
          {
            label: "Submitted (IST)",
            mobileLabel: "Submitted",
            sortable: true,
            sortDirection: submittedDirection,
            onSort: () => changeSort(sort === "submitted_asc" ? "submitted_desc" : "submitted_asc"),
          },
          { label: "Agent mobile", mobileLabel: "Agent mobile" },
          {
            label: "Status",
            mobileLabel: "Status",
            sortable: true,
            sortDirection: statusDirection,
            onSort: () => changeSort(sort === "status_asc" ? "status_desc" : "status_asc"),
          },
          "Age",
          "Action",
          "Case reference",
        ]}
        loading={!query.data && !query.error}
        error={errorText(query.error)}
        onRetry={query.reload}
        retryLabel={m.retry}
        filters={{
          label: "Filter my queue",
          testId: "kyc-queue-filters",
          hasActiveFilters: filtered || Boolean(search || mobileSearch),
          onClear: clear,
          form: { onSubmit: applySearch, label: "Search", disabled: !searchValid || !mobileValid },
          children: (
            <>
              <TextField
                data-testid="kyc-queue-sort"
                select
                label="Sort"
                size="small"
                value={sort}
                onChange={(event) => changeSort(event.target.value as QueueSort)}
                sx={{ minWidth: 220 }}
              >
                {Object.entries(sortOptions).map(([value, label]) => (
                  <MenuItem
                    data-testid={`kyc-queue-sort-option-${value.replaceAll("_", "-")}`}
                    key={value}
                    value={value}
                  >
                    {label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                data-testid="kyc-queue-ref-field"
                label="Case reference"
                type="search"
                size="small"
                value={search}
                error={!searchValid}
                helperText={
                  !searchValid ? "Use letters, numbers, hyphens and underscores." : undefined
                }
                inputProps={{ maxLength: 64, "data-testid": "kyc-queue-ref-input" }}
                onChange={(event) => setSearch(event.target.value)}
                sx={{ width: { xs: "100%", sm: 190 } }}
              />
              <TextField
                data-testid="kyc-queue-agent-field"
                label="Mobile, agent code, or PAN"
                type="search"
                size="small"
                value={mobileSearch}
                error={!mobileValid}
                helperText={!mobileValid ? agentIdentifierError : undefined}
                inputProps={{
                  pattern: agentIdentifierInputPattern,
                  maxLength: 10,
                  "data-testid": "kyc-queue-agent-input",
                }}
                onChange={(event) => setMobileSearch(event.target.value)}
                sx={{ width: { xs: "100%", sm: 210 } }}
              />
              <FormControlLabel
                control={
                  <Checkbox
                    data-testid="kyc-queue-actionable"
                    size="small"
                    checked={actionable}
                    onChange={(event) =>
                      filters.update({ actionable: event.target.checked, pages: [] })
                    }
                  />
                }
                label="Actionable cases only"
                sx={{ mr: 0.5 }}
              />
            </>
          ),
        }}
        pagination={
          query.data && (
            <PagePagination
              testId="kyc-queue-pagination"
              cursor={{
                number: pages.length + 1,
                previous: () => filters.update({ pages: pages.slice(0, -1) }),
                next: (cursor) => filters.update({ pages: [...pages, cursor] }),
              }}
              nextCursor={query.data.nextCursor}
            />
          )
        }
        emptyDescription={
          filtered
            ? "Clear the filters to see more cases."
            : "Refresh to check for newly assigned cases."
        }
        emptyAction={
          filtered ? (
            <Button
              data-testid="kyc-queue-clear-filters"
              size="small"
              variant="outlined"
              onClick={clear}
            >
              Clear filters
            </Button>
          ) : (
            <Button
              data-testid="kyc-queue-refresh"
              size="small"
              variant="outlined"
              onClick={query.reload}
            >
              Refresh queue
            </Button>
          )
        }
        empty={
          query.data && !query.data.items.length
            ? query.data.assignedElsewhere
              ? "This case is assigned to another officer."
              : filtered
                ? m.noCases
                : "There are no cases in your queue."
            : undefined
        }
      >
        {query.data?.items.map((item) => (
          <TableRow key={item.reviewId} hover>
            <TableCell data-wide sx={{ whiteSpace: "nowrap" }}>
              {dateTime(item.submittedAt)}
            </TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{item.agentMobile}</TableCell>
            <TableCell>
              <CaseBadge status={item.status} />
            </TableCell>
            <TableCell data-desktop sx={{ whiteSpace: "nowrap" }}>
              {caseAge(item.submittedAt)}
            </TableCell>
            <TableCell data-wide sx={{ whiteSpace: "nowrap" }}>
              <Button
                size="small"
                testId="kyc-case-open"
                component={Link}
                to={`/officer/cases/${encodeURIComponent(item.reviewId)}`}
                state={{ queue: location.search }}
                sx={{ whiteSpace: "nowrap" }}
              >
                {item.status === "ASSIGNED" ? "Review case" : "View case"}
              </Button>
            </TableCell>
            <TableCell data-desktop sx={{ ...monoSx, whiteSpace: "nowrap" }}>
              {item.reviewId}
            </TableCell>
          </TableRow>
        ))}
      </DataTable>
    </Stack>
  );
}

function OfficerTable({
  rows,
  error,
  retry,
  onSelectOfficer,
}: {
  rows?: OfficerActivity[];
  error?: unknown;
  retry?: () => void;
  onSelectOfficer?: (officer: OfficerActivity) => void;
}) {
  return (
    <DataTable
      testId="kyc-dashboard-officers"
      title="Officers activity"
      columns={[
        "Officer",
        { label: "Assigned", numeric: true },
        { label: "Approved", numeric: true },
        { label: "Rejected", numeric: true },
        ...(onSelectOfficer ? ["Action"] : []),
      ]}
      loading={!rows && !error}
      error={errorText(error)}
      onRetry={retry}
      retryLabel={m.retry}
      empty={rows && !rows.length ? "No officer activity to display." : undefined}
      emptyDescription="Check again after officers receive cases."
    >
      {rows?.map((officer) => (
        <TableRow key={officer.id} hover>
          <TableCell>{officer.name}</TableCell>
          <TableCell align="right">{officer.counts.ASSIGNED}</TableCell>
          <TableCell align="right">{officer.counts.APPROVED}</TableCell>
          <TableCell align="right">{officer.counts.REJECTED}</TableCell>
          {onSelectOfficer && (
            <TableCell sx={{ whiteSpace: "nowrap" }}>
              <Button
                data-testid="kyc-dashboard-officer-activity"
                size="small"
                onClick={() => onSelectOfficer(officer)}
              >
                View activity
              </Button>
            </TableCell>
          )}
        </TableRow>
      ))}
    </DataTable>
  );
}

export function Officers({ api }: { api: KycApi }) {
  const navigate = useNavigate();
  const load = useCallback((signal: AbortSignal) => api.dashboard(signal), [api]);
  const query = useQuery(load);
  return (
    <Stack gap={2.5}>
      <PageHeader
        title="Officers activity"
        subtitle="Assigned, approved, and rejected case counts over the last 7 calendar days (IST)."
      />
      <OfficerTable
        rows={query.data?.officers}
        error={query.error}
        retry={query.reload}
        onSelectOfficer={(officer) =>
          navigate(`/manager/report?officerId=${encodeURIComponent(officer.id)}`)
        }
      />
    </Stack>
  );
}

type StatusKey = keyof OfficerActivity["counts"];

const statusCardMeta: Record<
  StatusKey,
  {
    tone: "pending" | "info" | "success" | "failed";
    icon: JSX.Element;
    caption: string;
  }
> = {
  PENDING: {
    tone: "pending",
    icon: <HourglassEmptyOutlined fontSize="small" color="warning" />,
    caption: "View unassigned cases",
  },
  ASSIGNED: {
    tone: "info",
    icon: <AssignmentIndOutlined fontSize="small" color="info" />,
    caption: "View open cases",
  },
  APPROVED: {
    tone: "success",
    icon: <CheckCircleOutline fontSize="small" color="success" />,
    caption: "View approved report",
  },
  REJECTED: {
    tone: "failed",
    icon: <ErrorOutline fontSize="small" color="error" />,
    caption: "View rejected report",
  },
};

function CountCards({
  counts,
  onSelectStatus,
}: {
  counts?: OfficerActivity["counts"];
  onSelectStatus?: (status: StatusKey) => void;
}) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "repeat(2, minmax(0, 1fr))",
          lg: "repeat(4, minmax(0, 1fr))",
        },
        gap: { xs: 0.75, sm: 2 },
      }}
    >
      {(["PENDING", "ASSIGNED", "APPROVED", "REJECTED"] as const).map((status) => {
        const meta = statusCardMeta[status];
        const mobileInner = (
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            gap={0.5}
            sx={{ width: "100%", px: 1, py: 0.75 }}
          >
            <Typography variant="body2" color="text.secondary">
              {statuses[status]}
            </Typography>
            <Typography variant="body2" fontWeight={700} sx={tabularNumerals}>
              {counts?.[status] ?? "—"}
            </Typography>
          </Stack>
        );

        return (
          <Box key={status}>
            <Paper
              variant="outlined"
              sx={{
                display: { xs: "flex", sm: "none" },
                borderLeft: `3px solid var(--rd-fx-status-${meta.tone}-fg)`,
              }}
            >
              {onSelectStatus && counts ? (
                <CardActionArea onClick={() => onSelectStatus(status)}>
                  {mobileInner}
                </CardActionArea>
              ) : (
                mobileInner
              )}
            </Paper>
            <Box sx={{ display: { xs: "none", sm: "block" } }}>
              {counts ? (
                <StatCard
                  label={statuses[status]}
                  value={counts[status]}
                  tone={meta.tone}
                  icon={meta.icon}
                  compact
                  caption={onSelectStatus ? meta.caption : undefined}
                  onClick={onSelectStatus ? () => onSelectStatus(status) : undefined}
                />
              ) : (
                <StatCard
                  label={statuses[status]}
                  tone={meta.tone}
                  icon={meta.icon}
                  compact
                  loading
                />
              )}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

export function Dashboard({ api }: { api: KycApi }) {
  const navigate = useNavigate();
  const defaultRange = {
    submittedFrom: addDays(istToday(), -6),
    submittedTo: istToday(),
  };
  const [draftRange, setDraftRange] = useState(defaultRange);
  const [appliedRange, setAppliedRange] = useState(defaultRange);
  const [officerSearch, setOfficerSearch] = useState("");
  const maxTo = draftRange.submittedFrom
    ? [istToday(), addDays(draftRange.submittedFrom, 30)].sort()[0]!
    : istToday();
  const rangeValid =
    Boolean(draftRange.submittedFrom && draftRange.submittedTo) &&
    draftRange.submittedTo >= draftRange.submittedFrom &&
    draftRange.submittedTo <= maxTo;
  const rangeError = !rangeValid
    ? !draftRange.submittedFrom || !draftRange.submittedTo
      ? "Enter both dates."
      : draftRange.submittedTo < draftRange.submittedFrom
        ? "To must not be before From."
        : "Choose a range of up to 31 days ending today (IST) or earlier."
    : undefined;
  const load = useCallback(
    (signal: AbortSignal) => api.dashboard(signal, appliedRange),
    [api, appliedRange],
  );
  const query = useQuery(load);

  const visibleOfficers = query.data?.officers.filter((entry) =>
    officerSearch.trim()
      ? entry.name.toLowerCase().includes(officerSearch.trim().toLowerCase())
      : true,
  );

  function openWorklist(status: StatusKey) {
    if (status === "PENDING") {
      navigate("/manager/open?officer=unassigned");
    } else if (status === "ASSIGNED") {
      navigate("/manager/open?sort=status_asc");
    } else {
      navigate(`/manager/report?status=${status}`);
    }
  }

  function applyRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rangeValid) return;
    setAppliedRange({ ...draftRange });
  }

  return (
    <Stack gap={2.5}>
      <PageHeader
        title="Dashboard"
        subtitle={
          appliedRange.submittedFrom === defaultRange.submittedFrom &&
          appliedRange.submittedTo === defaultRange.submittedTo
            ? "Reviews submitted in the last 7 calendar days (IST)."
            : `Reviews submitted from ${appliedRange.submittedFrom} to ${appliedRange.submittedTo} (IST).`
        }
      />
      <FilterBar
        label="Filter dashboard"
        testId="kyc-dashboard-filters"
        form={{ onSubmit: applyRange, label: "Apply", disabled: !rangeValid }}
        hasActiveFilters={
          appliedRange.submittedFrom !== defaultRange.submittedFrom ||
          appliedRange.submittedTo !== defaultRange.submittedTo ||
          Boolean(officerSearch.trim())
        }
        onClear={() => {
          setOfficerSearch("");
          setDraftRange(defaultRange);
          setAppliedRange(defaultRange);
        }}
      >
        <TextField
          data-testid="kyc-dashboard-from"
          label="From (IST)"
          type="date"
          size="small"
          value={draftRange.submittedFrom}
          required
          InputLabelProps={{ shrink: true }}
          inputProps={{ max: istToday() }}
          onChange={(event) => {
            const from = event.target.value;
            const adjusted =
              draftRange.submittedTo && draftRange.submittedTo < from
                ? from
                : draftRange.submittedTo && draftRange.submittedTo > addDays(from, 30)
                  ? [addDays(from, 30), istToday()].sort()[0]!
                  : draftRange.submittedTo;
            setDraftRange({ submittedFrom: from, submittedTo: adjusted });
          }}
          sx={{ width: 148 }}
        />
        <TextField
          data-testid="kyc-dashboard-to"
          label="To (IST)"
          type="date"
          size="small"
          value={draftRange.submittedTo}
          required
          error={!!rangeError}
          InputLabelProps={{ shrink: true }}
          inputProps={{ min: draftRange.submittedFrom, max: maxTo }}
          onChange={(event) => setDraftRange({ ...draftRange, submittedTo: event.target.value })}
          sx={{ width: 148 }}
        />
        <TextField
          data-testid="kyc-dashboard-officer-search"
          label="Search officer"
          type="search"
          size="small"
          value={officerSearch}
          onChange={(event) => setOfficerSearch(event.target.value)}
          sx={{ width: { xs: "100%", sm: 200 } }}
        />
      </FilterBar>
      {rangeError && (
        <Typography variant="caption" color="error" role="alert">
          {rangeError}
        </Typography>
      )}
      {query.error ? (
        <RequestError error={query.error} retry={query.reload} />
      ) : (
        <>
          {query.data?.syncPending && (
            <Alert
              severity="info"
              action={
                <Button data-testid="kyc-dashboard-refresh" onClick={query.reload}>
                  Refresh
                </Button>
              }
            >
              {m.syncPending}
            </Alert>
          )}
          <CountCards counts={query.data?.counts} onSelectStatus={openWorklist} />
          <Stack gap={1}>
            <Typography component="h2" variant="h3">
              Officers activity
            </Typography>
            <OfficerTable
              rows={visibleOfficers}
              onSelectOfficer={(officer) =>
                navigate(
                  `/manager/report?officerId=${encodeURIComponent(officer.id)}&from=${appliedRange.submittedFrom}&to=${appliedRange.submittedTo}`,
                )
              }
            />
          </Stack>
        </>
      )}
    </Stack>
  );
}

function useOpenCasesParams() {
  const [params, setParams] = useSearchParams();
  const officer = params.get("officer") ?? "";
  const pages = (params.get("pages") ?? "").split(",").filter(Boolean);
  const rawSort = params.get("sort") ?? "submitted_desc";
  const sort: QueueSort = Object.hasOwn(sortOptions, rawSort)
    ? (rawSort as QueueSort)
    : "submitted_desc";
  function update(next: { officer?: string; pages?: string[]; sort?: QueueSort }) {
    const merged = { officer, pages, sort, ...next };
    const query = new URLSearchParams();
    if (merged.sort !== "submitted_desc") query.set("sort", merged.sort);
    if (merged.officer) query.set("officer", merged.officer);
    if (merged.pages.length) query.set("pages", merged.pages.join(","));
    setParams(query);
  }
  return { officer, pages, sort, update };
}

export function OpenCases({ api }: { api: KycApi }) {
  const filters = useOpenCasesParams();
  const { officer, pages, sort } = filters;
  const location = useLocation();
  const cursor = pages.at(-1);
  const unassigned = officer === "unassigned";
  const officerId = officer && !unassigned ? officer : undefined;
  const [reassignTarget, setReassignTarget] = useState<CaseSummary>();
  const officers = useQuery(api.officers);
  const load = useCallback(
    (signal: AbortSignal) => api.openCases({ cursor, officerId, unassigned, sort }, signal),
    [api, cursor, officerId, unassigned, sort],
  );
  const query = useQuery(load);
  const changeSort = (next: QueueSort) => filters.update({ sort: next, pages: [] });
  const { submittedDirection, statusDirection } = sortDirections(sort);
  const filtered = !!officer;

  return (
    <Stack gap={2.5}>
      <PageHeader title="Open cases" subtitle="Pending and assigned cases across all officers." />
      {query.data?.syncPending && (
        <Alert
          severity="info"
          action={
            <Button data-testid="kyc-open-retry" onClick={query.reload}>
              Refresh
            </Button>
          }
        >
          {m.syncPending}
        </Alert>
      )}
      <DataTable
        title="Open cases"
        testId="kyc-open-table"
        mobileCards
        showCompactToggle
        columns={[
          {
            label: "Submitted (IST)",
            mobileLabel: "Submitted",
            sortable: true,
            sortDirection: submittedDirection,
            onSort: () => changeSort(sort === "submitted_asc" ? "submitted_desc" : "submitted_asc"),
          },
          { label: "Agent mobile", mobileLabel: "Agent mobile" },
          {
            label: "Status",
            mobileLabel: "Status",
            sortable: true,
            sortDirection: statusDirection,
            onSort: () => changeSort(sort === "status_asc" ? "status_desc" : "status_asc"),
          },
          "Age",
          "Officer",
          "Action",
          "Case reference",
        ]}
        loading={!query.data && !query.error}
        error={errorText(query.error)}
        onRetry={query.reload}
        retryLabel={m.retry}
        filters={{
          label: "Filter open cases",
          testId: "kyc-open-cases-filters",
          hasActiveFilters: filtered,
          onClear: () => filters.update({ officer: "", pages: [] }),
          children: (
            <>
              <TextField
                data-testid="kyc-open-sort"
                select
                label="Sort"
                size="small"
                value={sort}
                onChange={(event) => changeSort(event.target.value as QueueSort)}
                sx={{ minWidth: 220 }}
              >
                {Object.entries(sortOptions).map(([value, label]) => (
                  <MenuItem
                    data-testid={`kyc-open-sort-option-${value.replaceAll("_", "-")}`}
                    key={value}
                    value={value}
                  >
                    {label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                data-testid="kyc-open-officer"
                select
                label="Officer"
                size="small"
                value={officer}
                onChange={(event) => filters.update({ officer: event.target.value, pages: [] })}
                sx={{ minWidth: 200 }}
              >
                <MenuItem data-testid="kyc-open-officer-all" value="">
                  All officers
                </MenuItem>
                <MenuItem data-testid="kyc-open-officer-unassigned" value="unassigned">
                  Unassigned
                </MenuItem>
                {officers.data?.map((person) => (
                  <MenuItem data-testid="kyc-open-officer-option" key={person.id} value={person.id}>
                    {person.name}
                  </MenuItem>
                ))}
              </TextField>
            </>
          ),
        }}
        pagination={
          query.data && (
            <PagePagination
              testId="kyc-open-pagination"
              cursor={{
                number: pages.length + 1,
                previous: () => filters.update({ pages: pages.slice(0, -1) }),
                next: (cursor) => filters.update({ pages: [...pages, cursor] }),
              }}
              nextCursor={query.data.nextCursor}
            />
          )
        }
        emptyDescription={
          filtered
            ? "Clear the officer filter to see more cases."
            : "Refresh to check for newly submitted cases."
        }
        emptyAction={
          filtered ? (
            <Button
              data-testid="kyc-open-clear-filters"
              size="small"
              variant="outlined"
              onClick={() => filters.update({ officer: "", pages: [] })}
            >
              Clear filters
            </Button>
          ) : (
            <Button
              data-testid="kyc-open-refresh"
              size="small"
              variant="outlined"
              onClick={query.reload}
            >
              Refresh cases
            </Button>
          )
        }
        empty={
          query.data && !query.data.items.length
            ? filtered
              ? m.noCases
              : "There are no open cases."
            : undefined
        }
      >
        {query.data?.items.map((item) => (
          <TableRow key={item.reviewId} hover>
            <TableCell data-wide sx={{ whiteSpace: "nowrap" }}>
              {dateTime(item.submittedAt)}
            </TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{item.agentMobile}</TableCell>
            <TableCell>
              <CaseBadge status={item.status} />
            </TableCell>
            <TableCell data-desktop sx={{ whiteSpace: "nowrap" }}>
              {caseAge(item.submittedAt)}
            </TableCell>
            <TableCell data-desktop sx={{ whiteSpace: "nowrap" }}>
              {item.officer?.name ?? "Unassigned"}
            </TableCell>
            <TableCell data-wide sx={{ whiteSpace: "nowrap" }}>
              <Stack direction="row" gap={0.5} flexWrap="nowrap" alignItems="center">
                <Button
                  data-testid="kyc-open-view-case"
                  size="small"
                  component={Link}
                  to={`/manager/cases/${encodeURIComponent(item.reviewId)}`}
                  state={{ open: location.search }}
                  sx={{ whiteSpace: "nowrap" }}
                >
                  View case
                </Button>
                <Button
                  data-testid="kyc-open-reassign"
                  size="small"
                  onClick={() => setReassignTarget(item)}
                  sx={{ whiteSpace: "nowrap" }}
                >
                  Reassign
                </Button>
              </Stack>
            </TableCell>
            <TableCell data-desktop sx={{ ...monoSx, whiteSpace: "nowrap" }}>
              {item.reviewId}
            </TableCell>
          </TableRow>
        ))}
      </DataTable>
      {reassignTarget && (
        <ReassignDialog
          detail={reassignTarget}
          api={api}
          close={() => setReassignTarget(undefined)}
          reload={() => {
            setReassignTarget(undefined);
            query.reload();
          }}
          saved={() => {
            setReassignTarget(undefined);
            query.reload();
          }}
        />
      )}
    </Stack>
  );
}
