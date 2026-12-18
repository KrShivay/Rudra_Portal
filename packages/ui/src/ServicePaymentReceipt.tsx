import { useId, type ReactNode } from "react";
import {
  Box,
  Button,
  DialogActions,
  DialogContent,
  DialogTitle,
  GlobalStyles,
  Stack,
  Typography,
} from "@mui/material";
import { Amount, formatInr } from "./Amount";
import { Dialog } from "./Dialog";
import { KeyValueList } from "./KeyValueList";
import { formatDateTime } from "./format";
import { usePaymentReceiptTitle } from "./messages";
import { brandName, receiptShareText } from "./ReceiptDialog";
import { StatusPill, type StatusPillProps } from "./StatusBadge";
import { SupportStrip, type OutcomeSupport } from "./SupportStrip";
import { monoSx } from "./theme";

const printStyles = {
  "@media print": {
    "body > *:not(.rd-service-payment-receipt), .rd-service-payment-receipt .MuiBackdrop-root, .rd-service-payment-receipt .MuiDialogActions-root":
      { display: "none !important" },
    ".rd-service-payment-receipt": { position: "static !important" },
    ".rd-service-payment-receipt .MuiDialog-container": { display: "block", height: "auto" },
    ".rd-service-payment-receipt .MuiDialogContent-root": { overflow: "visible" },
    ".rd-service-payment-receipt [data-outcome-title]": { display: "none" },
    ".rd-service-payment-receipt .MuiDialog-paper": {
      bgcolor: "white",
      color: "black",
      boxShadow: "none",
      m: 0,
      maxHeight: "none",
      overflow: "visible",
    },
  },
};

export function ServicePaymentReceipt({
  open,
  title,
  status,
  amount,
  recipient,
  shareRecipient,
  shareText: customShareText,
  id,
  timestamp,
  reference: suppliedReference,
  customerCollection = true,
  idLabel = "Transaction ID",
  invoiceLabel = "View receipt",
  wide,
  message,
  support,
  children,
  actions,
  statusAction,
  statusCheck,
  onInvoice,
  onClose,
  onNew,
  newLabel = "New transaction",
  testId = "payment-receipt",
}: {
  open: boolean;
  title?: string;
  status: StatusPillProps["status"];
  amount?: number;
  recipient?: ReactNode;
  shareRecipient?: string;
  shareText?: string;
  id?: string;
  timestamp?: string;
  reference?: { label: string; value: string };
  customerCollection?: boolean;
  idLabel?: string;
  invoiceLabel?: string;
  wide?: boolean;
  message?: string;
  support?: OutcomeSupport;
  children?: ReactNode;
  actions?: ReactNode;
  statusAction?: ReactNode;
  statusCheck?: { failed?: boolean; checking?: boolean; onCheck: () => void };
  onInvoice?: () => void;
  onClose: () => void;
  onNew?: () => void;
  newLabel?: string;
  testId?: string;
}) {
  const titleId = useId();
  const receiptTitle = usePaymentReceiptTitle();
  const reference = suppliedReference?.value === id ? undefined : suppliedReference;
  const pending = status === "pending";
  const resolvedStatusAction =
    statusAction ??
    (pending && statusCheck ? (
      <Button
        variant="contained"
        data-testid={`${testId}-check-status`}
        disabled={statusCheck.checking}
        onClick={statusCheck.onCheck}
        sx={{ flexBasis: "100%" }}
      >
        Check status
      </Button>
    ) : undefined);
  const success = status === "success";
  const canPrint = success || pending;
  const collect = success ? "Collected from customer" : "Collect from customer";
  const shareText =
    customShareText ??
    (customerCollection &&
      success &&
      timestamp &&
      shareRecipient &&
      amount !== undefined &&
      receiptShareText({
        brand: brandName,
        title: receiptTitle,
        amount,
        rows: [
          ["To", shareRecipient],
          ...(reference ? [[reference.label, reference.value] as const] : []),
          [collect, formatInr(amount / 100)],
        ],
        completedAt: timestamp,
      }));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby={titleId}
      testId={testId}
      fullWidth
      maxWidth={wide ? "sm" : "xs"}
      className="rd-service-payment-receipt"
      PaperProps={{
        sx: { borderRadius: "20px", maxWidth: wide ? 600 : 400, m: 2, width: "calc(100% - 32px)" },
      }}
      onKeyDown={(event) => {
        if (
          onNew &&
          event.key.toLowerCase() === "n" &&
          !event.repeat &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey
        ) {
          event.preventDefault();
          onNew();
        }
      }}
    >
      {open && canPrint && <GlobalStyles styles={printStyles} />}
      <DialogTitle id={titleId} variant="subtitle1" sx={{ textAlign: "center", pt: 2.5, pb: 0 }}>
        {title ? (
          <>
            <span data-outcome-title>{title}</span>
            <Box component="span" sx={{ display: "none", "@media print": { display: "inline" } }}>
              {receiptTitle}
            </Box>
          </>
        ) : (
          receiptTitle
        )}
      </DialogTitle>
      <DialogContent sx={{ px: { xs: 2, sm: 3 }, pt: 0.75 }}>
        <Stack gap={1.5}>
          <Stack
            gap={0.75}
            alignItems="center"
            sx={{
              textAlign: "center",
              pb: 1.5,
              borderBottom: "2px dashed",
              borderColor: "divider",
            }}
          >
            {amount !== undefined && (
              <Typography component="div" sx={{ fontSize: "1.75rem", lineHeight: 1.25 }}>
                <Amount value={amount / 100} variant="hero" />
              </Typography>
            )}
            {recipient && (
              <Typography variant="body2" color="text.secondary">
                to {recipient}
              </Typography>
            )}
            <Stack
              role="status"
              direction="row"
              flexWrap="wrap"
              gap={0.75}
              alignItems="center"
              justifyContent="center"
            >
              <StatusPill status={status} />
              {timestamp && !pending && (
                <Typography
                  component="time"
                  dateTime={timestamp}
                  variant="caption"
                  color="text.secondary"
                >
                  {formatDateTime(timestamp)}
                </Typography>
              )}
            </Stack>
          </Stack>
          <KeyValueList
            rows={[
              ...(id
                ? [
                    {
                      label: idLabel,
                      value: (
                        <Box component="span" sx={monoSx}>
                          {id}
                        </Box>
                      ),
                      copyText: id,
                    },
                  ]
                : []),
              ...(reference
                ? [
                    {
                      label: reference.label,
                      value: (
                        <Box component="span" sx={monoSx}>
                          {reference.value}
                        </Box>
                      ),
                      copyText: reference.value,
                    },
                  ]
                : []),
              ...(customerCollection && amount !== undefined
                ? [{ label: collect, value: <Amount value={amount / 100} /> }]
                : []),
            ]}
          />
          {pending && customerCollection && (
            <Box
              sx={{
                p: 1.5,
                border: 1,
                borderColor: "var(--rd-fx-status-pending-border)",
                bgcolor: "var(--rd-fx-status-pending-bg)",
                borderRadius: "12px",
              }}
            >
              <Typography variant="subtitle2" sx={{ color: "var(--rd-fx-status-pending-fg)" }}>
                Tell the customer
              </Typography>
              <Typography variant="body2">
                The payment is still processing. Check Today before trying again.
              </Typography>
            </Box>
          )}
          {message && (
            <Typography variant="body2" color="text.secondary">
              {message}
            </Typography>
          )}
          {pending && statusCheck?.failed && (
            <Typography role="alert" variant="body2">
              Couldn&apos;t get the latest status. Check again before retrying.
            </Typography>
          )}
          {children}
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{ flexWrap: "wrap", justifyContent: "center", gap: 0.5, px: 2, pb: 2 }}
        disableSpacing
      >
        {canPrint && (
          <Button data-testid={`${testId}-print`} variant="outlined" onClick={() => window.print()}>
            Print
          </Button>
        )}
        {shareText && (
          <Button
            data-testid={`${testId}-share`}
            variant="outlined"
            onClick={() =>
              window.open(
                `https://wa.me/?text=${encodeURIComponent(shareText)}`,
                "_blank",
                "noopener,noreferrer",
              )
            }
          >
            Share on WhatsApp
          </Button>
        )}
        {onInvoice && (
          <Button data-testid={`${testId}-invoice`} variant="outlined" onClick={onInvoice}>
            {invoiceLabel}
          </Button>
        )}
        {actions ?? (
          <Button data-testid={`${testId}-close`} onClick={onClose}>
            Close
          </Button>
        )}
        {onNew && (
          <Button
            data-testid={`${testId}-new`}
            variant={resolvedStatusAction ? "outlined" : "contained"}
            aria-keyshortcuts="N"
            onClick={onNew}
            sx={{ flexBasis: "100%", borderRadius: "var(--rd-fx-radius-pill)" }}
          >
            {newLabel}{" "}
            <Box component="kbd" aria-hidden="true" sx={{ ml: 1 }}>
              N
            </Box>
          </Button>
        )}
        {resolvedStatusAction}
      </DialogActions>
      {support && <SupportStrip {...support} />}
    </Dialog>
  );
}
