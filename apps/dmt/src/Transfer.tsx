import { useEffect, useState } from "react";
import {
  Alert,
  FormControlLabel,
  InputAdornment,
  Radio,
  RadioGroup,
  TextField,
} from "@mui/material";
import { useQuoteDmtMutation } from "@rd/api-client";
import { isInlineApiError, useLanguage } from "@rd/platform";
import {
  Amount,
  amountInWords,
  Box,
  Button,
  formColumnSx,
  KeyValueList,
  MaskedBalance,
  type MaskedBalanceProps,
  Paper,
  QuickAmounts,
  Stack,
  Typography,
} from "@rd/ui";
import { dmtMessages } from "./messages";
import {
  amountLabel,
  dmtErrorMessage,
  modeLabel,
  parseRupees,
  QUOTE_EXPIRED,
  type Mode,
  type Quote,
  type Sender,
} from "./dmt";

export function amountError(amount: string, available: number, balance?: number) {
  const paise = parseRupees(amount);
  if (paise === undefined || paise < 10_000) return "DMT_AMOUNT_MINIMUM";
  if (paise > available) return "DMT_AMOUNT_SENDER_LIMIT";
  if (balance !== undefined && paise > balance) return "DMT_AMOUNT_WALLET_LIMIT";
}

export function useTransferQuote(
  enabled: boolean,
  sender: Sender | undefined,
  amount: string,
  mode: Mode,
  balance?: number,
) {
  const [requestQuote] = useQuoteDmtMutation();
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{ key: string; quote?: Quote; error?: string }>();
  const mobile = sender?.mobile;
  const paise =
    sender && !amountError(amount, sender.limits.available, balance)
      ? parseRupees(amount)
      : undefined;
  const key = mobile && paise !== undefined ? `${mobile}/${paise}/${mode}/${version}` : undefined;

  useEffect(() => {
    if (!enabled || !key || !mobile || paise === undefined || state?.key === key) return;
    let canceled = false;
    let abort: (() => void) | undefined;
    const timer = setTimeout(() => {
      const request = requestQuote({
        body: { kind: "transfer", senderMobile: mobile, amount: paise, mode },
      });
      abort = request.abort;
      void request.unwrap().then(
        (quote) => {
          if (!canceled) setState({ key, quote });
        },
        (error: unknown) => {
          if (!canceled)
            setState({ key, error: isInlineApiError(error) ? dmtErrorMessage(error) : undefined });
        },
      );
    }, 300);
    return () => {
      canceled = true;
      clearTimeout(timer);
      abort?.();
    };
  }, [enabled, key, mobile, mode, paise, requestQuote, state?.key]);

  const current = key && state?.key === key ? state : undefined;
  return {
    quote: current?.quote,
    error: current?.error,
    waiting: Boolean(enabled && key && !current),
    failed: Boolean(current && !current.quote && !current.error),
    refresh: () => setVersion((previous) => previous + 1),
  };
}

const quickAmounts = [100_000, 200_000, 500_000, 1_000_000];
const modeDescriptions = {
  imps: "Reaches in seconds, any time",
  neft: "Reaches in about 30 minutes",
};

function FeeBreakdown({
  quote,
  expired,
  review,
}: {
  quote: Quote;
  expired?: boolean;
  review?: boolean;
}) {
  const rows = [
    [review ? "Amount sent" : "Transfer amount", quote.amount],
    ["Customer fee", quote.fee],
    [review ? "Cash to collect" : "Collect from customer", quote.total],
    ...(review ? [["Wallet debit", quote.total] as const] : []),
  ] as const;
  return (
    <Paper
      aria-label="Fee quote"
      data-testid={review ? "dmt-review-quote" : "dmt-amount-quote"}
      component="section"
      variant="outlined"
      sx={{ overflow: "hidden" }}
    >
      <Typography component="h3" variant="subtitle2" sx={{ px: 2, pt: 1.5, pb: 0.5 }}>
        Fee breakdown
      </Typography>
      <Box component="dl" sx={{ m: 0 }}>
        {rows.map(([label, value], index) => (
          <Stack
            key={label}
            direction="row"
            justifyContent="space-between"
            alignItems="baseline"
            gap={1}
            sx={{
              px: 2,
              py: 0.75,
              ...(index === 2 && {
                py: 1.5,
                mt: 0.75,
                borderTop: 1,
                borderColor: "divider",
                bgcolor: "var(--rd-fx-surface-raised)",
              }),
            }}
          >
            <Typography
              component="dt"
              variant="body2"
              color={index === 2 ? "text.primary" : "text.secondary"}
              fontWeight={600}
            >
              {label}
            </Typography>
            <Typography
              component="dd"
              variant={index === 2 ? "h5" : "body2"}
              fontWeight={400}
              sx={{ m: 0 }}
            >
              <Amount value={value / 100} />
            </Typography>
          </Stack>
        ))}
      </Box>
      {expired && (
        <Alert severity="warning" data-testid="dmt-quote-expired">
          {QUOTE_EXPIRED}
        </Alert>
      )}
    </Paper>
  );
}

export function Transfer({
  amount,
  mode,
  error,
  available,
  senderLimit,
  balance,
  balanceProps,
  pricing,
  expired,
  onAmount,
  onMode,
}: {
  amount: string;
  mode: Mode;
  error?: string;
  available: number;
  senderLimit?: number;
  balanceProps: MaskedBalanceProps;
  balance?: number;
  pricing: ReturnType<typeof useTransferQuote>;
  expired: boolean;
  onAmount: (amount: string) => void;
  onMode: (mode: Mode) => void;
}) {
  const { language } = useLanguage();
  const copy = dmtMessages[language];
  let validationMessage = error;
  if (error === "DMT_AMOUNT_MINIMUM") validationMessage = copy.amountMinimum;
  if (error === "DMT_AMOUNT_SENDER_LIMIT")
    validationMessage = copy.amountSenderLimit(amountLabel(senderLimit ?? available));
  if (error === "DMT_AMOUNT_WALLET_LIMIT") validationMessage = copy.amountWalletLimit;
  const paise = parseRupees(amount);
  const words = paise === undefined ? undefined : amountInWords(paise);

  return (
    <Stack spacing={1.5} data-testid="dmt-transfer-amount" sx={{ width: "100%" }}>
      <Stack spacing={1}>
        <TextField
          data-testid="dmt-transfer-amount-field"
          fullWidth
          sx={{ maxWidth: formColumnSx.maxWidth }}
          name="amount"
          value={amount}
          onChange={(event) => onAmount(event.target.value)}
          error={Boolean(error || pricing.error)}
          helperText={
            validationMessage ??
            pricing.error ??
            (senderLimit === undefined ? undefined : `Up to ${amountLabel(senderLimit)}`)
          }
          inputProps={{
            "data-testid": "dmt-transfer-amount-input",
            "aria-label": "Amount (₹)",
            inputMode: "decimal",
            autoComplete: "off",
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start" disableTypography>
                ₹
              </InputAdornment>
            ),
            sx: {
              fontWeight: 700,
              fontSize: { xs: "1.625rem", sm: "2rem" },
              fontVariantNumeric: "tabular-nums",
            },
          }}
        />
        {balance !== undefined && (
          <Typography variant="body2" color="text.secondary">
            Available to spend{" "}
            <MaskedBalance {...balanceProps} testId="dmt-amount-balance" amount={balance} compact />
          </Typography>
        )}
        {words && (
          <Typography variant="body2" color="text.secondary">
            {words}
          </Typography>
        )}
        <QuickAmounts
          amounts={quickAmounts}
          value={paise}
          max={Math.min(available, balance ?? available)}
          onChange={(value) => onAmount(String(value / 100))}
          testId="dmt-transfer-quick-amounts"
        />
      </Stack>
      <Box>
        <Typography id="dmt-mode-label" variant="subtitle2" sx={{ mb: 0.75 }}>
          Transfer mode
        </Typography>
        <RadioGroup
          aria-labelledby="dmt-mode-label"
          value={mode}
          onChange={(_, value) => onMode(value as Mode)}
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
            gap: 1,
          }}
        >
          {(["imps", "neft"] as const).map((value) => (
            <FormControlLabel
              key={value}
              value={value}
              control={
                <Radio
                  data-testid={`dmt-transfer-mode-control-${value}`}
                  size="small"
                  inputProps={
                    {
                      "aria-label": modeLabel[value],
                      "data-testid": `dmt-transfer-mode-${value}`,
                    } as import("react").InputHTMLAttributes<HTMLInputElement>
                  }
                />
              }
              label={
                <Stack sx={{ py: 1, pr: 1 }} gap={0.25}>
                  <Stack direction="row" flexWrap="wrap" gap={0.5} alignItems="center">
                    <Typography variant="subtitle2">{modeLabel[value]}</Typography>
                    {value === "imps" && (
                      <Box
                        component="span"
                        sx={{
                          borderRadius: "999px",
                          px: 0.75,
                          bgcolor: "var(--rd-fx-brand-soft)",
                          color: "var(--rd-fx-brand-text)",
                          fontSize: "var(--rd-fx-type-caption)",
                        }}
                      >
                        Recommended
                      </Box>
                    )}
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    {modeDescriptions[value]}
                  </Typography>
                </Stack>
              }
              sx={{
                m: 0,
                border: 1,
                borderColor: mode === value ? "primary.main" : "divider",
                borderRadius: "var(--rd-fx-radius-tile)",
                bgcolor: mode === value ? "var(--rd-fx-brand-soft)" : "background.paper",
                "&:has(:focus-visible)": {
                  outline: "2px solid var(--rd-fx-brand-text)",
                  outlineOffset: "2px",
                },
              }}
            />
          ))}
        </RadioGroup>
      </Box>
      {pricing.waiting && (
        <Typography role="status" data-testid="dmt-transfer-quote-loading">
          Getting fee…
        </Typography>
      )}
      {expired && (
        <Alert severity="warning" data-testid="dmt-transfer-quote-expired">
          {QUOTE_EXPIRED}
        </Alert>
      )}
      {(expired || pricing.failed) && (
        <Button
          variant="outlined"
          testId="dmt-transfer-quote-retry"
          onClick={pricing.refresh}
          sx={{ alignSelf: { sm: "flex-start" } }}
        >
          {expired ? "Get new fee" : "Retry fee quote"}
        </Button>
      )}
    </Stack>
  );
}

export function TransferReview({ mode, quote }: { mode: Mode; quote: Quote }) {
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  return (
    <Stack spacing={2} data-testid="dmt-transfer-review" sx={{ width: "100%" }}>
      <KeyValueList rows={[{ label: "Transfer mode", value: modeLabel[mode] }]} />
      {quote.split && (
        <Paper variant="outlined" sx={{ p: 2 }}>
          <Typography component="h3" variant="subtitle2">
            {msg.chunkPlan(quote.split.chunkCount)}
          </Typography>
          <KeyValueList
            rows={quote.split.chunks.map(({ amount, fee }, index) => ({
              label: msg.chunk(index + 1),
              value: `${amountLabel(amount)} · ${msg.chunkFee(amountLabel(fee))}`,
            }))}
          />
        </Paper>
      )}
      <FeeBreakdown quote={quote} review />
    </Stack>
  );
}
