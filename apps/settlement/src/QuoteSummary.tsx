import type { QuoteSettlementApiResponse as Quote } from "@rd/api-client";
import { Button, KeyValueList, Stack, Typography } from "@rd/ui";
import { amountLabel } from "./settlement";

export function quoteExpiryLabel(remaining: number) {
  return remaining > 0
    ? `Quote expires in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`
    : "Quote expired";
}

export function QuoteSummary({
  quote,
  fields,
  remaining,
  showExpiry = true,
  note,
}: {
  quote: Quote;
  fields: [string, string][];
  remaining?: number;
  showExpiry?: boolean;
  note?: string;
}) {
  const rows: [string, string][] = [
    ...fields,
    ["Fee", amountLabel(quote.fee)],
    ["GST", amountLabel(quote.gst)],
    ["Total", amountLabel(quote.total)],
  ];
  return (
    <>
      <KeyValueList rows={rows.map(([label, value]) => ({ label, value }))} />
      {showExpiry && remaining !== undefined && (
        <Typography variant="body2" color="text.secondary" role="timer">
          {quoteExpiryLabel(remaining)}
        </Typography>
      )}
      {note && (
        <Typography
          data-testid="settlement-quote-feedback"
          variant="body2"
          color="text.secondary"
          role="status"
        >
          {note}
        </Typography>
      )}
    </>
  );
}

export function RefreshQuote({
  busy,
  onBack,
  onRefresh,
}: {
  busy: boolean;
  onBack: () => void;
  onRefresh: () => void;
}) {
  return (
    <Stack direction="row" justifyContent="flex-end" gap={1} sx={{ mt: 2 }}>
      <Button testId="settlement-quote-back" disabled={busy} onClick={onBack}>
        Back
      </Button>
      <Button
        testId="settlement-quote-refresh"
        variant="contained"
        disabled={busy}
        onClick={onRefresh}
      >
        Get new quote
      </Button>
    </Stack>
  );
}
