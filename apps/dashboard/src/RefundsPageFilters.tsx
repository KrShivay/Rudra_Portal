import { useState, type FormEvent } from "react";
import { TextField } from "@mui/material";
import { istRange } from "@rd/history";
import { Button, SegmentedTabs, Stack } from "@rd/ui";
import { useSearchParams } from "react-router-dom";
import { reportRangeError } from "./report-date-range";

const labels = {
  today: "Today",
  last7: "Last 7 days",
  thisMonth: "This month",
  custom: "Custom",
} as const;
type Period = keyof typeof labels;
type Range = ReturnType<typeof istRange>;

function CustomDates({
  prefix,
  range,
  apply,
}: {
  prefix: string;
  range: Range;
  apply: (range: Range) => void;
}) {
  const [draft, setDraft] = useState(range);
  const [error, setError] = useState(() => reportRangeError(range));
  function submit(event: FormEvent) {
    event.preventDefault();
    const message = reportRangeError(draft);
    setError(message);
    if (!message) apply(draft);
  }

  return (
    <Stack
      component="form"
      noValidate
      autoComplete="off"
      onSubmit={submit}
      direction={{ xs: "column", sm: "row" }}
      spacing={1}
      alignItems={{ sm: "start" }}
    >
      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
      <TextField
        id={`${prefix}-from`}
        label="From date (IST)"
        type="date"
        size="small"
        value={draft.from}
        required
        error={Boolean(error)}
        InputLabelProps={{ shrink: true }}
        inputProps={{ autoComplete: "off" }}
        onChange={(event) => setDraft({ ...draft, from: event.target.value })}
      />
      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
      <TextField
        id={`${prefix}-to`}
        label="To date (IST)"
        type="date"
        size="small"
        value={draft.to}
        required
        error={Boolean(error)}
        helperText={error}
        InputLabelProps={{ shrink: true }}
        inputProps={{ autoComplete: "off" }}
        onChange={(event) => setDraft({ ...draft, to: event.target.value })}
      />
      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
      <Button type="submit" variant="outlined">
        Apply dates
      </Button>
    </Stack>
  );
}

export function useDashboardReportFilters(
  prefix: string,
  presets: readonly [Exclude<Period, "custom">, ...Period[]],
) {
  const [params, setParams] = useSearchParams();
  const period = presets.find((value) => value === params.get("period")) ?? presets[0];
  const range =
    period === "custom"
      ? { from: params.get("from") ?? "", to: params.get("to") ?? "" }
      : istRange(period);
  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    if (next.toString() !== params.toString()) setParams(next, { preventScrollReset: true });
  }

  const panelId = `${prefix}-results`;
  return {
    params,
    update,
    range: reportRangeError(range) ? undefined : range,
    panel: { id: panelId, role: "tabpanel", "aria-labelledby": `${prefix}-period-${period}` },
    dates: (
      <Stack spacing={1.5} sx={{ minWidth: 0 }}>
        <SegmentedTabs
          testId={`${prefix}-range`}
          label="Date range"
          value={period}
          tabs={presets.map((value) => ({
            value,
            label: labels[value],
            id: `${prefix}-period-${value}`,
            panelId,
          }))}
          onChange={(value) =>
            update(
              value === "custom"
                ? { period: value, ...range }
                : { period: value, from: null, to: null },
            )
          }
        />
        {period === "custom" && (
          <CustomDates
            key={`${range.from}/${range.to}`}
            prefix={prefix}
            range={range}
            apply={(dates) => update(dates)}
          />
        )}
      </Stack>
    ),
  };
}
