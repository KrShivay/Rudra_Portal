import { useState } from "react";
import { Link } from "react-router-dom";
import { useListDynamicQrQuery } from "@rd/api-client";
import { useIstToday } from "@rd/history";
import { useLanguage } from "@rd/platform";
import { Button, EmptyState, formatDateTime, Panel, Stack, Typography } from "@rd/ui";
import { upiMessages } from "./messages";
import { amountLabel } from "./upi";

export function MerchantHistory() {
  const today = useIstToday();
  return <MerchantHistoryDay key={today} today={today} />;
}

function MerchantHistoryDay({ today }: { today: string }) {
  const { language } = useLanguage();
  const msg = upiMessages[language];
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useListDynamicQrQuery(
    { from: today, to: today, limit: 10, cursor: cursors.at(-1) },
    { refetchOnMountOrArgChange: true },
  );
  const rows = query.currentData?.items;
  const next = query.currentData?.nextCursor;
  return (
    <Panel testId="upi-merchant-history" title={msg.merchantHistory} dense>
      {query.isError && !rows ? (
        <EmptyState
          testId="upi-merchant-history-error"
          title={msg.merchantUnavailable}
          action={
            <Button data-testid="upi-merchant-history-retry" onClick={query.refetch}>
              {msg.retry}
            </Button>
          }
        />
      ) : !rows ? (
        <Typography role="status" data-testid="upi-merchant-history-loading">
          {msg.merchantLoadingHistory}
        </Typography>
      ) : rows.length ? (
        <Stack
          component="ul"
          data-testid="upi-merchant-history-list"
          spacing={1}
          sx={{ m: 0, p: 0, listStyle: "none" }}
        >
          {rows.map((row) => (
            <Stack
              component="li"
              key={row.id}
              data-testid={`upi-merchant-history-row-${row.id}`}
              direction="row"
              gap={1}
              justifyContent="space-between"
              alignItems="center"
              flexWrap="wrap"
            >
              <Typography variant="body2">
                {formatDateTime(row.createdAt)} · {amountLabel(row.amount)}
              </Typography>
              <Button
                component={Link}
                data-testid={`upi-merchant-history-receipt-${row.id}`}
                size="small"
                to={`/upi?${new URLSearchParams({ tab: "history", kind: "dynamic_qr", id: row.id })}`}
              >
                {msg.merchantReceipt}
              </Button>
            </Stack>
          ))}
        </Stack>
      ) : (
        <EmptyState testId="upi-merchant-history-empty" title={msg.merchantHistoryEmpty} />
      )}
      {(cursors.length > 0 || next) && (
        <Stack direction="row" gap={1}>
          <Button
            data-testid="upi-merchant-history-previous"
            disabled={!cursors.length}
            onClick={() => setCursors(cursors.slice(0, -1))}
          >
            {msg.merchantPrevious}
          </Button>
          <Button
            data-testid="upi-merchant-history-next"
            disabled={!next || query.isFetching}
            onClick={() => next && setCursors([...cursors, next])}
          >
            {msg.merchantNext}
          </Button>
        </Stack>
      )}
    </Panel>
  );
}
