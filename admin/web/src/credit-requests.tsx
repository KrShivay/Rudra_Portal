import { useEffect, useRef, useState, type FormEvent } from "react";
import { TableCell, TableRow, TextField, Tooltip } from "@mui/material";
import {
  Alert,
  Amount,
  Box,
  Button,
  KeyValueList,
  PageHeader,
  Panel,
  Stack,
  StatusBadge,
  Typography,
  formatInr,
  monoSx,
  tabularNumerals,
} from "@rd/ui";
import { useLocation, useNavigate } from "react-router-dom";
import { AdminTable, CopyableId, StatusFilters } from "./AdminTable";
import {
  api,
  useGetV1CreditRequestsByIdQuery,
  useGetV1CreditRequestsQuery,
  type GetV1CreditRequestsApiArg,
  type GetV1CreditRequestsByIdApiResponse as CreditRequest,
  type PostV1CreditRequestsByIdDecisionApiArg,
} from "./api/generated-api";
import { ActionDialog, field, QueryError } from "./forms";
import { messages as m } from "./messages";
import { useAdminDispatch } from "./store";
import { SlipPreview } from "./credit-slip";

type Filters = Omit<GetV1CreditRequestsApiArg, "cursor">;
type Decision = PostV1CreditRequestsByIdDecisionApiArg["body"];
type Reason = Extract<Decision, { decision: "reject" }>["reasonCode"];
const reasons = Object.keys(m.rejectionReasons) as Reason[];
const istOffset = 330 * 60_000;
const dayMs = 86_400_000;
const istDateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const money = (paise: number) => formatInr(paise / 100);
const dateTime = (value: string) => istDateTime.format(new Date(value));
const decisionButtonSx = { minHeight: 40, borderRadius: "var(--rd-fx-radius-pill)" };

function defaultFilters(): Filters {
  const now = Date.now() + istOffset;
  return {
    from: new Date(now - 6 * dayMs).toISOString().slice(0, 10),
    to: new Date(now).toISOString().slice(0, 10),
  };
}

const stateBadges = {
  pending: { label: m.states.pending, status: "pending" },
  success: { label: m.states.success, status: "success" },
  failed: { label: m.states.failed, status: "failed" },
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
  { value: "pending", label: m.states.pending },
  { value: "success", label: m.states.success },
  { value: "failed", label: m.states.failed },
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
  role,
  adminApiUrl,
}: {
  role: "manager" | "officer" | "support";
  adminApiUrl: string;
}) {
  const [filters, setFilters] = useState(defaultFilters);
  const [invalidDates, setInvalidDates] = useState(false);
  const [cursors, setCursors] = useState<{ cursor: string; previousCount: number }[]>([]);
  const navigate = useNavigate();
  const location = useLocation();
  // History state keeps the request ID out of the page URL.
  const selected: string | undefined = location.state?.requestId;
  const fromList = Boolean(location.state?.fromList);
  const query = useGetV1CreditRequestsQuery(
    { ...filters, cursor: cursors.at(-1)?.cursor },
    { skip: !!selected && !fromList },
  );
  const page = query.currentData;
  const offset = cursors.reduce((count, entry) => count + entry.previousCount, 0);
  const lastOpener = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!selected) {
      lastOpener.current?.focus();
      lastOpener.current = null;
    }
  }, [selected]);

  function open(id: string) {
    navigate(".", { state: { requestId: id, fromList: true } });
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

  return (
    <>
      <Box hidden={!!selected}>
        <Stack spacing={2}>
          <PageHeader title={m.creditRequests} />
          <AdminTable
            title={m.creditRequests}
            columns={[
              m.agent,
              { label: m.amount, numeric: true },
              m.mode,
              m.utr,
              m.requestId,
              m.depositDate,
              m.state,
              m.decisionStatus,
            ]}
            query={query}
            loading={query.isFetching && !page}
            empty={page?.items.length === 0 ? m.noCreditRequests : undefined}
            toolbar={
              <>
                <Stack
                  component="form"
                  autoComplete="off"
                  onSubmit={search}
                  gap={1}
                  sx={{ minWidth: 0 }}
                >
                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    flexWrap="wrap"
                    gap={1}
                    alignItems={{ sm: "center" }}
                  >
                    <TextField
                      id="credit-agent-search"
                      name="agent"
                      size="small"
                      label={m.agentSearch}
                      inputProps={{ maxLength: 120 }}
                    />
                    <Stack
                      component="div"
                      role="group"
                      aria-label={m.creationDateRange}
                      direction={{ xs: "column", sm: "row" }}
                      gap={1}
                    >
                      <TextField
                        id="credit-date-from"
                        name="from"
                        label={m.dateFrom}
                        size="small"
                        type="date"
                        defaultValue={filters.from}
                        required
                        error={invalidDates}
                        InputLabelProps={{ shrink: true }}
                        sx={{ flex: 1, minWidth: 0 }}
                      />
                      <TextField
                        id="credit-date-to"
                        name="to"
                        label={m.dateTo}
                        size="small"
                        type="date"
                        defaultValue={filters.to}
                        required
                        error={invalidDates}
                        InputLabelProps={{ shrink: true }}
                        sx={{ flex: 1, minWidth: 0 }}
                      />
                    </Stack>
                    <Button
                      type="submit"
                      variant="outlined"
                      sx={{ alignSelf: { xs: "start", sm: "center" } }}
                    >
                      {m.search}
                    </Button>
                  </Stack>
                  {invalidDates && (
                    <Typography role="alert" color="error">
                      {m.dateWindow}
                    </Typography>
                  )}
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
            }
            pagination={
              (!!page?.items.length || cursors.length > 0) && (
                <Stack
                  direction="row"
                  flexWrap="wrap"
                  alignItems="center"
                  justifyContent="flex-end"
                  gap={1}
                  sx={{ px: 2, py: 0.5, borderTop: 1, borderColor: "divider", ...tabularNumerals }}
                >
                  <Typography variant="body2" color="text.secondary" aria-live="polite">
                    {page?.items.length ? `${offset + 1}–${offset + page.items.length}` : undefined}
                  </Typography>
                  <Button
                    disabled={!cursors.length || query.isFetching}
                    onClick={() => setCursors(cursors.slice(0, -1))}
                  >
                    {m.previous}
                  </Button>
                  <Button
                    disabled={!page?.nextCursor || query.isFetching}
                    onClick={() => {
                      if (page?.nextCursor)
                        setCursors([
                          ...cursors,
                          { cursor: page.nextCursor, previousCount: page.items.length },
                        ]);
                    }}
                  >
                    {m.next}
                  </Button>
                </Stack>
              )
            }
          >
            {page?.items.map((row) => {
              const display = requestDisplay(row);
              return (
                <TableRow
                  key={row.id}
                  hover
                  onClick={(event) => {
                    if (!(event.target instanceof Element && event.target.closest("button"))) {
                      lastOpener.current = event.currentTarget.querySelector("th button");
                      open(row.id);
                    }
                  }}
                  sx={{ cursor: "pointer" }}
                >
                  <TableCell component="th" scope="row">
                    <Stack direction="row" alignItems="center" gap={0.75} sx={{ maxWidth: 210 }}>
                      <Tooltip title={row.agent.name}>
                        <Button
                          size="small"
                          sx={{ p: 0, minWidth: 0 }}
                          onClick={(event) => {
                            lastOpener.current = event.currentTarget;
                            open(row.id);
                          }}
                        >
                          <Typography component="span" variant="inherit" noWrap>
                            {row.agent.name}
                          </Typography>
                        </Button>
                      </Tooltip>
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {row.agent.mobileMasked}
                      </Typography>
                    </Stack>
                  </TableCell>
                  <TableCell align="right">
                    <Amount value={row.amount / 100} />
                  </TableCell>
                  <TableCell>{m.modes[row.mode]}</TableCell>
                  <TableCell>
                    {row.utr ? (
                      <CopyableId value={row.utr} label={m.utr} maxWidth="12ch" />
                    ) : (
                      m.none
                    )}
                  </TableCell>
                  <TableCell>
                    <CopyableId value={row.id} label={m.requestId} maxWidth="9ch" />
                  </TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{row.depositDate}</TableCell>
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
                </TableRow>
              );
            })}
          </AdminTable>
        </Stack>
      </Box>
      {selected && (
        <RequestDetail
          key={selected}
          id={selected}
          canDecide={role === "manager"}
          adminApiUrl={adminApiUrl}
          close={() => (fromList ? navigate(-1) : navigate(".", { replace: true, state: null }))}
          refreshList={fromList ? query.refetch : undefined}
        />
      )}
    </>
  );
}

function RequestDetail({
  id,
  canDecide,
  adminApiUrl,
  close,
  refreshList,
}: {
  id: string;
  canDecide: boolean;
  adminApiUrl: string;
  close: () => void;
  refreshList?: () => unknown;
}) {
  const dispatch = useAdminDispatch();
  const args = { id };
  const { data: cached } = api.endpoints.getV1CreditRequestsById.useQueryState(args);
  const queued = cached?.decisionStatus === "queued";
  const [timedOut, setTimedOut] = useState(false);
  const detail = useGetV1CreditRequestsByIdQuery(args, {
    pollingInterval: queued && !timedOut ? 2_000 : 0,
    refetchOnMountOrArgChange: true,
  });
  const row = detail.currentData;
  const [decision, setDecision] = useState<Decision["decision"]>();
  const sawQueue = useRef(false);

  useEffect(() => {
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
    }
  }, [queued, row?.decisionStatus, refreshList]);

  async function submit(body: Decision) {
    try {
      const result = await dispatch(
        api.endpoints.postV1CreditRequestsByIdDecision.initiate({ id, body }, { track: false }),
      ).unwrap();
      dispatch(api.util.updateQueryData("getV1CreditRequestsById", { id }, () => result));
      setDecision(undefined);
      void refreshList?.();
    } catch (error) {
      void detail.refetch();
      throw error;
    }
  }

  const heading = useRef<HTMLDivElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  const decisionAlerts = (
    <>
      {row?.decisionStatus === "conflict" && <Alert severity="warning">{m.conflict}</Alert>}
      {queued && timedOut && (
        <Alert
          severity="info"
          action={<Button onClick={() => void detail.refetch()}>{m.retry}</Button>}
        >
          {m.pollingTimeout}
        </Alert>
      )}
    </>
  );
  const actionable = row?.state === "pending" && row.decisionStatus === "none" && !detail.isError;

  return (
    <Stack component="section" aria-label={m.requestDetail} spacing={2}>
      <Box ref={heading} tabIndex={-1}>
        <PageHeader
          title={m.requestDetail}
          actions={
            <Button
              variant="outlined"
              onClick={close}
              sx={{ ...decisionButtonSx, alignSelf: "start" }}
            >
              Back to credit requests
            </Button>
          }
        />
      </Box>
      {detail.isLoading && <Typography role="status">{m.loading}</Typography>}
      {detail.isError && <QueryError error={detail.error} retry={detail.refetch} />}
      {row && (
        <Box
          sx={{
            display: "grid",
            gap: 2,
            alignItems: "start",
            gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 3fr) minmax(0, 2fr)" },
          }}
        >
          <Panel title="Request facts">
            <RequestFields row={row} />
          </Panel>
          <Stack spacing={2} sx={{ minWidth: 0 }}>
            <Panel title={m.slip}>
              {row.hasSlip ? (
                <SlipPreview
                  id={id}
                  pdf={row.slipContentType === "application/pdf"}
                  adminApiUrl={adminApiUrl}
                />
              ) : (
                <Typography color="text.secondary">No deposit slip attached.</Typography>
              )}
            </Panel>
            {canDecide ? (
              <Panel title="Decision">
                <Stack spacing={1}>
                  {decisionAlerts}
                  {actionable ? (
                    <Stack direction="row" flexWrap="wrap" gap={1}>
                      <Button
                        variant="contained"
                        sx={decisionButtonSx}
                        onClick={() => setDecision("approve")}
                      >
                        {m.approve}
                      </Button>
                      <Button
                        variant="outlined"
                        color="error"
                        sx={decisionButtonSx}
                        onClick={() => setDecision("reject")}
                      >
                        {m.reject}
                      </Button>
                    </Stack>
                  ) : (
                    <Typography color="text.secondary">No decision actions available.</Typography>
                  )}
                </Stack>
              </Panel>
            ) : (
              decisionAlerts
            )}
          </Stack>
          {decision && (
            <DecisionDialog
              key={decision}
              decision={decision}
              row={row}
              close={() => setDecision(undefined)}
              submit={submit}
            />
          )}
        </Box>
      )}
    </Stack>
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
        <Stack
          direction="row"
          gap={1}
          alignItems="center"
          justifyContent="space-between"
          width="100%"
        >
          <Typography variant="caption" color="text.secondary">
            {m.amount}
          </Typography>
          {display.badge}
        </Stack>
        <Typography
          component="div"
          sx={{ fontSize: "var(--rd-fx-type-numeric)", lineHeight: 1.25 }}
        >
          <Amount value={row.amount / 100} variant="hero" />
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {row.agent.name} · {row.agent.mobileMasked}
        </Typography>
      </Stack>
      <KeyValueList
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
          { label: m.depositDate, value: row.depositDate },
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
            name="reasonCode"
            select
            SelectProps={{ native: true }}
            label={m.reason}
            defaultValue=""
            required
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
            name="note"
            label={m.note}
            multiline
            inputProps={{ maxLength: 200 }}
            error={fields.includes("note")}
          />
        </>
      )}
    </ActionDialog>
  );
}
