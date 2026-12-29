import { useState, type ReactNode } from "react";
import {
  Box,
  Card,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
} from "@mui/material";
import { Button, formatInr } from "@rd/ui";
import type { SalesDsrDetailApiResponse } from "../api/generated-api";
import type { Messages } from "../messages";
import { formatIstTime, isValidDateString, todayIst } from "../time";

export type Totals = SalesDsrDetailApiResponse["totals"];
export type Range = { fromDate: string; toDate: string };
const DAY_MS = 86400000;

/** Same rules as the server: up to today, and at most 31 days with both ends. */
export function isValidRange(from: string | null, to: string | null): boolean {
  return (
    isValidDateString(from) &&
    isValidDateString(to) &&
    from <= to &&
    to <= todayIst() &&
    Date.parse(to) - Date.parse(from) < 31 * DAY_MS
  );
}

/** Dates from the URL, or today when they are missing or cannot be used. */
export function rangeFrom(params: URLSearchParams): Range {
  const from = params.get("fromDate");
  const to = params.get("toDate");
  if (isValidRange(from, to)) return { fromDate: from!, toDate: to! };
  return { fromDate: todayIst(), toDate: todayIst() };
}

/** Render with a key of the applied range, so the fields follow the URL. */
export function RangeForm({
  range,
  onApply,
  m,
  children,
}: {
  range: Range;
  onApply: (range: Range) => void;
  m: Messages;
  children?: ReactNode;
}) {
  const [values, setValues] = useState(range);
  const [failed, setFailed] = useState(false);
  return (
    <Card
      component="form"
      noValidate
      data-testid="sales-dsr-filters"
      sx={{ p: 2 }}
      onSubmit={(e) => {
        e.preventDefault();
        const valid = isValidRange(values.fromDate, values.toDate);
        setFailed(!valid);
        if (valid) onApply(values);
        else e.currentTarget.querySelector<HTMLInputElement>("[name=toDate]")?.focus();
      }}
    >
      <Stack spacing={2}>
        {children}
        <Stack direction={{ xs: "column", sm: "row" }} gap={2}>
          {(["fromDate", "toDate"] as const).map((key) => (
            <TextField
              key={key}
              fullWidth
              data-testid={`sales-dsr-${key}-field`}
              name={key}
              type="date"
              label={m.dsr[key]}
              InputLabelProps={{ shrink: true }}
              value={values[key]}
              onChange={(e) => {
                setFailed(false);
                setValues({ ...values, [key]: e.target.value });
              }}
              error={failed}
              helperText={failed && key === "toDate" ? m.dsr.rangeError : undefined}
              inputProps={{
                "data-testid": `sales-dsr-${key}`,
                max: todayIst(),
                style: { minHeight: 28 },
              }}
            />
          ))}
        </Stack>
        <Box>
          <Button type="submit" testId="sales-dsr-apply" variant="contained" sx={{ minHeight: 44 }}>
            {m.dsr.show}
          </Button>
        </Box>
      </Stack>
    </Card>
  );
}

export function attendanceText(totals: Totals, oneDay: boolean, m: Messages): string {
  if (!oneDay) return String(totals.daysPresent);
  if (!totals.firstInAt) return m.dsr.absent;
  const out = totals.lastOutAt ? formatIstTime(totals.lastOutAt) : m.dsr.noPunchOut;
  return `${formatIstTime(totals.firstInAt)} – ${out}`;
}

export function paymentText(totals: Totals): string {
  if (!totals.customerReportedPaymentCount) return "0";
  return `${totals.customerReportedPaymentCount} · ${formatInr(totals.customerReportedPaymentPaise / 100)}`;
}

type Row = { id: string; first: ReactNode; totals: Totals; selected?: boolean };

/** One row per employee or per day. On a phone each row becomes a list of labelled values. */
export function TotalsTable({
  rows,
  oneDay,
  firstLabel,
  testId,
  label,
  m,
}: {
  rows: Row[];
  oneDay: boolean;
  firstLabel: string;
  testId: string;
  label: string;
  m: Messages;
}) {
  const t = m.dsr;
  const labels = [
    firstLabel,
    oneDay ? t.attendance : t.daysPresent,
    t.leadsCreated,
    t.leadsMovedToOnboarding,
    t.kycSubmitted,
    t.approved,
    t.rejected,
    t.visits,
    t.overdueCalls,
    t.payments,
  ];
  return (
    <Card>
      <Table
        size="small"
        aria-label={label}
        data-testid={testId}
        sx={{
          tableLayout: "fixed",
          display: { xs: "block", md: "table" },
          "& th, & td": { px: 0.75 },
        }}
      >
        <TableHead sx={{ display: { xs: "none", md: "table-header-group" } }}>
          <TableRow>
            {labels.map((text) => (
              <TableCell key={text}>{text}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody sx={{ display: { xs: "block", md: "table-row-group" } }}>
          {rows.map(({ id, first, totals, selected }) => {
            const cells = [
              first,
              attendanceText(totals, oneDay, m),
              totals.leadsCreated,
              totals.leadsMovedToOnboarding,
              totals.kycSubmitted,
              totals.approved,
              totals.rejected,
              totals.leadVisits + totals.agentVisits + totals.overdueVisits,
              totals.overdueCalls,
              paymentText(totals),
            ];
            return (
              <TableRow
                key={id}
                selected={selected}
                data-testid={`${testId}-row-${id}`}
                sx={{ display: { xs: "block", md: "table-row" } }}
              >
                {labels.map((text, i) => (
                  <TableCell
                    key={text}
                    sx={{
                      display: { xs: "grid", md: "table-cell" },
                      gridTemplateColumns: "40% minmax(0,1fr)",
                      alignItems: "center",
                      gap: 1,
                    }}
                  >
                    <Box component="span" color="text.secondary" sx={{ display: { md: "none" } }}>
                      {text}
                    </Box>
                    <span>{cells[i]}</span>
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
