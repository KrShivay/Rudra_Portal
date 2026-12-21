import { useState } from "react";
import { Link } from "react-router-dom";
import { useListPgPaymentsQuery } from "@rd/api-client";
import { istToday } from "@rd/history";
import { Button, formatDateTime, KeyValueList, Panel, Stack, Typography } from "@rd/ui";
import { PgLoad, usePgMessages } from "./PgForm";
import { PgReceipt } from "./PgReceipt";
import { destinationLabel, methodLabel, money, type Payment } from "./pg";

export function Today() {
  const msg = usePgMessages();
  const today = istToday();
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [receipt, setReceipt] = useState<Payment>();
  const query = useListPgPaymentsQuery(
    { from: today, to: today, cursor: cursors.at(-1), limit: 10 },
    { refetchOnMountOrArgChange: true },
  );
  const rows = query.currentData?.items.filter(({ status }) => status === "success") ?? [];
  return (
    <Panel testId="pg-today" title={msg.today}>
      <Stack spacing={2}>
        <Button testId="pg-today-reports" component={Link} to="/pg?tab=reports">
          {msg.reports}
        </Button>
        {query.isError ? (
          <PgLoad retry={() => void query.refetch()} />
        ) : !query.currentData ? (
          <PgLoad />
        ) : (
          <>
            {!rows.length && (
              <Typography data-testid="pg-today-empty" role="status">
                {msg.noRows}
              </Typography>
            )}
            {rows.map((payment) => (
              <Stack
                data-testid={`pg-today-row-${payment.id}`}
                key={payment.id}
                direction={{ xs: "column", sm: "row" }}
                alignItems={{ sm: "center" }}
                gap={1}
                sx={{ borderBottom: 1, borderColor: "divider", pb: 1 }}
              >
                <KeyValueList
                  rows={[
                    { label: msg.paymentId, value: payment.id },
                    { label: msg.method, value: methodLabel(payment, msg) },
                    { label: msg.destination, value: destinationLabel(payment, msg) },
                    { label: msg.amount, value: money(payment.amount) },
                    {
                      label: msg.today,
                      value: formatDateTime(payment.completedAt ?? payment.createdAt),
                    },
                  ]}
                />
                {!!payment.completedAt && (
                  <Button
                    testId={`pg-today-receipt-${payment.id}`}
                    onClick={() => setReceipt(payment)}
                  >
                    {msg.receipt}
                  </Button>
                )}
              </Stack>
            ))}
          </>
        )}
        {(cursors.length > 1 || query.currentData?.nextCursor) && (
          <Stack direction="row" gap={1}>
            <Button
              testId="pg-today-previous"
              disabled={cursors.length <= 1 || query.isFetching}
              onClick={() => setCursors((value) => value.slice(0, -1))}
            >
              {msg.previous}
            </Button>
            <Button
              testId="pg-today-next"
              disabled={!query.currentData?.nextCursor || query.isFetching}
              onClick={() => {
                const cursor = query.currentData?.nextCursor;
                if (cursor) setCursors((value) => [...value, cursor]);
              }}
            >
              {msg.next}
            </Button>
          </Stack>
        )}
        {receipt && <PgReceipt payment={receipt} onClose={() => setReceipt(undefined)} />}
      </Stack>
    </Panel>
  );
}
