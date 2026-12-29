import { useListReportQuery } from "@rd/api-client";
import { istToday } from "@rd/history";
import { useLanguage } from "@rd/platform";
import {
  Amount,
  Box,
  MaskedBalance,
  type MaskedBalanceProps,
  Paper,
  Stack,
  StatusPill,
  TickMeter,
  Typography,
  formatDateTime,
} from "@rd/ui";
import { amountLabel, modeLabel, type Beneficiary, type Quote, type Sender } from "./dmt";
import { dmtMessages } from "./messages";

const panelSx = { p: "18px 20px", borderRadius: "var(--rd-fx-radius-card)" };

export function TransferContext({
  balance,
  balanceProps,
  sender,
  beneficiary,
  account,
  quote,
}: {
  balance?: number;
  balanceProps: MaskedBalanceProps;
  sender?: Sender;
  beneficiary?: Beneficiary;
  account?: string;
  quote?: Quote;
}) {
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  const transfer = quote?.amount ?? 0;
  const { monthly = 0, used = 0, available = 0 } = sender?.limits ?? {};
  const left = Math.max(0, available - transfer);
  const to = istToday();
  const from = new Date(Date.parse(to) - 30 * 86_400_000).toISOString().slice(0, 10);
  const history = useListReportQuery(
    { service: "bc", from, to, limit: 50 },
    { skip: !sender || !beneficiary || !account, refetchOnMountOrArgChange: true },
  );
  const recent = history.currentData?.items
    .filter(
      (row) =>
        row.kind === "transfer" &&
        row.senderMobile === sender?.mobile &&
        row.accountNumber === account &&
        row.ifsc === beneficiary?.ifsc &&
        (row.mode === "imps" || row.mode === "neft"),
    )
    .slice(0, 3);

  return (
    <Stack
      component="aside"
      aria-label="Transfer context"
      data-testid="dmt-context"
      spacing={2}
      sx={{ minWidth: 0 }}
    >
      {!sender && (
        <Paper
          component="section"
          aria-label="Money transfer guide"
          variant="outlined"
          sx={panelSx}
        >
          <Stack spacing={2}>
            <Typography component="h2" variant="h5">
              {msg.guideTitle}
            </Typography>
            <Stack component="dl" spacing={2} sx={{ m: 0, overflowWrap: "anywhere" }}>
              {[
                [msg.guideLookup, msg.guideLookupText],
                [msg.guideLimit, msg.guideLimitText],
                [msg.guideModes, msg.guideModesText],
              ].map(([topic, text]) => (
                <Box key={topic}>
                  <Typography component="dt" variant="subtitle2">
                    {topic}
                  </Typography>
                  <Typography component="dd" variant="body2" color="text.secondary" sx={{ m: 0 }}>
                    {text}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </Stack>
        </Paper>
      )}
      {balance !== undefined && quote && (
        <Typography variant="body2" color="text.secondary">
          After this transfer{" "}
          <MaskedBalance
            {...balanceProps}
            testId="dmt-wallet-preview"
            amount={balance - quote.total}
            compact
          />
        </Typography>
      )}
      {sender && (
        <Paper
          component="section"
          aria-label="Sender monthly limit"
          data-testid="dmt-sender-limit"
          variant="outlined"
          sx={panelSx}
        >
          <Stack spacing={1.5}>
            <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1}>
              <Typography component="h2" variant="subtitle2">
                Sender’s monthly limit
              </Typography>
              <Amount value={monthly / 100} />
            </Stack>
            <TickMeter
              label="Sender monthly limit"
              value={used + transfer}
              max={monthly}
              valueText={`${amountLabel(used)} used, ${amountLabel(transfer)} this transfer, ${amountLabel(left)} left after`}
            />
            <Stack direction="row" flexWrap="wrap" justifyContent="space-between" gap={1}>
              {(
                [
                  ["Used", used],
                  ["This transfer", transfer],
                  ["Left after", left],
                ] as const
              ).map(([label, value]) => (
                <Stack key={label}>
                  <Typography variant="caption" color="text.secondary">
                    {label}
                  </Typography>
                  <Typography variant="body2">
                    <Amount value={value / 100} />
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </Stack>
        </Paper>
      )}
      {beneficiary && !!recent?.length && (
        <Paper
          component="section"
          aria-label={`Recent to ${beneficiary.name}`}
          variant="outlined"
          sx={panelSx}
        >
          <Typography component="h2" variant="subtitle2">
            Recent to {beneficiary.name}
          </Typography>
          <Box component="ul" data-testid="dmt-recent-list" sx={{ listStyle: "none", p: 0, m: 0 }}>
            {recent.map((row) => (
              <Stack
                key={row.id}
                data-testid={`dmt-recent-row-${row.id}`}
                component="li"
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                flexWrap="wrap"
                gap={0.75}
                sx={{ py: 1, "& + &": { borderTop: 1, borderColor: "divider" } }}
              >
                <Box>
                  <Typography variant="body2">
                    <Amount value={row.amount / 100} />
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> ·{" "}
                    {row.mode === "imps" ? modeLabel.imps : modeLabel.neft}
                  </Typography>
                </Box>
                <StatusPill status={row.state} />
              </Stack>
            ))}
          </Box>
        </Paper>
      )}
    </Stack>
  );
}
