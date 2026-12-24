import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { supportHref } from "./transaction-links";
import { useState } from "react";
import {
  Drawer,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
} from "@mui/material";
import { useGetRefundQuery, useListRefundsQuery, type ListRefundsApiArg } from "@rd/api-client";
import { useSession } from "@rd/platform";
import {
  Box,
  Button,
  EmptyState,
  ErrorState,
  KeyValueList,
  PageHeader,
  Panel,
  Paper,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
  formatInr,
  formatDateTime,
  tabularNumerals,
} from "@rd/ui";
import { useDashboardReportFilters } from "./RefundsPageFilters";
import { services } from "./service-labels";

const statuses = {
  pending: "Refund pending",
  refunded: "Refunded",
  reversed: "Reversed",
  released: "Hold released",
} satisfies Record<NonNullable<ListRefundsApiArg["status"]>, string>;
// The refund API covers the Core transaction services.
const serviceCodes = (Object.keys(services) as (keyof typeof services)[]).filter(
  (code): code is Exclude<keyof typeof services, "upi" | "pg" | "insurance" | "cms" | "network"> =>
    code !== "upi" && code !== "pg" && code !== "insurance" && code !== "cms" && code !== "network",
);
const statusCodes = Object.keys(statuses) as (keyof typeof statuses)[];
const periods = ["last7", "today", "custom"] as const;

function RefundStatus({ status }: { status: keyof typeof statuses }) {
  return (
    <StatusBadge
      status={status === "released" || status === "refunded" ? "success" : status}
      label={statuses[status]}
    />
  );
}

function RefundDrawer({ id, close }: { id: string; close: () => void }) {
  const query = useGetRefundQuery({ id }, { refetchOnMountOrArgChange: true });
  const item = query.currentData;
  return (
    <Drawer
      anchor="right"
      open
      onClose={close}
      PaperProps={{
        id: "refund-details",
        "data-testid": "refund-details",
        role: "dialog",
        "aria-modal": true,
        "aria-labelledby": "refund-title",
        sx: { width: { xs: "100%", sm: 480 }, maxWidth: "100%" },
      }}
    >
      <Stack spacing={2} sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography id="refund-title" component="h2" variant="h6">
            Refund details
          </Typography>
          <Button size="small" testId="refund-details-close" onClick={close} autoFocus>
            Close
          </Button>
        </Stack>
        {query.isError ? (
          <ErrorState title="Refund details unavailable" onRetry={query.refetch} />
        ) : item ? (
          <>
            <RefundStatus status={item.status} />
            <Typography variant="body2">
              {item.status === "released"
                ? "Held funds are available again; no refund was credited."
                : item.status === "pending"
                  ? "Wallet credit is not yet confirmed."
                  : "Funds credited to your wallet."}
            </Typography>
            <KeyValueList
              rows={[
                { label: "Service", value: services[item.service] },
                {
                  label: item.status === "released" ? "Released amount" : "Refund amount",
                  value: formatInr(item.amount / 100),
                },
                { label: "Reason", value: item.reason },
                {
                  label: "Refund reference",
                  value: item.refundReference ?? "—",
                  copyText: item.refundReference ?? undefined,
                },
                {
                  label:
                    item.status === "released" ? "Hold released (IST)" : "Credited to wallet (IST)",
                  value: item.creditedAt ? formatDateTime(item.creditedAt) : "—",
                },
              ]}
            />
            <Panel title="Original transaction" dense>
              <KeyValueList
                rows={[
                  {
                    label: "Transaction ID",
                    value: item.originalTransaction.id,
                    copyText: item.originalTransaction.id,
                  },
                  { label: "Amount", value: formatInr(item.originalTransaction.amount / 100) },
                  {
                    label: "Status",
                    value: <StatusBadge status={item.originalTransaction.state} />,
                  },
                  {
                    label: "Date (IST)",
                    value: formatDateTime(item.originalTransaction.createdAt),
                  },
                ]}
              />
              <Button
                data-testid="refunds-transaction"
                component={RouterLink}
                to={`/reports?${new URLSearchParams({
                  service: item.service,
                  period: "custom",
                  from: new Date(Date.parse(item.originalTransaction.createdAt) + 330 * 60_000)
                    .toISOString()
                    .slice(0, 10),
                  to: new Date(Date.parse(item.originalTransaction.createdAt) + 330 * 60_000)
                    .toISOString()
                    .slice(0, 10),
                  search: item.originalTransaction.id,
                  transactionId: item.originalTransaction.id,
                  refundId: item.id,
                })}`}
              >
                Open transaction
              </Button>
            </Panel>
            <Button
              data-testid="refunds-support"
              component={RouterLink}
              to={supportHref(item.id, item.service)}
            >
              Get help with this transaction
            </Button>
          </>
        ) : (
          <Box role="status" aria-label="Loading refund details">
            <Skeleton sx={{ height: 150 }} />
          </Box>
        )}
      </Stack>
    </Drawer>
  );
}

function RefundResults({ filters }: { filters: ListRefundsApiArg }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const [params, setParams] = useSearchParams();
  const selected = params.get("refundId");
  function setSelected(id?: string) {
    const next = new URLSearchParams(params);
    if (id) next.set("refundId", id);
    else next.delete("refundId");
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const query = useListRefundsQuery(
    { ...filters, cursor: cursors.at(-1) },
    { refetchOnMountOrArgChange: true },
  );
  if (query.isError) return <ErrorState title="Refunds unavailable" onRetry={query.refetch} />;
  const page = query.currentData;
  if (!page)
    return (
      <Box role="status" aria-label="Loading refunds">
        <Skeleton sx={{ height: 180 }} />
      </Box>
    );

  return (
    <Paper variant="outlined" sx={{ p: { xs: 0.5, sm: 1.5 } }}>
      {page.items.length ? (
        <TableContainer sx={{ maxHeight: { md: "60vh" } }}>
          <Table size="small" stickyHeader aria-label="Refunds" data-testid="refunds-list">
            <TableHead>
              <TableRow>
                <TableCell>Service</TableCell>
                <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
                  Requested (IST)
                </TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Amount</TableCell>
                <TableCell align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {page.items.map((item) => (
                <TableRow
                  key={item.id}
                  hover
                  data-testid={`refunds-row-${item.id}`}
                  data-status={item.status}
                  sx={{ height: 44 }}
                >
                  <TableCell component="th" scope="row">
                    {services[item.service]}
                    <Typography
                      component="time"
                      dateTime={item.requestedAt}
                      variant="caption"
                      sx={{ display: { xs: "block", sm: "none" }, color: "text.secondary" }}
                    >
                      {formatDateTime(item.requestedAt)}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
                    <time dateTime={item.requestedAt}>{formatDateTime(item.requestedAt)}</time>
                  </TableCell>
                  <TableCell>
                    <RefundStatus status={item.status} />
                  </TableCell>
                  <TableCell align="right" sx={tabularNumerals}>
                    {formatInr(item.amount / 100)}
                  </TableCell>
                  <TableCell align="right">
                    <Button
                      size="small"
                      aria-haspopup="dialog"
                      testId={`refunds-details-${item.id}`}
                      aria-label={`Details for refund ${item.id}`}
                      onClick={() => setSelected(item.id)}
                    >
                      Details
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
        <EmptyState title="No refunds in this date range">
          Try a different date range or remove a filter.
        </EmptyState>
      )}
      {(cursors.length > 0 || page.nextCursor) && (
        <Stack
          component="nav"
          aria-label="Refund pagination"
          direction="row"
          justifyContent="end"
          alignItems="center"
          spacing={1}
          sx={{ pt: 1 }}
        >
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <Button
            size="small"
            disabled={!cursors.length}
            onClick={() => setCursors(cursors.slice(0, -1))}
          >
            Previous
          </Button>
          <Typography variant="body2" aria-live="polite">
            Page {cursors.length + 1}
          </Typography>
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <Button
            size="small"
            disabled={!page.nextCursor}
            onClick={() => {
              if (page.nextCursor) setCursors([...cursors, page.nextCursor]);
            }}
          >
            Next
          </Button>
        </Stack>
      )}
      {selected && <RefundDrawer id={selected} close={() => setSelected(undefined)} />}
    </Paper>
  );
}

export function Component() {
  const session = useSession();
  const { params, update, range, dates, panel } = useDashboardReportFilters("refunds", periods);
  const enabled = serviceCodes.filter(
    (code) =>
      session.status === "active" &&
      session.agent.entitlements.some(
        ({ serviceCode, enabled }) => enabled && serviceCode === code,
      ),
  );
  const service = enabled.find((code) => code === params.get("service"));
  const status = statusCodes.find((code) => code === params.get("status"));
  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <PageHeader title="Refunds" />
      {session.status === "active" && (
        <>
          <Panel title="Filters" dense>
            <Stack spacing={1.5}>
              {dates}
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
                <TextField
                  id="refund-service"
                  size="small"
                  select
                  label="Service"
                  value={service ?? ""}
                  sx={{ minWidth: 165 }}
                  onChange={(event) => update({ service: event.target.value || null })}
                >
                  {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
                  <MenuItem value="">All services</MenuItem>
                  {enabled.map((code) => (
                    // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
                    <MenuItem key={code} value={code}>
                      {services[code]}
                    </MenuItem>
                  ))}
                </TextField>
                {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
                <TextField
                  id="refund-status"
                  size="small"
                  select
                  label="Status"
                  value={status ?? ""}
                  sx={{ minWidth: 165 }}
                  onChange={(event) => update({ status: event.target.value || null })}
                >
                  {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
                  <MenuItem value="">All statuses</MenuItem>
                  {statusCodes.map((code) => (
                    // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
                    <MenuItem key={code} value={code}>
                      {statuses[code]}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Stack>
          </Panel>
          <Box {...panel}>
            {range && (
              <RefundResults
                key={`${range.from}/${range.to}/${service ?? ""}/${status ?? ""}`}
                filters={{ ...range, service, status }}
              />
            )}
          </Box>
        </>
      )}
    </Stack>
  );
}
