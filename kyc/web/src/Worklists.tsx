import { useCallback, useState, type FormEvent } from "react";
import {
  Checkbox,
  FormControlLabel,
  MenuItem,
  TableCell,
  TableRow,
  TextField,
} from "@mui/material";
import { Alert, Box, Button, Stack, StatCard, Typography } from "@rd/ui";
import { messages as m, statuses } from "./messages";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import type { CaseSummary, KycApi, OfficerActivity, QueueSort } from "./api";
import { ReassignDialog } from "./CaseReview";
import { RequestError, useQuery } from "./forms";
import { CaseBadge, DataTable, caseAge, dateTime } from "./tables";

const sortOptions = {
  submitted_desc: "Newest first / youngest first",
  submitted_asc: "Oldest first / oldest age first",
  status_asc: "Status A–Z",
  status_desc: "Status Z–A",
} as const;
const referencePattern = /^[A-Za-z0-9_-]{1,64}$/;
const mobilePattern = /^[6-9][0-9]{9}$/;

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
  const cursor = pages.at(-1);
  const [search, setSearch] = useState(reference);
  const [mobileSearch, setMobileSearch] = useState(agentMobile);
  const searchValid = !search.trim() || referencePattern.test(search.trim());
  const mobileValid = !mobileSearch.trim() || mobilePattern.test(mobileSearch.trim());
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
        agentMobile: mobileSearch.trim(),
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
    <Stack gap={2}>
      <Typography component="h1" variant="h1">
        My queue
      </Typography>
      <Typography color="text.secondary">New cases are shared between officers in turn.</Typography>
      {counts.data && <CountCards counts={counts.data.counts} />}
      {!!counts.error && <RequestError error={counts.error} retry={counts.reload} />}
      {(query.data?.syncPending || counts.data?.syncPending) && (
        <Alert
          severity="info"
          action={
            <Button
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
        columns={["Case reference", "Agent mobile", "Submitted (IST)", "Age", "Status", "Action"]}
        sorting={{
          "Submitted (IST)": {
            direction: submittedDirection,
            change: () => changeSort(sort === "submitted_asc" ? "submitted_desc" : "submitted_asc"),
          },
          Age: {
            direction:
              submittedDirection === false ? false : submittedDirection === "asc" ? "desc" : "asc",
            change: () => changeSort(sort === "submitted_asc" ? "submitted_desc" : "submitted_asc"),
          },
          Status: {
            direction: statusDirection,
            change: () => changeSort(sort === "status_asc" ? "status_desc" : "status_asc"),
          },
        }}
        loading={!query.data && !query.error}
        error={query.error}
        retry={query.reload}
        toolbar={
          <Stack
            component="form"
            role="search"
            onSubmit={applySearch}
            autoComplete="off"
            direction="row"
            alignItems="start"
            flexWrap="wrap"
            gap={1.5}
          >
            <TextField
              select
              label="Sort"
              size="small"
              value={sort}
              onChange={(event) => changeSort(event.target.value as QueueSort)}
              sx={{ minWidth: 220 }}
            >
              {Object.entries(sortOptions).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Case reference"
              type="search"
              size="small"
              value={search}
              error={!searchValid}
              helperText={
                searchValid
                  ? "Full reference or its first characters."
                  : "Use letters, numbers, hyphens and underscores."
              }
              inputProps={{ maxLength: 64 }}
              onChange={(event) => setSearch(event.target.value)}
            />
            <TextField
              label="Agent mobile"
              type="search"
              size="small"
              value={mobileSearch}
              error={!mobileValid}
              helperText={
                mobileValid
                  ? "Full 10-digit mobile number."
                  : "Enter a 10-digit mobile starting with 6, 7, 8 or 9."
              }
              inputProps={{ inputMode: "numeric", pattern: "[6-9][0-9]{9}", maxLength: 10 }}
              onChange={(event) => setMobileSearch(event.target.value)}
            />
            <FormControlLabel
              control={
                <Checkbox
                  checked={actionable}
                  onChange={(event) =>
                    filters.update({ actionable: event.target.checked, pages: [] })
                  }
                />
              }
              label="Actionable cases only"
            />
            <Button type="submit" variant="contained" disabled={!searchValid || !mobileValid}>
              Search
            </Button>
            <Button onClick={clear} disabled={!filtered && !search && !mobileSearch}>
              Clear filters
            </Button>
          </Stack>
        }
        pagination={
          query.data &&
          (pages.length > 0 || query.data.nextCursor) && (
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ p: 1.5 }}>
              <Button
                onClick={() => filters.update({ pages: pages.slice(0, -1) })}
                disabled={!pages.length}
              >
                Previous page
              </Button>
              <Typography variant="body2">Page {pages.length + 1}</Typography>
              <Button
                onClick={() =>
                  query.data?.nextCursor &&
                  filters.update({ pages: [...pages, query.data.nextCursor] })
                }
                disabled={!query.data.nextCursor}
              >
                Next page
              </Button>
            </Stack>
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
          <TableRow key={item.reviewId}>
            <TableCell>{item.reviewId}</TableCell>
            <TableCell>{item.agentMobile}</TableCell>
            <TableCell>{dateTime(item.submittedAt)}</TableCell>
            <TableCell>{caseAge(item.submittedAt)}</TableCell>
            <TableCell>
              <CaseBadge status={item.status} />
            </TableCell>
            <TableCell>
              <Button
                size="small"
                component={Link}
                to={`/officer/cases/${encodeURIComponent(item.reviewId)}`}
                state={{ queue: location.search }}
              >
                {item.status === "ASSIGNED" ? "Review case" : "View case"}
              </Button>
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
}: {
  rows?: OfficerActivity[];
  error?: unknown;
  retry?: () => void;
}) {
  return (
    <DataTable
      title="Officers activity"
      columns={["Officer", "Assigned", "Approved", "Rejected"]}
      loading={!rows && !error}
      error={error}
      retry={retry}
      empty={rows && !rows.length ? "No officer activity to display." : undefined}
    >
      {rows?.map((officer) => (
        <TableRow key={officer.id}>
          <TableCell>{officer.name}</TableCell>
          <TableCell>{officer.counts.ASSIGNED}</TableCell>
          <TableCell>{officer.counts.APPROVED}</TableCell>
          <TableCell>{officer.counts.REJECTED}</TableCell>
        </TableRow>
      ))}
    </DataTable>
  );
}

export function Officers({ api }: { api: KycApi }) {
  const query = useQuery(api.dashboard);
  return (
    <Stack gap={2}>
      <Typography component="h1" variant="h1">
        Officers activity
      </Typography>
      <OfficerTable rows={query.data?.officers} error={query.error} retry={query.reload} />
    </Stack>
  );
}

function CountCards({ counts }: { counts?: OfficerActivity["counts"] }) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "minmax(0, 1fr)",
          sm: "repeat(2, minmax(0, 1fr))",
          lg: "repeat(4, minmax(0, 1fr))",
        },
        gap: 2,
      }}
    >
      {(["PENDING", "ASSIGNED", "APPROVED", "REJECTED"] as const).map((status) =>
        counts ? (
          <StatCard key={status} label={statuses[status]} value={counts[status]} />
        ) : (
          <StatCard key={status} label={statuses[status]} loading />
        ),
      )}
    </Box>
  );
}

export function Dashboard({ api }: { api: KycApi }) {
  const query = useQuery(api.dashboard);
  return (
    <Stack gap={2.5}>
      <Typography component="h1" variant="h1">
        Dashboard
      </Typography>
      <Typography color="text.secondary">
        Reviews submitted in the last 7 calendar days (IST).
      </Typography>
      {query.error ? (
        <RequestError error={query.error} retry={query.reload} />
      ) : (
        <>
          {query.data?.syncPending && (
            <Alert severity="info" action={<Button onClick={query.reload}>Refresh</Button>}>
              {m.syncPending}
            </Alert>
          )}
          <CountCards counts={query.data?.counts} />
          <Stack gap={1}>
            <Typography component="h2" variant="h3">
              Officers activity
            </Typography>
            <OfficerTable rows={query.data?.officers} />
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
    <Stack gap={2}>
      <Typography component="h1" variant="h1">
        Open cases
      </Typography>
      <Typography color="text.secondary">
        Pending and assigned cases across all officers.
      </Typography>
      {query.data?.syncPending && (
        <Alert severity="info" action={<Button onClick={query.reload}>Refresh</Button>}>
          {m.syncPending}
        </Alert>
      )}
      <DataTable
        title="Open cases"
        columns={[
          "Case reference",
          "Agent mobile",
          "Submitted (IST)",
          "Age",
          "Status",
          "Officer",
          "Action",
        ]}
        sorting={{
          "Submitted (IST)": {
            direction: submittedDirection,
            change: () => changeSort(sort === "submitted_asc" ? "submitted_desc" : "submitted_asc"),
          },
          Age: {
            direction:
              submittedDirection === false ? false : submittedDirection === "asc" ? "desc" : "asc",
            change: () => changeSort(sort === "submitted_asc" ? "submitted_desc" : "submitted_asc"),
          },
          Status: {
            direction: statusDirection,
            change: () => changeSort(sort === "status_asc" ? "status_desc" : "status_asc"),
          },
        }}
        loading={!query.data && !query.error}
        error={query.error}
        retry={query.reload}
        toolbar={
          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1.5}>
            <TextField
              select
              label="Sort"
              size="small"
              value={sort}
              onChange={(event) => changeSort(event.target.value as QueueSort)}
              sx={{ minWidth: 220 }}
            >
              {Object.entries(sortOptions).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Officer"
              size="small"
              value={officer}
              onChange={(event) => filters.update({ officer: event.target.value, pages: [] })}
              sx={{ minWidth: 220 }}
            >
              <MenuItem value="">All officers</MenuItem>
              <MenuItem value="unassigned">Unassigned</MenuItem>
              {officers.data?.map((person) => (
                <MenuItem key={person.id} value={person.id}>
                  {person.name}
                </MenuItem>
              ))}
            </TextField>
            <Button onClick={() => filters.update({ officer: "", pages: [] })} disabled={!filtered}>
              Clear filters
            </Button>
          </Stack>
        }
        pagination={
          query.data &&
          (pages.length > 0 || query.data.nextCursor) && (
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ p: 1.5 }}>
              <Button
                onClick={() => filters.update({ pages: pages.slice(0, -1) })}
                disabled={!pages.length}
              >
                Previous page
              </Button>
              <Typography variant="body2">Page {pages.length + 1}</Typography>
              <Button
                onClick={() =>
                  query.data?.nextCursor &&
                  filters.update({ pages: [...pages, query.data.nextCursor] })
                }
                disabled={!query.data.nextCursor}
              >
                Next page
              </Button>
            </Stack>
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
          <TableRow key={item.reviewId}>
            <TableCell>{item.reviewId}</TableCell>
            <TableCell>{item.agentMobile}</TableCell>
            <TableCell>{dateTime(item.submittedAt)}</TableCell>
            <TableCell>{caseAge(item.submittedAt)}</TableCell>
            <TableCell>
              <CaseBadge status={item.status} />
            </TableCell>
            <TableCell>{item.officer?.name ?? "Unassigned"}</TableCell>
            <TableCell>
              <Stack direction="row" gap={1}>
                <Button
                  size="small"
                  component={Link}
                  to={`/manager/cases/${encodeURIComponent(item.reviewId)}`}
                  state={{ open: location.search }}
                >
                  View case
                </Button>
                <Button size="small" variant="outlined" onClick={() => setReassignTarget(item)}>
                  Reassign
                </Button>
              </Stack>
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
