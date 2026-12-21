import { useState } from "react";
import { useMediaQuery, useTheme } from "@mui/material";
import { useListLicPaymentsQuery } from "@rd/api-client";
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
import { money, type Payment } from "./payment";
import { PaymentResult } from "./PaymentResult";

const columns: readonly PaymentReportColumn<Payment>[] = [
  { key: "createdAt", label: "Created", render: (payment) => formatDateTime(payment.createdAt) },
  { key: "policyNumber", label: "Policy number", render: (payment) => payment.policyNumber },
  { key: "amount", label: "Premium", align: "right", render: (payment) => money(payment.amount) },
  { key: "fee", label: "Fee", align: "right", render: (payment) => money(payment.fee) },
  { key: "total", label: "Total debit", align: "right", render: (payment) => money(payment.total) },
  { key: "providerRef", label: "LIC reference", render: (payment) => payment.providerRef ?? "—" },
];

function MobileLicReports() {
  const today = istToday();
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<Payment>();
  const query = useListLicPaymentsQuery(
    { from: today, to: today, limit: 25, cursor: cursors.at(-1) },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const next = query.currentData?.nextCursor;

  return (
    <Panel testId="insurance-today" title="Today’s LIC payments">
      <Stack spacing={2}>
        <Stack direction="column" gap={1}>
          <Button data-testid="insurance-today-refresh" onClick={() => void query.refetch()}>
            {query.isFetching ? "Refreshing…" : "Refresh"}
          </Button>
        </Stack>
        {query.isError && (
          <EmptyState
            testId="insurance-today-error"
            title="Payments unavailable"
            description="Could not load today's LIC payments."
            actionLabel="Retry"
            onAction={() => void query.refetch()}
          />
        )}
        {!query.currentData && query.isFetching && (
          <Typography data-testid="insurance-today-loading" role="status">
            Loading payments…
          </Typography>
        )}
        {query.currentData?.items.length === 0 && (
          <EmptyState
            testId="insurance-today-empty"
            title="No payments today"
            description="New LIC premium payments will appear here."
          />
        )}
        {!!query.currentData?.items.length && (
          <Stack
            component="ul"
            data-testid="insurance-today-list"
            spacing={1.5}
            sx={{ listStyle: "none", m: 0, p: 0 }}
          >
            {query.currentData.items.map((payment) => (
              <Paper
                data-testid={`insurance-today-row-${payment.id}`}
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
                    <Typography variant="body2">Policy {payment.policyNumber}</Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {formatDateTime(payment.createdAt)}
                    </Typography>
                  </Box>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                    <Typography variant="caption" color="text.secondary" sx={tabularNumerals}>
                      Premium {money(payment.amount)}
                    </Typography>
                    <Button
                      data-testid={`insurance-today-details-${payment.id}`}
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
              data-testid="insurance-today-previous"
              disabled={!cursors.length}
              onClick={() => setCursors(cursors.slice(0, -1))}
            >
              Previous
            </Button>
            <Button
              data-testid="insurance-today-next"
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

export function LicReports() {
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  if (mobile) return <MobileLicReports />;
  return (
    <PaymentReports
      testId="insurance-today"
      title="Today’s LIC payments"
      tableLabel="LIC payment reports"
      columns={columns}
      useQuery={useListLicPaymentsQuery}
      renderAction={(payment, open) => (
        <Button data-testid={`insurance-today-details-${payment.id}`} onClick={() => open(payment)}>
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
