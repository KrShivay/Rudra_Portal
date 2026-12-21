import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { shallowEqual, useDispatch, useSelector } from "react-redux";
import { Link as RouterLink, useLocation, useSearchParams } from "react-router-dom";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import {
  api,
  type createApiStore,
  type GetWalletStatementApiArg,
  type GetWalletStatementApiResponse,
} from "@rd/api-client";
import { FilterToggle, istRange, SortSelect, type SortDirection } from "@rd/history";
import { useMaskedWalletBalance } from "@rd/platform";
import {
  Box,
  Button,
  EmptyState,
  ErrorState,
  Link,
  MaskedBalance,
  PageHeader,
  Panel,
  Paper,
  SegmentedTabs,
  Skeleton,
  Stack,
  Typography,
  formatDate,
  formatDateTime,
  formatInr,
  tabularNumerals,
  useLanguage,
} from "@rd/ui";
import { dashboardMessages } from "./messages";
import { reportRangeError } from "./report-date-range";

type Range = { from: string; to: string };
type Entry = GetWalletStatementApiResponse["items"][number];
type Store = ReturnType<typeof createApiStore>;
type StatementSort = "date" | "amount";
type Ordering = { sort: StatementSort; direction: SortDirection };
type SortControls = Ordering & { onSort: (sort: StatementSort, direction: SortDirection) => void };
const sortOptions = [
  { field: "date", ascending: "Date, oldest first", descending: "Date, newest first" },
  { field: "amount", ascending: "Amount, low to high", descending: "Amount, high to low" },
] as const;
const statement = api.endpoints.getWalletStatement;

function getPresets() {
  const lastWeek = istRange("last7");
  const today = lastWeek.to;
  return {
    Today: { from: today, to: today },
    "Last 7 days": lastWeek,
    "This month": { from: today.slice(0, 8) + "01", to: today },
  };
}

type Preset = keyof ReturnType<typeof getPresets> | "Custom";

const hasSameDates = (a: Range, b: Range) => a.from === b.from && a.to === b.to;

function Filters({
  range,
  presets,
  preferredPreset,
  apply,
  children,
  expanded,
  filterId,
}: {
  range: Range;
  presets: ReturnType<typeof getPresets>;
  preferredPreset?: Preset;
  apply: (range: Range, preset: Preset) => void;
  children: ReactNode;
  expanded: boolean;
  filterId: string;
}) {
  const matchingPreset = (Object.keys(presets) as (keyof typeof presets)[]).find((name) =>
    hasSameDates(range, presets[name]),
  );
  const appliedPreset = preferredPreset ?? matchingPreset ?? "Custom";
  const [preset, setPreset] = useState<Preset>(appliedPreset);
  const [draft, setDraft] = useState(range);
  const [error, setError] = useState("");
  const { from, to } = range;

  useEffect(() => {
    setPreset(appliedPreset);
    setDraft({ from, to });
    setError("");
  }, [appliedPreset, from, to]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const message = reportRangeError(draft);
    setError(message);
    if (!message) apply(draft, "Custom");
  }

  return (
    <>
      {expanded && (
        <Panel title="Date range" dense>
          <Box id={filterId}>
            <Stack gap={1.5}>
              <Box sx={{ alignSelf: { sm: "start" }, minWidth: 0 }}>
                <SegmentedTabs
                  testId="statement-date-range"
                  revealOptions
                  label="Date range"
                  value={preset}
                  tabs={(["Today", "Last 7 days", "This month", "Custom"] as const).map((name) => ({
                    value: name,
                    label: name,
                    id: `statement-period-${name.replaceAll(" ", "-")}`,
                    panelId: "statement-period-content",
                  }))}
                  onChange={(value) => {
                    setPreset(value);
                    setDraft(range);
                    setError("");
                    if (value !== "Custom") apply(presets[value], value);
                  }}
                />
              </Box>
              {preset === "Custom" && (
                <Box component="form" autoComplete="off" onSubmit={submit} noValidate>
                  <Stack spacing={1.5}>
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns: {
                          xs: "minmax(0, 1fr)",
                          sm: "repeat(2, minmax(0, 1fr)) auto",
                        },
                        gap: 1.5,
                        alignItems: "center",
                      }}
                    >
                      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
                      <TextField
                        label="From date"
                        type="date"
                        required
                        InputLabelProps={{ shrink: true }}
                        value={draft.from}
                        error={Boolean(error)}
                        inputProps={{
                          "aria-describedby": error ? "statement-range-error" : undefined,
                        }}
                        onChange={(event) => setDraft({ ...draft, from: event.target.value })}
                      />
                      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
                      <TextField
                        label="To date"
                        type="date"
                        required
                        InputLabelProps={{ shrink: true }}
                        value={draft.to}
                        error={Boolean(error)}
                        inputProps={{
                          "aria-describedby": error ? "statement-range-error" : undefined,
                        }}
                        onChange={(event) => setDraft({ ...draft, to: event.target.value })}
                      />
                      <Button data-testid="statement-apply-dates" type="submit" variant="contained">
                        Apply dates
                      </Button>
                    </Box>
                    {error && (
                      <Typography
                        id="statement-range-error"
                        role="alert"
                        color="error.main"
                        variant="body2"
                      >
                        {error}
                      </Typography>
                    )}
                  </Stack>
                </Box>
              )}
            </Stack>
          </Box>
        </Panel>
      )}
      <Box
        id="statement-period-content"
        role={expanded ? "tabpanel" : "region"}
        aria-label={expanded ? undefined : "Statement results"}
        aria-labelledby={expanded ? `statement-period-${preset.replaceAll(" ", "-")}` : undefined}
      >
        <Stack spacing={2}>{children}</Stack>
      </Box>
    </>
  );
}

const figures = { ...tabularNumerals, whiteSpace: "nowrap" } as const;

function EntryAmount({ entry }: { entry: Entry }) {
  const credit = entry.direction === "credit";
  return (
    <Typography component="span" variant="body2" fontWeight={700} color="text.primary" sx={figures}>
      {credit ? "+" : "−"}
      {formatInr(entry.amount / 100)}
    </Typography>
  );
}

function statementTransactionHref(entry: Entry) {
  if (!entry.transactionReference) return null;
  const day = new Date(Date.parse(entry.at) + 330 * 60_000).toISOString().slice(0, 10);
  const params = new URLSearchParams({
    ...(entry.service ? { service: entry.service } : {}),
    period: "custom",
    from: day,
    to: day,
    search: entry.transactionReference,
    transactionId: entry.transactionReference,
  });
  return `/reports?${params}`;
}

const MASKED = "₹ ••••";

function StatementEntries({ items, sort, direction, onSort }: { items: Entry[] } & SortControls) {
  const { language } = useLanguage();
  const text = dashboardMessages[language];
  // One reveal for the whole column; re-masks on route change, lock, sign-out and after 30s.
  const balance = useMaskedWalletBalance({ skip: true });
  const balanceAfter = (entry: Entry) =>
    balance.revealed ? formatInr(entry.balanceAfter / 100) : MASKED;
  const toggle = (testId: string) => (
    <MaskedBalance
      revealed={balance.revealed}
      onToggle={balance.toggle}
      maskedText=""
      compact
      showLabel={text.showBalanceAfter}
      hideLabel={text.hideBalanceAfter}
      testId={testId}
    />
  );
  const sortHeader = (field: StatementSort, label: string, align: "left" | "right") => (
    <TableCell align={align} scope="col" sortDirection={sort === field ? direction : false}>
      <TableSortLabel
        active={sort === field}
        direction={sort === field ? direction : "asc"}
        onClick={() => onSort(field, sort === field && direction === "asc" ? "desc" : "asc")}
      >
        {label}
      </TableSortLabel>
    </TableCell>
  );
  return (
    <Panel title="Entries" dense>
      <Box sx={{ display: { xs: "none", md: "block" }, overflowX: "auto" }}>
        <Table aria-label="Statement entries" data-testid="statement-table" stickyHeader>
          <TableHead>
            <TableRow>
              {sortHeader("date", "Date and time", "left")}
              <TableCell>Narration</TableCell>
              {sortHeader("amount", "Amount", "right")}
              <TableCell align="right">
                <Stack direction="row" alignItems="center" justifyContent="flex-end" gap={0.5}>
                  {text.balanceAfter}
                  {toggle("statement-balance-after-table")}
                </Stack>
              </TableCell>
              <TableCell align="right">Details</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {items.map((entry) => {
              const href = statementTransactionHref(entry);
              return (
                <TableRow key={entry.id} data-testid={`statement-table-row-${entry.id}`} hover>
                  <TableCell>
                    <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
                  </TableCell>
                  <TableCell sx={{ overflowWrap: "anywhere" }}>{entry.narration}</TableCell>
                  <TableCell align="right">
                    <EntryAmount entry={entry} />
                  </TableCell>
                  <TableCell align="right" sx={figures}>
                    {balanceAfter(entry)}
                  </TableCell>
                  <TableCell align="right">
                    {href && (
                      <Link component={RouterLink} to={href} sx={{ overflowWrap: "anywhere" }}>
                        Open transaction
                      </Link>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Box>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="flex-end"
        gap={0.5}
        sx={{ display: { md: "none" }, mb: 1 }}
      >
        <Typography variant="body2" color="text.secondary">
          {text.balanceAfter}
        </Typography>
        {toggle("statement-balance-after-list")}
      </Stack>
      <Stack
        component="ul"
        aria-label="Statement entries"
        data-testid="statement-list"
        spacing={1.5}
        sx={{ display: { md: "none" }, p: 0, m: 0, listStyle: "none" }}
      >
        {items.map((entry) => {
          const href = statementTransactionHref(entry);
          return (
            <Paper
              key={entry.id}
              component="li"
              data-testid={`statement-list-row-${entry.id}`}
              variant="outlined"
              sx={{ p: 2 }}
            >
              <Stack spacing={0.5}>
                <Typography variant="body2" color="text.secondary">
                  <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
                </Typography>
                <Typography variant="body2" fontWeight={700} sx={{ overflowWrap: "anywhere" }}>
                  {entry.narration}
                </Typography>
                <Box sx={{ textAlign: "right" }}>
                  <EntryAmount entry={entry} />
                </Box>
                <Typography variant="body2" color="text.secondary" textAlign="right" sx={figures}>
                  {text.balanceAfter} {balanceAfter(entry)}
                </Typography>
                {href && (
                  <Link
                    component={RouterLink}
                    to={href}
                    variant="body2"
                    sx={{ alignSelf: "flex-start", overflowWrap: "anywhere" }}
                  >
                    Open transaction
                  </Link>
                )}
              </Stack>
            </Paper>
          );
        })}
      </Stack>
    </Panel>
  );
}

function SubscribePage({ args }: { args: GetWalletStatementApiArg }) {
  statement.useQuerySubscription(args);
  return null;
}

function StatementResults({ range, sort, direction, onSort }: { range: Range } & SortControls) {
  const [cursors, setCursors] = useState<string[]>([]);
  const dispatch = useDispatch<Store["dispatch"]>();
  const requests = useMemo(() => {
    const from = new Date(range.from + "T00:00:00+05:30").toISOString();
    const to = new Date(range.to + "T23:59:59.999+05:30").toISOString();
    const initial = { from, to, limit: 25, sort, direction };
    return [initial, ...cursors.map((cursor) => ({ ...initial, cursor }))];
  }, [range.from, range.to, cursors, sort, direction]);
  const selectors = useMemo(() => requests.map((args) => statement.select(args)), [requests]);
  const pages = useSelector(
    (state: ReturnType<Store["getState"]>) => selectors.map((select) => select(state)),
    shallowEqual,
  );

  const distinct = new Map<string, Entry>();
  let current = 0;
  for (const [index, page] of pages.entries()) {
    current = index;
    for (const entry of page.data?.items ?? []) distinct.set(entry.id, entry);
    // An SSE refetch can change the cursor. Only show pages on the current cursor chain.
    if (!page.data?.nextCursor || page.data.nextCursor !== cursors[index]) break;
  }
  const page = pages[current];
  const next = page.data?.nextCursor;
  const loading = page.isLoading || page.isUninitialized;
  const items = Array.from(distinct.values());

  return (
    <>
      {requests.map((args, index) => (
        <SubscribePage key={cursors[index - 1] ?? "first"} args={args} />
      ))}
      {items.length > 0 && (
        <StatementEntries items={items} sort={sort} direction={direction} onSort={onSort} />
      )}
      {page.isError && (
        <ErrorState
          title="Statement could not load"
          onRetry={() =>
            void dispatch(
              statement.initiate(requests[current], { forceRefetch: true, subscribe: false }),
            )
          }
        >
          {page.error && "status" in page.error && page.error.status === 503
            ? "The wallet service is temporarily unavailable. Try again shortly."
            : "Try again to load your statement."}
        </ErrorState>
      )}
      {loading && !items.length && (
        <Stack
          spacing={1.5}
          role="status"
          aria-label="Loading statement"
          data-testid="statement-loading"
        >
          <Skeleton sx={{ height: 64 }} />
          <Skeleton sx={{ height: 64 }} />
          <Skeleton sx={{ height: 64 }} />
        </Stack>
      )}
      {page.isSuccess && !items.length && (
        <Panel title="Entries" dense>
          <EmptyState title="No entries in this period" testId="statement-empty" />
        </Panel>
      )}
      {items.length > 0 && !page.isError && (
        <Box sx={{ textAlign: "center" }}>
          {loading || next ? (
            <Button
              data-testid="statement-more"
              variant="outlined"
              disabled={loading}
              onClick={() => {
                if (next) setCursors((previous) => [...previous.slice(0, current), next]);
              }}
            >
              {loading ? "Loading more…" : "Load more"}
            </Button>
          ) : (
            <Typography variant="body2" color="text.secondary" role="status">
              End of statement
            </Typography>
          )}
        </Box>
      )}
    </>
  );
}

export function Component() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const mobile = useMediaQuery(useTheme().breakpoints.down("md"));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterId = useId();
  const sort = params.get("sort") === "amount" ? "amount" : "date";
  const direction = params.get("direction") === "asc" ? "asc" : "desc";
  const presets = getPresets();
  const requested = { from: params.get("from") ?? "", to: params.get("to") ?? "" };
  const invalid = Boolean(reportRangeError(requested));
  const range = invalid ? presets["Last 7 days"] : requested;
  const { from, to } = range;

  useEffect(() => {
    if (invalid) {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.set("from", from);
          next.set("to", to);
          return next;
        },
        { replace: true },
      );
    }
  }, [invalid, from, to, setParams]);

  function onSort(sort: StatementSort, direction: SortDirection) {
    const next = new URLSearchParams(params);
    next.set("sort", sort);
    next.set("direction", direction);
    setParams(next, { state, preventScrollReset: true });
  }

  function apply(dates: Range, preset: Preset) {
    const next = new URLSearchParams(params);
    next.set("from", dates.from);
    next.set("to", dates.to);
    setParams(next, { state: { statementPreset: preset }, preventScrollReset: true });
  }

  const key = `${from}/${to}/${sort}/${direction}`;
  return (
    <Stack spacing={3} data-testid="statement-screen">
      <PageHeader title="Statement" description="Review wallet credits, debits and balances." />
      <Stack gap={1} alignItems="start">
        {mobile && (
          <Stack direction="row" gap={1} flexWrap="wrap">
            <FilterToggle
              expanded={filtersOpen}
              controls={filterId}
              onToggle={() => setFiltersOpen(!filtersOpen)}
            />
            <SortSelect options={sortOptions} sort={sort} direction={direction} onSort={onSort} />
          </Stack>
        )}
        <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
          <Typography variant="body2" color="text.secondary">
            {formatDate(`${from}T00:00:00+05:30`)}
            {from !== to && ` to ${formatDate(`${to}T00:00:00+05:30`)}`} (IST)
          </Typography>
          {(!hasSameDates(range, presets["Last 7 days"]) ||
            state?.statementPreset === "Custom") && (
            // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
            <Button size="small" onClick={() => apply(presets["Last 7 days"], "Last 7 days")}>
              Clear filters
            </Button>
          )}
        </Stack>
      </Stack>
      <Filters
        range={range}
        presets={presets}
        preferredPreset={state?.statementPreset}
        apply={apply}
        expanded={!mobile || filtersOpen}
        filterId={filterId}
      >
        <StatementResults
          key={key}
          range={range}
          sort={sort}
          direction={direction}
          onSort={onSort}
        />
      </Filters>
    </Stack>
  );
}
