import { Link as RouterLink } from "react-router-dom";
import { TransactionDetails } from "./TransactionDetails";
import { transactionHref } from "./transaction-links";
import { useState } from "react";
import {
  ButtonBase,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material";
import { useListReportQuery, type GetHomeApiResponse } from "@rd/api-client";
import { InvoiceDialog, type ReportRow } from "@rd/history";
import {
  Amount,
  Box,
  Button,
  CopyButton,
  EmptyState,
  ServiceIcon,
  Skeleton,
  Stack,
  StatusPill,
  Typography,
  monoSx,
  tabularNumerals,
} from "@rd/ui";
import { serviceIcons } from "./service-icons";
import { services } from "./service-labels";

type Item = GetHomeApiResponse["recentTransactions"][number];
type Invoice = { item: Item; reportRow?: ReportRow };
const time = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Kolkata",
});

// The report projection supplies the identifier for the matching row. Home shows only its suffix.
function maskedNumber(value?: string | null) {
  if (!value) return undefined;
  if (/^[•*xX]+[ -]*[0-9]{0,4}$/.test(value)) return value;
  return value.length > 4 ? `•••• ${value.slice(-4)}` : "••••";
}

function RecentRow({
  item,
  onInvoice,
  onDetails,
  compact,
}: {
  item: Item;
  onInvoice: (invoice: Invoice) => void;
  onDetails: (id: string) => void;
  compact?: boolean;
}) {
  const day = new Date(Date.parse(item.createdAt) + 330 * 60_000).toISOString().slice(0, 10);
  const report = useListReportQuery({ service: item.service, from: day, to: day, limit: 10 });
  const reportRow = report.currentData?.items.find(({ id }) => id === item.id);
  const number = report.isError
    ? undefined
    : maskedNumber(
        reportRow?.number ??
          reportRow?.account ??
          reportRow?.accountNumber ??
          reportRow?.customerMobile,
      );

  const transactionTime = (
    <time dateTime={item.createdAt}>{time.format(new Date(item.createdAt))}</time>
  );
  const service = services[item.service];
  const icon = (
    <Box
      component={compact ? "span" : "div"}
      sx={{
        width: compact ? 36 : 32,
        height: compact ? 36 : 32,
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        borderRadius: "var(--rd-fx-radius-control)",
        bgcolor: "var(--rd-fx-brand-soft)",
        color: "var(--rd-fx-brand-text)",
      }}
    >
      <ServiceIcon name={serviceIcons[item.service]} />
    </Box>
  );
  const openInvoice = () => onInvoice({ item, reportRow });

  if (compact) {
    return (
      <Box component="li" sx={{ "& + &": { borderTop: "1px solid var(--rd-fx-border)" } }}>
        <ButtonBase
          type="button"
          aria-haspopup="dialog"
          onClick={openInvoice}
          sx={{
            width: "100%",
            display: "flex",
            gap: 1,
            justifyContent: "flex-start",
            textAlign: "start",
            px: 0.5,
            py: 1,
            color: "var(--rd-fx-foreground)",
            "&:hover": { bgcolor: "var(--rd-fx-surface-raised)" },
            "&.Mui-focusVisible": {
              outline: "2px solid var(--rd-fx-brand-text)",
              outlineOffset: -2,
            },
          }}
        >
          {icon}
          <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
            <Typography component="span" variant="body2" fontWeight={600} display="block" noWrap>
              {service}
            </Typography>
            <Typography
              component="span"
              variant="caption"
              color="var(--rd-fx-muted)"
              display="block"
              noWrap
            >
              {number ??
                (report.isFetching
                  ? "Loading customer details…"
                  : "Customer details unavailable")}{" "}
              · {transactionTime}
            </Typography>
          </Box>
          <Stack
            component="span"
            alignItems="flex-end"
            gap={0.25}
            sx={{ fontSize: "var(--rd-fx-type-body)" }}
          >
            <Amount value={item.amount / 100} />
            <StatusPill status={item.state} />
          </Stack>
        </ButtonBase>
        <Stack direction="row" gap={1}>
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <Button size="small" onClick={() => onDetails(item.id)}>
            Details
          </Button>
          {report.isError && (
            // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
            <Button size="small" onClick={report.refetch}>
              Retry customer details
            </Button>
          )}
          {transactionHref(item.id, item.service) && (
            // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
            <Button
              size="small"
              component={RouterLink}
              to={transactionHref(item.id, item.service)!}
            >
              Open transaction
            </Button>
          )}
        </Stack>
      </Box>
    );
  }

  return (
    <TableRow hover role="row">
      <TableCell role="cell" sx={{ whiteSpace: "nowrap", color: "text.secondary" }}>
        {transactionTime}
      </TableCell>
      <TableCell role="cell">
        <Stack direction="row" alignItems="center" gap={0.75}>
          {icon}
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" fontWeight={600}>
              {service}
            </Typography>
            {report.isFetching && !report.currentData ? (
              <Box role="status" aria-label="Loading customer or account number">
                <Skeleton sx={{ width: 64, height: 16 }} />
              </Box>
            ) : report.isError ? (
              <Stack>
                <Typography variant="caption">Customer details unavailable</Typography>
                {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
                <Button size="small" onClick={report.refetch}>
                  Retry customer details
                </Button>
              </Stack>
            ) : (
              number && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ overflowWrap: "anywhere" }}
                >
                  {number}
                </Typography>
              )
            )}
          </Box>
        </Stack>
      </TableCell>
      {/* One line per row: the ID truncates (full value in title and Copy), actions never wrap. */}
      <TableCell role="cell" sx={{ maxWidth: 200 }}>
        <Stack direction="row" alignItems="center" gap={0.25}>
          <Box
            component="span"
            title={item.id}
            sx={{
              ...monoSx,
              minWidth: 0,
              fontSize: "var(--rd-fx-type-caption)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {item.id}
          </Box>
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <CopyButton text={item.id} label="Copy transaction ID" />
        </Stack>
      </TableCell>
      <TableCell role="cell" align="right" sx={{ whiteSpace: "nowrap" }}>
        <Amount value={item.amount / 100} />
      </TableCell>
      <TableCell role="cell">
        <StatusPill status={item.state} />
      </TableCell>
      <TableCell role="cell" align="right" sx={{ whiteSpace: "nowrap" }}>
        <Button data-testid="home-recent-details" size="small" onClick={() => onDetails(item.id)}>
          Details
        </Button>
        {transactionHref(item.id, item.service) && (
          <Button
            data-testid="home-recent-open"
            size="small"
            component={RouterLink}
            to={transactionHref(item.id, item.service)!}
          >
            Open transaction
          </Button>
        )}
        <Button data-testid="home-recent-invoice" size="small" onClick={openInvoice}>
          Invoice
        </Button>
      </TableCell>
    </TableRow>
  );
}

export function RecentTransactions({ items, compact }: { items: Item[]; compact: boolean }) {
  const [invoice, setInvoice] = useState<Invoice>();
  const [details, setDetails] = useState<string>();
  const recent = items.slice(0, 5);
  if (!recent.length) {
    return (
      // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
      <EmptyState title="No recent transactions">
        Your latest transactions will appear here.
        {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
        <Button component={RouterLink} to="/reports" size="small">
          Review more transactions in Reports
        </Button>
      </EmptyState>
    );
  }

  const rows = recent.map((item) => (
    <RecentRow
      key={item.id}
      item={item}
      onInvoice={setInvoice}
      onDetails={setDetails}
      compact={compact}
    />
  ));

  return (
    <>
      <Box sx={{ mt: 1 }}>
        {compact ? (
          <Box
            component="ul"
            aria-label="Recent transactions"
            sx={{ listStyle: "none", m: 0, p: 0 }}
          >
            {rows}
          </Box>
        ) : (
          <TableContainer tabIndex={0} role="region" aria-label="Recent transactions table">
            <Table
              aria-label="Recent transactions"
              role="table"
              size="small"
              sx={{
                ...tabularNumerals,
                minWidth: 570,
                "& .MuiTableCell-root": { px: 0.75 },
              }}
            >
              <TableHead>
                <TableRow>
                  <TableCell>Time (IST)</TableCell>
                  <TableCell>Service and customer</TableCell>
                  <TableCell>Transaction ID</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody role="rowgroup">{rows}</TableBody>
            </Table>
          </TableContainer>
        )}
      </Box>
      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
      <Button component={RouterLink} to="/reports" size="small">
        Review more transactions in Reports
      </Button>
      {details && <TransactionDetails id={details} onClose={() => setDetails(undefined)} />}
      {invoice && (
        <InvoiceDialog
          service={invoice.item.service}
          {...(invoice.reportRow ? { row: invoice.reportRow } : { id: invoice.item.id })}
          onClose={() => setInvoice(undefined)}
        />
      )}
    </>
  );
}
