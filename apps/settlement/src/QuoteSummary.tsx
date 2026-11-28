import type { QuoteSettlementApiResponse as Quote } from "@rd/api-client";
import { Box, Button, Stack, Typography } from "@rd/ui";
import { amountLabel, formColumns } from "./settlement";

export function quoteExpiryLabel(remaining: number) {
  return remaining > 0
    ? `Quote expires in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`
    : "Quote expired";
}

export function QuoteSummary({
  quote,
  fields,
  remaining,
}: {
  quote: Quote;
  fields: [string, string][];
  remaining?: number;
}) {
  const rows: [string, string][] = [
    ...fields,
    ["Fee", amountLabel(quote.fee)],
    ["GST", amountLabel(quote.gst)],
    ["Total", amountLabel(quote.total)],
  ];
  return (
    <>
      <Box component="dl" sx={{ ...formColumns, m: 0 }}>
        {rows.map(([label, value]) => (
          <Box key={label} sx={{ overflowWrap: "anywhere" }}>
            <Typography component="dt" color="text.secondary" variant="body2">
              {label}
            </Typography>
            <Typography component="dd" sx={{ m: 0 }} fontWeight={700}>
              {value}
            </Typography>
          </Box>
        ))}
      </Box>
      {remaining !== undefined && (
        <Typography variant="body2" color="text.secondary" role="timer">
          {quoteExpiryLabel(remaining)}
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
      <Button disabled={busy} onClick={onBack}>
        Back
      </Button>
      <Button variant="contained" disabled={busy} onClick={onRefresh}>
        Get new quote
      </Button>
    </Stack>
  );
}
