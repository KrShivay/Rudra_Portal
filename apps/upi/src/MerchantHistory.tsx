import { Link } from "react-router-dom";
import { useListDynamicQrQuery } from "@rd/api-client";
import { istToday } from "@rd/history";
import { useLanguage } from "@rd/platform";
import { Button, EmptyState, formatDateTime, Panel, Stack, Typography } from "@rd/ui";
import { upiMessages } from "./messages";
import { amountLabel } from "./upi";

export function MerchantHistory() {
  const { language } = useLanguage();
  const msg = upiMessages[language];
  const today = istToday();
  const query = useListDynamicQrQuery(
    { from: today, to: today, limit: 10 },
    { refetchOnMountOrArgChange: true },
  );
  const rows = query.currentData?.items;
  return (
    <Panel title={msg.merchantHistory} dense>
      {query.isError && !rows ? (
        <EmptyState
          title={msg.merchantUnavailable}
          actionLabel={msg.retry}
          onAction={() => void query.refetch()}
        />
      ) : !rows ? (
        <Typography role="status">{msg.merchantLoadingHistory}</Typography>
      ) : rows.length ? (
        <Stack component="ul" spacing={1} sx={{ m: 0, p: 0, listStyle: "none" }}>
          {rows.map((row) => (
            <Stack
              component="li"
              key={row.id}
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
                size="small"
                to={`/upi?${new URLSearchParams({ tab: "history", kind: "dynamic_qr", id: row.id })}`}
              >
                {msg.merchantReceipt}
              </Button>
            </Stack>
          ))}
        </Stack>
      ) : (
        <EmptyState title={msg.merchantHistoryEmpty} />
      )}
    </Panel>
  );
}
