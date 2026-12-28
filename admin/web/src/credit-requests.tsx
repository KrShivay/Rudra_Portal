import { useEffect, useRef, useState, type FormEvent } from "react";
import CheckCircleOutline from "@mui/icons-material/CheckCircleOutline";
import ErrorOutline from "@mui/icons-material/ErrorOutline";
import HourglassEmptyOutlined from "@mui/icons-material/HourglassEmptyOutlined";
import PaymentsOutlined from "@mui/icons-material/PaymentsOutlined";
import { Skeleton, TableCell, TableRow, TextField, Tooltip } from "@mui/material";
import {
  Alert,
  Amount,
  Box,
  Button,
  CopyableId,
  DataTable,
  DetailDrawer,
  KeyValueList,
  PageHeader,
  PagePagination,
  Panel,
  Stack,
  StatCard,
  StatusBadge,
  StatusFilters,
  Typography,
  formatDate,
  formatInr,
  monoSx,
  statusLabel,
} from "@rd/ui";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  api,
  useGetAdminCreditV1RequestsByIdQuery,
  useGetAdminCreditV1RequestsQuery,
  type GetAdminCreditV1RequestsApiArg,
  type GetAdminCreditV1RequestsByIdApiResponse as CreditRequest,
  type PostAdminCreditV1RequestsByIdDecisionApiArg,
} from "./api/generated-api";
import { SlipPreview } from "./credit-slip";
import { ActionDialog, field, formatIstDateTime, QueryError } from "./forms";
import { describeError, messages as m } from "./messages";
import { showOutcome } from "./outcome";
import { savedLocationRows } from "./saved-location";
import { useAdminDispatch } from "./store";

type Filters = Omit<GetAdminCreditV1RequestsApiArg, "cursor">;
type Decision = PostAdminCreditV1RequestsByIdDecisionApiArg["body"];
type Reason = Extract<Decision, { decision: "reject" }>["reasonCode"];
const reasons = Object.keys(m.rejectionReasons) as Reason[];
const istOffset = 330 * 60_000;
const dayMs = 86_400_000;
const money = (paise: number) => formatInr(paise / 100);
const dateTime = formatIstDateTime;
const decisionButtonSx = { borderRadius: "var(--rd-fx-radius-pill)" };

function defaultFilters(): Filters {
  const now = Date.now() + istOffset;
  return {
    from: new Date(now - 6 * dayMs).toISOString().slice(0, 10),
    to: new Date(now).toISOString().slice(0, 10),
  };
}

const stateBadges = {
  pending: { label: statusLabel("pending"), status: "pending" },
  success: { label: m.states.success, status: "success" },
  failed: { label: statusLabel("failed"), status: "failed" },
  rejected: { label: m.rejected, status: "failed" },
  cancelled: { label: m.cancelledByAgent, status: "neutral" },
} as const;

function requestDisplay({ state, reason, decisionStatus }: CreditRequest) {
  const rejection = reasons.find((code) => code === reason?.code);
  let displayState: keyof typeof stateBadges = state;
  if (state === "failed") {
    if (reason?.code === "CANCELLED") displayState = "cancelled";
    else if (rejection) displayState = "rejected";
  }
  return {
    badge: <StatusBadge {...stateBadges[displayState]} />,
    reason: rejection ? m.rejectionReasons[rejection] : reason?.code,
    decision: displayState === "cancelled" ? m.noDecision : m.decisions[decisionStatus],
    showListReason: displayState === "failed" || displayState === "rejected",
  };
}

const stateFilters = [
  { value: "pending", label: statusLabel("pending") },
  { value: "success", label: m.states.success },
  { value: "failed", label: statusLabel("failed") },
] as const;
const decisionBadges = {
  none: "neutral",
  queued: "pending",
  applied: "success",
  conflict: "failed",
} as const;

function DecisionStatus({ row }: { row: CreditRequest }) {
  const { decision } = requestDisplay(row);
  return decision === m.noDecision ? (
    decision
  ) : (
    <StatusBadge status={decisionBadges[row.decisionStatus]} label={decision} />
  );
}

export function CreditRequests({
  canDecide,
  adminApiUrl,
}: {
  canDecide: boolean;
  adminApiUrl: string;
}) {
  const [filters, setFilters] = useState(defaultFilters);
  const [invalidDates, setInvalidDates] = useState(false);
  const [cursors, setCursors] = useState<{ cursor: string; previousCount: number }[]>([]);
  const [formKey, setFormKey] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryRequestId = searchParams.get("requestId") ?? undefined;
  // History state or ?requestId= deep link opens the detail drawer without leaving the queue.
  const selected: string | undefined = queryRequestId ?? location.state?.requestId;
  const fromList = Boolean(location.state?.fromList);
  const query = useGetAdminCreditV1RequestsQuery({ ...filters, cursor: cursors.at(-1)?.cursor });
  const page = query.currentData;
  const items = page?.items ?? [];
  const offset = cursors.reduce((count, entry) => count + entry.previousCount, 0);
  const lastOpener = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!selected) {
      lastOpener.current?.focus();
      lastOpener.current = null;
    }
  }, [selected]);

  function open(id: string, replace = false) {
    navigate(".", { replace, state: { requestId: id, fromList: true } });
  }

  function closeDrawer() {
    if (queryRequestId) {
      navigate(location.pathname, { replace: true, state: null });
    } else if (fromList) {
      navigate(-1);
    } else {
      navigate(".", { replace: true, state: null });
    }
  }

  function toggleStateFilter(target: "pending" | "success" | "failed") {
    setCursors([]);
    setFilters((prev) => ({
      ...prev,
      state: prev.state === target ? undefined : target,
    }));
  }

  function clearFilters() {
    setCursors([]);
    setInvalidDates(false);
    setFilters(defaultFilters());
    setFormKey((k) => k + 1);
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = field(data, "from");
    const to = field(data, "to");
    const days = (Date.parse(to) - Date.parse(from)) / dayMs;
    const invalid = !Number.isFinite(days) || days < 0 || days >= 31;
    setInvalidDates(invalid);
    if (invalid) return;
    setCursors([]);
    setFilters({
      from,
      to,
      state: filters.state,
      agent: field(data, "agent").trim() || undefined,
    });
  }

  const pendingItems = items.filter((item) => item.state === "pending");
  const pendingPaise = pendingItems.reduce((sum, item) => sum + item.amount, 0);
  const approvedCount = items.filter((item) => item.state === "success").length;
  const failedCount = items.filter((item) => item.state === "failed").length;
  const kpiLoading = query.isFetching && !page;

  const selectedIndex = selected ? items.findIndex((item) => item.id === selected) : -1;
  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex >= 0 && selectedIndex < items.length - 1;
  const hasActiveFilters = Boolean(filters.agent || filters.state);

  return (
    <>
      <Stack spacing={2.5} data-testid="admin-credit-requests-screen">
        <PageHeader
          title={m.creditRequests}
          subtitle="Review agent deposit requests, reconcile UTRs, and record approval decisions."
        />

        <Box
          aria-label="Credit request summary"
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "repeat(2, minmax(0, 1fr))",
              md: "repeat(4, minmax(0, 1fr))",
            },
            gap: 1.5,
          }}
        >
          {kpiLoading ? (
            <>
              <StatCard label="Pending" loading compact tone="pending" />
              <StatCard label="Pending total" loading compact tone="info" />
              <StatCard label="Approved" loading compact tone="success" />
              <StatCard label="Failed / Rejected" loading compact tone="failed" />
            </>
          ) : (
            <>
              <StatCard
                label="Pending"
                value={pendingItems.length}
                caption="Click to filter pending"
                tone="pending"
                compact
                icon={<HourglassEmptyOutlined fontSize="small" color="warning" />}
                active={filters.state === "pending"}
                onClick={() => toggleStateFilter("pending")}
              />
              <StatCard
                label="Pending total"
                amount={pendingPaise / 100}
                caption="In current view"
                tone="info"
                compact
                icon={<PaymentsOutlined fontSize="small" color="info" />}
                active={filters.state === "pending"}
                onClick={() => toggleStateFilter("pending")}
              />
              <StatCard
                label="Approved"
                value={approvedCount}
                caption="Click to filter approved"
                tone="success"
                compact
                icon={<CheckCircleOutline fontSize="small" color="success" />}
                active={filters.state === "success"}
                onClick={() => toggleStateFilter("success")}
              />
              <StatCard
                label="Failed / Rejected"
                value={failedCount}
                caption="Click to filter failed"
                tone="failed"
                compact
                icon={<ErrorOutline fontSize="small" color="error" />}
                active={filters.state === "failed"}
                onClick={() => toggleStateFilter("failed")}
              />
            </>
          )}
        </Box>

        <DataTable
          title={m.creditRequests}
          testId="admin-credit-requests-table"
          columns={[
            { label: m.submittedAt, mobileLabel: m.submittedAt },
            { label: m.amount, numeric: true },
            m.agent,
            { label: m.state, mobileLabel: m.state },
            { label: m.decisionStatus, mobileLabel: m.decisionStatus },
            `${m.mode} / ${m.depositDate}`,
            m.utr,
            m.requestId,
          ]}
          mobileCards
          showCompactToggle
          loading={query.isFetching && !page}
          error={query.isError ? describeError(query.error).text : undefined}
          onRetry={() => void query.refetch()}
          retryLabel={m.retry}
          empty={page?.items.length === 0 ? m.noCreditRequests : undefined}
          emptyDescription="Try another agent, status or date range."
          emptyAction={
            hasActiveFilters ? (
              <Button
                data-testid="admin-credit-clear-filters"
                size="small"
                variant="outlined"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            ) : undefined
          }
          filters={{
            label: "Filter credit requests",
            testId: "credit-requests-filters",
            hasActiveFilters,
            onClear: clearFilters,
            form: { onSubmit: search, label: m.search, key: formKey },
            children: (
              <>
                <TextField
                  data-testid="admin-credit-agent-field"
                  id="credit-agent-search"
                  name="agent"
                  size="small"
                  label={m.agentSearch}
                  defaultValue={filters.agent ?? ""}
                  inputProps={{ maxLength: 120, "data-testid": "admin-credit-agent-search" }}
                  sx={{ minWidth: { sm: 200 } }}
                />
                <Stack
                  component="div"
                  role="group"
                  aria-label={m.creationDateRange}
                  direction={{ xs: "column", sm: "row" }}
                  gap={1}
                >
                  <TextField
                    data-testid="admin-credit-from-field"
                    id="credit-date-from"
                    name="from"
                    label={m.dateFrom}
                    size="small"
                    type="date"
                    defaultValue={filters.from}
                    required
                    error={invalidDates}
                    InputLabelProps={{ shrink: true }}
                    inputProps={{ "data-testid": "admin-credit-date-from" }}
                    sx={{ flex: 1, minWidth: 0 }}
                  />
                  <TextField
                    data-testid="admin-credit-to-field"
                    id="credit-date-to"
                    name="to"
                    label={m.dateTo}
                    size="small"
                    type="date"
                    defaultValue={filters.to}
                    required
                    error={invalidDates}
                    InputLabelProps={{ shrink: true }}
                    inputProps={{ "data-testid": "admin-credit-date-to" }}
                    sx={{ flex: 1, minWidth: 0 }}
                  />
                </Stack>
                <StatusFilters
                  all={m.allStates}
                  options={stateFilters}
                  value={filters.state ?? ""}
                  onChange={(state) => {
                    setCursors([]);
                    setFilters({ ...filters, state: state || undefined });
                  }}
                />
              </>
            ),
          }}
          toolbar={
            invalidDates && (
              <Typography role="alert" variant="caption" color="error">
                {m.dateWindow}
              </Typography>
            )
          }
          pagination={
            (!!page?.items.length || cursors.length > 0) && (
              <PagePagination
                testId="admin-credit-requests-pagination"
                page={cursors.length + 1}
                hasMore={!query.isFetching && !!page?.nextCursor}
                range={page?.items.length ? `${offset + 1}–${offset + page.items.length}` : ""}
                onPageChange={(next) => {
                  if (next <= cursors.length) setCursors(cursors.slice(0, -1));
                  else if (page?.nextCursor)
                    setCursors([
                      ...cursors,
                      { cursor: page.nextCursor, previousCount: page.items.length },
                    ]);
                }}
              />
            )
          }
        >
          {items.map((row) => {
            const display = requestDisplay(row);
            return (
              <TableRow
                key={row.id}
                hover
                selected={row.id === selected}
                onClick={(event) => {
                  if (!(event.target instanceof Element && event.target.closest("button"))) {
                    lastOpener.current = event.currentTarget.querySelector("th button");
                    open(row.id);
                  }
                }}
                sx={{ cursor: "pointer" }}
              >
                <TableCell sx={{ whiteSpace: "nowrap" }}>{dateTime(row.createdAt)}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                  <Amount value={row.amount / 100} />
                </TableCell>
                <TableCell component="th" scope="row" data-wide>
                  <Stack spacing={0.25} sx={{ maxWidth: 180, minWidth: 0 }}>
                    <Tooltip title={row.agent.name}>
                      <Button
                        size="small"
                        testId={`admin-credit-request-open-${row.id}`}
                        sx={{ p: 0, minWidth: 0, maxWidth: "100%", justifyContent: "flex-start" }}
                        onClick={(event) => {
                          lastOpener.current = event.currentTarget;
                          open(row.id);
                        }}
                      >
                        <Typography
                          component="span"
                          variant="inherit"
                          sx={{
                            whiteSpace: { xs: "normal", sm: "nowrap" },
                            overflowWrap: "anywhere",
                            textAlign: "start",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {row.agent.name}
                          <Box component="span" sx={{ display: { xs: "inline", sm: "none" } }}>
                            {" · View request"}
                          </Box>
                        </Typography>
                      </Button>
                    </Tooltip>
                    <Typography variant="caption" color="text.secondary" noWrap>
                      {row.agent.mobileMasked}
                    </Typography>
                  </Stack>
                </TableCell>
                <TableCell>
                  {display.badge}
                  {display.showListReason && display.reason && (
                    <Typography
                      component="div"
                      variant="caption"
                      color="text.secondary"
                      sx={{ mt: 0.25, maxWidth: 140, overflowWrap: "anywhere" }}
                    >
                      {display.reason}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  <DecisionStatus row={row} />
                </TableCell>
                <TableCell data-desktop>
                  <Stack spacing={0.25}>
                    <Typography variant="body2" noWrap>
                      {m.modes[row.mode]}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap>
                      {formatDate(row.depositDate)}
                    </Typography>
                  </Stack>
                </TableCell>
                <TableCell data-desktop>
                  {row.utr ? <CopyableId value={row.utr} label={m.utr} maxWidth="12ch" /> : m.none}
                </TableCell>
                <TableCell data-desktop>
                  <CopyableId value={row.id} label={m.requestId} maxWidth="9ch" />
                </TableCell>
              </TableRow>
            );
          })}
        </DataTable>
      </Stack>

      <RequestDetailDrawer
        id={selected}
        canDecide={canDecide}
        adminApiUrl={adminApiUrl}
        close={closeDrawer}
        onPrev={hasPrev ? () => open(items[selectedIndex - 1].id, true) : undefined}
        onNext={hasNext ? () => open(items[selectedIndex + 1].id, true) : undefined}
        hasPrev={hasPrev}
        hasNext={hasNext}
        refreshList={query.refetch}
      />
    </>
  );
}

function RequestDetailDrawer({
  id,
  canDecide,
  adminApiUrl,
  close,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  refreshList,
}: {
  id?: string;
  canDecide: boolean;
  adminApiUrl: string;
  close: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev: boolean;
  hasNext: boolean;
  refreshList?: () => unknown;
}) {
  const dispatch = useAdminDispatch();
  const args = { id: id ?? "" };
  const { data: cached } = api.endpoints.getAdminCreditV1RequestsById.useQueryState(args, {
    skip: !id,
  });
  const queued = cached?.decisionStatus === "queued";
  const [timedOut, setTimedOut] = useState(false);
  const detail = useGetAdminCreditV1RequestsByIdQuery(args, {
    skip: !id,
    pollingInterval: queued && !timedOut ? 2_000 : 0,
    refetchOnMountOrArgChange: true,
  });
  const row = id ? detail.currentData : undefined;
  const [decision, setDecision] = useState<Decision["decision"]>();
  const sawQueue = useRef(false);

  useEffect(() => {
    setDecision(undefined);
    setTimedOut(false);
    sawQueue.current = false;
  }, [id]);

  useEffect(() => {
    if (!id) return;
    if (queued) {
      sawQueue.current = true;
      const timeout = window.setTimeout(() => setTimedOut(true), 30_000);
      return () => window.clearTimeout(timeout);
    }
    if (
      sawQueue.current &&
      (row?.decisionStatus === "applied" || row?.decisionStatus === "conflict")
    ) {
      sawQueue.current = false;
      void refreshList?.();
      if (row.decisionStatus === "conflict") {
        showOutcome({
          severity: "error",
          title: "Decision conflict",
          message: m.conflict,
        });
      } else {
        showOutcome({
          severity: "success",
          title: row.state === "success" ? "Credit request approved" : "Credit request rejected",
          message:
            row.state === "success"
              ? "The credit request was approved."
              : "The credit request was rejected.",
        });
      }
    }
  }, [id, queued, row?.decisionStatus, row?.state, refreshList]);

  async function submit(body: Decision) {
    if (!id) return;
    try {
      const result = await dispatch(
        api.endpoints.postAdminCreditV1RequestsByIdDecision.initiate(
          { id, body },
          { track: false },
        ),
      ).unwrap();
      dispatch(api.util.updateQueryData("getAdminCreditV1RequestsById", { id }, () => result));
      setDecision(undefined);
      void refreshList?.();
      if (result.decisionStatus === "queued") {
        showOutcome({
          severity: "pending",
          title: "Decision queued",
          message: "The decision has been queued and is awaiting Core confirmation.",
        });
      } else if (result.decisionStatus === "applied") {
        showOutcome({
          severity: "success",
          title: result.state === "success" ? "Credit request approved" : "Credit request rejected",
          message:
            result.state === "success"
              ? "The credit request was approved."
              : "The credit request was rejected.",
        });
      }
    } catch (error) {
      void detail.refetch();
      throw error;
    }
  }

  const decisionAlerts = (
    <>
      {row?.decisionStatus === "conflict" && <Alert severity="warning">{m.conflict}</Alert>}
      {queued && timedOut && (
        <Alert
          severity="info"
          action={
            <Button data-testid="admin-credit-detail-retry" onClick={() => void detail.refetch()}>
              {m.retry}
            </Button>
          }
        >
          {m.pollingTimeout}
        </Alert>
      )}
    </>
  );
  const actionable = row?.state === "pending" && row.decisionStatus === "none" && !detail.isError;
  const display = row ? requestDisplay(row) : undefined;
  const deepLink = id
    ? `${window.location.origin}/credit/requests?requestId=${encodeURIComponent(id)}`
    : undefined;

  return (
    <>
      <DetailDrawer
        open={Boolean(id)}
        onClose={close}
        title={m.requestDetail}
        subtitle={row ? `${row.agent.name} · ${row.agent.mobileMasked}` : undefined}
        status={display?.badge}
        loading={Boolean(id) && detail.isFetching && !row}
        onPrev={onPrev}
        onNext={onNext}
        hasPrev={hasPrev}
        hasNext={hasNext}
        prevLabel="Previous credit request"
        nextLabel="Next credit request"
        deepLinkHref={deepLink}
        deepLinkLabel="Open credit request link"
        copyLinkText={deepLink}
        copyLinkLabel="Copy request link"
        footer={
          <Stack
            direction="row"
            flexWrap="wrap"
            alignItems="center"
            justifyContent="space-between"
            gap={1}
          >
            <Button
              variant="outlined"
              testId="admin-credit-request-close"
              onClick={close}
              sx={decisionButtonSx}
            >
              {m.close}
            </Button>
            {canDecide && row && (
              <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
                {actionable ? (
                  <>
                    <Button
                      variant="outlined"
                      color="error"
                      testId="admin-credit-request-reject"
                      sx={decisionButtonSx}
                      onClick={() => setDecision("reject")}
                    >
                      {m.reject}
                    </Button>
                    <Button
                      variant="contained"
                      testId="admin-credit-request-approve"
                      sx={decisionButtonSx}
                      onClick={() => setDecision("approve")}
                    >
                      {m.approve}
                    </Button>
                  </>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    No decision actions available.
                  </Typography>
                )}
              </Stack>
            )}
          </Stack>
        }
      >
        {detail.isLoading && (
          <Stack
            role="status"
            aria-label={m.loading}
            spacing={2}
            data-testid="admin-credit-request-detail-loading"
          >
            <Skeleton variant="rounded" animation={false} height={112} />
            <Skeleton variant="rounded" animation={false} height={180} />
          </Stack>
        )}
        {detail.isError && (
          <QueryError
            testId="admin-credit-request-detail-error"
            error={detail.error}
            retry={detail.refetch}
          />
        )}
        {row && (
          <Stack spacing={2} data-testid="admin-credit-request-detail">
            {decisionAlerts}
            <RequestFields row={row} />
            <Panel title={m.slip}>
              {row.hasSlip && id ? (
                <SlipPreview
                  id={id}
                  pdf={row.slipContentType === "application/pdf"}
                  adminApiUrl={adminApiUrl}
                />
              ) : (
                <Typography color="text.secondary">No deposit slip attached.</Typography>
              )}
            </Panel>
          </Stack>
        )}
      </DetailDrawer>

      {row && decision && (
        <DecisionDialog
          key={decision}
          decision={decision}
          row={row}
          close={() => setDecision(undefined)}
          submit={submit}
        />
      )}
    </>
  );
}

function RequestFields({ row }: { row: CreditRequest }) {
  const display = requestDisplay(row);
  return (
    <Stack gap={2}>
      <Stack
        gap={0.5}
        alignItems="start"
        sx={{
          p: 2,
          border: "1px solid var(--rd-fx-border)",
          borderRadius: "var(--rd-fx-radius-tile)",
          bgcolor: "var(--rd-fx-surface-raised)",
          overflowWrap: "anywhere",
        }}
      >
        <Typography variant="caption" color="text.secondary">
          {m.amount}
        </Typography>
        <Typography
          component="div"
          sx={{ fontSize: "var(--rd-fx-type-numeric)", lineHeight: 1.25 }}
        >
          <Amount value={row.amount / 100} variant="hero" />
        </Typography>
      </Stack>
      <KeyValueList
        layout="grid"
        rows={[
          {
            label: m.requestId,
            value: (
              <Box component="span" sx={monoSx}>
                {row.id}
              </Box>
            ),
            copyText: row.id,
          },
          {
            label: m.bankAccounts,
            value: `${row.account.bankName} · ••••${row.account.accountLast4}`,
          },
          { label: m.mode, value: m.modes[row.mode] },
          {
            label: m.utr,
            value: row.utr ? (
              <Box component="span" sx={monoSx}>
                {row.utr}
              </Box>
            ) : (
              m.none
            ),
            copyText: row.utr ?? undefined,
          },
          { label: m.depositDate, value: formatDate(row.depositDate) },
          { label: m.branch, value: row.branch ?? m.none },
          { label: m.remarks, value: row.remarks ?? m.none },
          { label: m.slip, value: row.hasSlip ? m.yes : m.no },
          { label: m.reason, value: display.reason ?? m.none },
          {
            label: m.decisionStatus,
            value: (
              <Box component="span" aria-live="polite">
                <DecisionStatus row={row} />
              </Box>
            ),
          },
          { label: m.decidedBy, value: row.decidedBy ?? m.none },
          { label: m.submittedAt, value: dateTime(row.createdAt) },
          { label: m.updatedAt, value: dateTime(row.updatedAt) },
          { label: m.decidedAt, value: row.decidedAt ? dateTime(row.decidedAt) : m.none },
          ...savedLocationRows(row.geo, m),
        ]}
      />
    </Stack>
  );
}

function DecisionDialog({
  row,
  decision,
  close,
  submit,
}: {
  row: CreditRequest;
  decision: Decision["decision"];
  close: () => void;
  submit: (body: Decision) => Promise<void>;
}) {
  const [missingReason, setMissingReason] = useState(false);
  if (decision === "approve") {
    return (
      <ActionDialog
        testId="admin-credit-approve-dialog"
        title={m.approveQuestion(money(row.amount), row.agent.name)}
        label={m.approve}
        close={close}
        submit={() => submit({ decision: "approve" })}
      >
        {() => (
          <KeyValueList
            rows={[
              {
                label: m.utr,
                value: row.utr ? (
                  <Box component="span" sx={monoSx}>
                    {row.utr}
                  </Box>
                ) : (
                  m.none
                ),
              },
            ]}
          />
        )}
      </ActionDialog>
    );
  }
  return (
    <ActionDialog
      testId="admin-credit-reject-dialog"
      title={m.rejectRequest}
      label={m.reject}
      close={close}
      validate={false}
      submit={async (data) => {
        const reasonCode = reasons.find((item) => item === field(data, "reasonCode"));
        if (!reasonCode) {
          setMissingReason(true);
          return;
        }
        await submit({
          decision: "reject",
          reasonCode,
          note: field(data, "note").trim() || undefined,
        });
      }}
    >
      {(fields) => (
        <>
          <KeyValueList
            rows={[
              { label: m.agent, value: row.agent.name },
              { label: m.amount, value: <Amount value={row.amount / 100} /> },
            ]}
          />
          <TextField
            data-testid="admin-credit-reject-reason-field"
            name="reasonCode"
            select
            SelectProps={{ native: true }}
            label={m.reason}
            defaultValue=""
            required
            inputProps={{ "data-testid": "admin-credit-reject-reason" }}
            onChange={() => setMissingReason(false)}
            error={missingReason || fields.includes("reasonCode")}
            helperText={missingReason || fields.includes("reasonCode") ? m.chooseReason : undefined}
          >
            <option value="" disabled />
            {reasons.map((code) => (
              <option key={code} value={code}>
                {m.rejectionReasons[code]}
              </option>
            ))}
          </TextField>
          <TextField
            data-testid="admin-credit-reject-note-field"
            name="note"
            label={m.note}
            multiline
            inputProps={{ maxLength: 200, "data-testid": "admin-credit-reject-note" }}
            error={fields.includes("note")}
            helperText={fields.includes("note") ? m.invalidField : undefined}
          />
        </>
      )}
    </ActionDialog>
  );
}
