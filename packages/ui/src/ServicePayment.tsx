import { Children, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  Box,
  Button,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Typography,
  type TextFieldProps,
} from "@mui/material";
import ArrowForwardOutlined from "@mui/icons-material/ArrowForwardOutlined";
import { Amount } from "./Amount";
import { MaskedBalance } from "./MaskedBalance";
import { amountInWords } from "./amount-words";
import { KeyValueList } from "./KeyValueList";

export function ServicePaymentHeader({
  icon,
  title,
  description,
  navigation,
  testId,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  navigation: ReactNode;
  testId?: string;
}) {
  return (
    <Stack component="header" data-testid={testId} alignItems="flex-start" gap={{ xs: 1, md: 1.5 }}>
      <Stack
        direction="row"
        gap={{ xs: 1, md: 1.5 }}
        alignItems="flex-start"
        sx={{ minWidth: 0, maxWidth: "100%" }}
      >
        <Box
          aria-hidden="true"
          sx={(theme) => ({
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
            mt: { xs: 0.25, md: 0 },
            width: { xs: "var(--rd-fx-space-4)", md: 48 },
            height: { xs: "var(--rd-fx-space-4)", md: 48 },
            [theme.breakpoints.down("md")]: {
              "& .MuiSvgIcon-root": { fontSize: "var(--rd-fx-type-section-title)" },
            },
            borderRadius: "var(--rd-fx-radius-tile)",
            bgcolor: "var(--rd-fx-brand-soft)",
            color: "var(--rd-fx-brand-text)",
          })}
        >
          {icon}
        </Box>
        <Box sx={{ minWidth: 0, maxWidth: "100%" }}>
          <Typography
            component="h1"
            data-testid={testId ? `${testId}-title` : undefined}
            variant="h1"
            sx={(theme) => ({
              overflowWrap: "anywhere",
              [theme.breakpoints.down("md")]: {
                fontSize: "calc(var(--rd-fx-type-page-title) - 0.25rem)",
                lineHeight: 1.25,
              },
            })}
          >
            {title}
          </Typography>
          <Typography color="text.secondary" sx={{ overflowWrap: "anywhere", mt: 0.25 }}>
            {description}
          </Typography>
        </Box>
      </Stack>
      <Box
        sx={(theme) => ({
          maxWidth: "100%",
          "&:empty": { display: "none" },
          [theme.breakpoints.down("sm")]: {
            width: "100%",
            "& .rd-segmented-tabs": { width: "100%" },
            "& .rd-segmented-tabs:not(.rd-segmented-tabs--reveal) .MuiTab-root": {
              flex: "1 1 0",
              maxWidth: "none",
              px: 0.5,
            },
          },
        })}
      >
        {navigation}
      </Box>
    </Stack>
  );
}

function paymentShortcut(event: KeyboardEvent<HTMLDivElement>) {
  const key = event.key;
  if (
    (key !== "Enter" && key !== "Escape") ||
    event.defaultPrevented ||
    event.repeat ||
    event.nativeEvent.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    document.querySelector('[role="dialog"], [role="alertdialog"]')
  )
    return;
  const { target, currentTarget } = event;
  if (!(target instanceof Element) || !currentTarget.contains(target)) return;
  if (
    target.closest(
      'textarea, select, [contenteditable="true"], [aria-expanded="true"][role="combobox"]',
    )
  )
    return;
  if (
    key === "Enter" &&
    target.closest('button, a, [role="button"], [role="option"], [role="combobox"]')
  )
    return;
  const action = currentTarget.querySelector<HTMLButtonElement>(
    `button[aria-keyshortcuts="${key}"]:not(:disabled)`,
  );
  if (action) {
    event.preventDefault();
    action.click();
  }
}

export function ServicePaymentLayout({
  form,
  context,
  preserveSplit = false,
  testId,
}: {
  form: ReactNode;
  context?: ReactNode;
  preserveSplit?: boolean;
  testId?: string;
}) {
  const split = Boolean(context) || preserveSplit;
  return (
    <Box
      data-testid={testId}
      onKeyDown={paymentShortcut}
      sx={(theme) => ({
        display: "grid",
        gridTemplateColumns: {
          xs: "minmax(0, 1fr)",
          lg: split ? "minmax(0, 7fr) minmax(0, 5fr)" : "minmax(0, 1fr)",
        },
        ...(split ? {} : { maxWidth: 640 }),
        gap: { xs: 1.5, md: 2 },
        alignItems: "start",
        [theme.breakpoints.down("sm")]: {
          "& > .MuiPaper-outlined:has(.rd-stepper-form)": {
            p: 0,
            border: 0,
            bgcolor: "transparent",
          },
        },
      })}
    >
      {form}
      {context}
    </Box>
  );
}

export function PaymentOverview({
  reportHref,
  children,
  testId,
}: {
  amount?: number;
  balance?: { available: number; held: number };
  reportHref: string;
  loading: boolean;
  children?: ReactNode;
  testId?: string;
}) {
  const hasContent = Children.toArray(children).length > 0;
  return (
    <Stack
      component="section"
      aria-label="Service overview"
      data-testid={testId}
      spacing={2}
      sx={{ minWidth: 0 }}
    >
      <Stack
        direction="row"
        justifyContent={hasContent ? "space-between" : "flex-end"}
        alignItems="center"
        gap={1}
      >
        {hasContent && (
          <Typography component="h2" variant="subtitle2">
            Overview
          </Typography>
        )}
        <Button
          component="a"
          href={reportHref}
          data-testid={testId ? `${testId}-reports` : undefined}
          variant="text"
          size="small"
          endIcon={<ArrowForwardOutlined fontSize="small" />}
          sx={{ flexShrink: 0, whiteSpace: "nowrap" }}
        >
          View reports
        </Button>
      </Stack>
      {children}
    </Stack>
  );
}

export function PaymentAmountField({
  value,
  inputProps,
  label = "Amount (₹)",
  available,
  balanceSlot,
  testId,
  ...props
}: TextFieldProps & { available?: number; balanceSlot?: ReactNode; testId?: string }) {
  const [revealed, setRevealed] = useState(false);
  const input = typeof value === "string" ? value.trim() : "";
  const words = /^\d+(\.\d{1,2})?$/.test(input)
    ? amountInWords(Math.round(Number(input) * 100))
    : undefined;
  return (
    <Stack spacing={1}>
      <TextField
        {...props}
        value={value}
        fullWidth
        label={label}
        autoComplete="off"
        inputProps={{
          inputMode: "decimal",
          ...inputProps,
          "data-testid": testId ?? inputProps?.["data-testid"],
        }}
        InputProps={{
          startAdornment: (
            <InputAdornment
              position="start"
              disableTypography
              sx={{
                fontWeight: 600,
                fontSize: "1rem",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              ₹
            </InputAdornment>
          ),
          sx: {
            "& .MuiInputBase-input": {
              fontWeight: 700,
              fontSize: { xs: "1.625rem", sm: "2rem" },
              fontVariantNumeric: "tabular-nums",
            },
          },
        }}
      />
      {balanceSlot ??
        (available !== undefined && (
          <Typography variant="body2" color="text.secondary" component="div">
            Available to spend{" "}
            <MaskedBalance
              amount={available}
              revealed={revealed}
              onToggle={() => setRevealed((v) => !v)}
              compact
            />
          </Typography>
        ))}
      {words && (
        <Typography variant="body2" color="text.secondary">
          {words}
        </Typography>
      )}
    </Stack>
  );
}

export function PaymentBreakdown({
  amount,
  fee,
  total = amount,
  testId,
}: {
  amount: number;
  fee?: number;
  total?: number;
  testId?: string;
}) {
  const rows = [
    { label: fee === undefined ? "Amount" : "Bill amount", value: amount },
    ...(fee === undefined ? [] : [{ label: "Convenience fee", value: fee }]),
    { label: "Collect from customer", value: total, emphasized: true },
    { label: "Wallet debit", value: total, emphasized: true },
  ];
  return <AmountBreakdown label="Payment breakdown" rows={rows} testId={testId} />;
}

/** Amounts in paise in one right-aligned column; emphasized rows are the totals. */
export function AmountBreakdown({
  label,
  rows,
  testId,
}: {
  label: string;
  rows: readonly { label: string; value: number; emphasized?: boolean }[];
  testId?: string;
}) {
  return (
    <Paper
      component="section"
      aria-label={label}
      data-testid={testId}
      variant="outlined"
      sx={{
        width: "100%",
        overflow: "hidden",
        borderRadius: "var(--rd-fx-radius-card)",
      }}
    >
      {rows.map(({ label, value, emphasized }, index) => {
        const prevEmphasized = index > 0 && Boolean(rows[index - 1]?.emphasized);
        const startTotals = Boolean(emphasized) && !prevEmphasized;
        return (
          <Box
            key={label}
            sx={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) auto",
              alignItems: "baseline",
              columnGap: 2,
              px: 2,
              py: emphasized ? 1.5 : 1,
              ...(index > 0 && {
                borderTop: 1,
                borderColor: startTotals ? "var(--rd-fx-border-strong)" : "divider",
              }),
              ...(emphasized && { bgcolor: "var(--rd-fx-surface-raised)" }),
            }}
          >
            <Typography
              variant="body2"
              fontWeight={emphasized ? 600 : undefined}
              sx={{ overflowWrap: "anywhere" }}
            >
              {label}
            </Typography>
            <Typography
              component="div"
              variant={emphasized ? "h5" : "body2"}
              sx={{
                textAlign: "right",
                whiteSpace: "nowrap",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              <Amount value={value / 100} />
            </Typography>
          </Box>
        );
      })}
    </Paper>
  );
}

export function PaymentDetails({
  title,
  rows,
  children,
}: {
  title: string;
  rows: Parameters<typeof KeyValueList>[0]["rows"];
  children?: ReactNode;
}) {
  return (
    <Paper
      variant="outlined"
      sx={{
        p: { xs: "var(--rd-fx-space-1)", sm: "18px 20px" },
        borderRadius: "var(--rd-fx-radius-card)",
      }}
    >
      <Typography component="h3" variant="subtitle2" sx={{ mb: 1 }}>
        {title}
      </Typography>
      <KeyValueList rows={rows} />
      {children}
    </Paper>
  );
}

export function maskPaymentAccount(value: string) {
  return value.length > 4 ? `•••• ${value.slice(-4)}` : "••••";
}
