import { useState } from "react";
import { useMediaQuery, useTheme } from "@mui/material";
import { useListCmsPaymentsQuery } from "@rd/api-client";
import { istToday, PaymentReports, type PaymentReportColumn } from "@rd/history";
import {
  Box,
  Button,
  EmptyState,
  formatDateTime,
  Panel,
  Paper,
  Stack,
  tabularNumerals,
  Typography,
} from "@rd/ui";
import { useLanguage } from "@rd/platform";
import { pickupMessages } from "./pickup-messages";
import { money, type Payment } from "./payment";
import { PaymentResult } from "./PaymentResult";

const columns: readonly PaymentReportColumn<Payment>[] = [
  { key: "createdAt", label: "Created", render: (payment) => formatDateTime(payment.createdAt) },
  { key: "billerName", label: "Biller", render: (payment) => payment.billerName },
  { key: "reference", label: "Customer reference", render: (payment) => payment.reference },
  { key: "amount", label: "Amount", align: "right", render: (payment) => money(payment.amount) },
  { key: "fee", label: "Fee", align: "right", render: (payment) => money(payment.fee) },
  { key: "total", label: "Total debit", align: "right", render: (payment) => money(payment.total) },
  {
    key: "providerRef",
    label: "Provider reference",
    render: (payment) => payment.providerRef ?? "—",
  },
];

function MobileCmsReports() {
  const msg = pickupMessages[useLanguage().language];
  const today = istToday();
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<Payment>();
  const query = useListCmsPaymentsQuery(
    { from: today, to: today, limit: 25, cursor: cursors.at(-1) },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const next = query.currentData?.nextCursor;

  return (
    <Panel testId="cms-today" title="Today’s collections">
      <Stack spacing={2}>
        <Stack direction="column" gap={1}>
          <Button data-testid="cms-today-refresh" onClick={() => void query.refetch()}>
            {query.isFetching ? "Refreshing…" : "Refresh"}
          </Button>
        </Stack>
        {query.isError && (
          <EmptyState
            testId="cms-today-error"
            title="Payments unavailable"
            description="Could not load today's cash collections."
            actionLabel="Retry"
            onAction={() => void query.refetch()}
          />
        )}
        {!query.currentData && query.isFetching && (
          <Typography data-testid="cms-today-loading" role="status">
            Loading payments…
          </Typography>
        )}
        {query.currentData?.items.length === 0 && (
          <EmptyState
            testId="cms-today-empty"
            title="No payments today"
            description="New cash collections will appear here."
          />
        )}
        {!!query.currentData?.items.length && (
          <Stack
            component="ul"
            data-testid="cms-today-list"
            aria-label="Cash collection reports"
            spacing={1.5}
            sx={{ listStyle: "none", m: 0, p: 0 }}
          >
            {query.currentData.items.map((payment) => (
              <Paper
                data-testid={`cms-today-row-${payment.id}`}
                component="li"
                key={payment.id}
                variant="outlined"
                sx={{ p: 1.5, minWidth: 0 }}
              >
                <Stack spacing={1}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                    <Typography variant="subtitle2" sx={tabularNumerals}>
                      {money(payment.total)}
                    </Typography>
                  </Stack>
                  <Box>
                    <Typography variant="body2">
                      {payment.kind === "cash_pickup" ? msg.title : payment.billerName} ·{" "}
                      {payment.reference}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {formatDateTime(payment.createdAt)}
                    </Typography>
                  </Box>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                    <Typography variant="caption" color="text.secondary" sx={tabularNumerals}>
                      Amount {money(payment.amount)}
                    </Typography>
                    <Button
                      data-testid={`cms-today-details-${payment.id}`}
                      size="small"
                      onClick={() => setSelected(payment)}
                    >
                      {payment.status === "success" ? "Invoice" : "Details"}
                    </Button>
                  </Stack>
                </Stack>
              </Paper>
            ))}
          </Stack>
        )}
        {(cursors.length > 0 || next) && (
          <Stack direction="row" justifyContent="flex-end" gap={1}>
            <Button
              data-testid="cms-today-previous"
              disabled={!cursors.length}
              onClick={() => setCursors(cursors.slice(0, -1))}
            >
              Previous
            </Button>
            <Button
              data-testid="cms-today-next"
              disabled={!next}
              onClick={() => next && setCursors([...cursors, next])}
            >
              Next
            </Button>
          </Stack>
        )}
        {selected && (
          <PaymentResult
            initial={selected}
            invoice={selected.status === "success"}
            onClose={() => {
              setSelected(undefined);
              void query.refetch();
            }}
          />
        )}
      </Stack>
    </Panel>
  );
}

export function CmsReports() {
  const msg = pickupMessages[useLanguage().language];
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  if (mobile) return <MobileCmsReports />;
  return (
    <PaymentReports
      testId="cms-today"
      title="Today’s collections"
      tableLabel="Cash collection reports"
      columns={[
        {
          key: "kind",
          label: msg.type,
          render: (payment) => (payment.kind === "cash_pickup" ? msg.title : msg.collection),
        },
        ...columns,
      ]}
      useQuery={useListCmsPaymentsQuery}
      renderAction={(payment, open) => (
        <Button data-testid={`cms-today-details-${payment.id}`} onClick={() => open(payment)}>
          {payment.status === "success" ? "Invoice" : "Details"}
        </Button>
      )}
      renderDetail={(selected, { close, refetch }) => (
        <PaymentResult
          initial={selected}
          invoice={selected.status === "success"}
          onClose={() => {
            close();
            refetch();
          }}
        />
      )}
    />
  );
}
