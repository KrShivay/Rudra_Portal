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
import { useUiPaymentMessages } from "./payment-messages";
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
  idLabel,
  invoiceLabel,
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
  newLabel,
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
  const msg = useUiPaymentMessages();
  const receiptTitle = msg.paymentReceipt;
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
        {msg.checkStatus}
      </Button>
    ) : undefined);
  const success = status === "success";
  const canPrint = success || pending;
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
          [msg.shareTo, shareRecipient],
          ...(reference ? [[reference.label, reference.value] as const] : []),
          [msg.collectedFromCustomer, formatInr(amount / 100)],
        ],
        completedAt: timestamp,
        labels: msg,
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
        sx: {
          borderRadius: "var(--rd-fx-radius-card)",
          maxWidth: wide ? 600 : 400,
          m: 2,
          width: "calc(100% - 32px)",
        },
      }}
      onKeyDown={(event) => {
        if (
          onNew &&
          !pending &&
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
                {msg.receiptTo} {recipient}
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
                      label: idLabel ?? msg.transactionId,
                      value: (
                        <Box component="span" sx={monoSx}>
                          {id}
                        </Box>
                      ),
                      copyText: id,
                      copyTestId: `${testId}-copy-id`,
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
                      copyTestId: `${testId}-copy-reference`,
                    },
                  ]
                : []),
              ...(customerCollection && success && amount !== undefined
                ? [{ label: msg.collectedFromCustomer, value: <Amount value={amount / 100} /> }]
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
                borderRadius: "var(--rd-fx-radius-tile)",
              }}
            >
              <Typography variant="subtitle2" sx={{ color: "var(--rd-fx-status-pending-fg)" }}>
                {msg.tellCustomer}
              </Typography>
              <Typography variant="body2">{msg.paymentStillProcessing}</Typography>
            </Box>
          )}
          {message && (
            <Typography variant="body2" color="text.secondary">
              {message}
            </Typography>
          )}
          {pending && statusCheck?.failed && (
            <Typography role="alert" variant="body2">
              {customerCollection ? msg.statusCheckFailedToday : msg.statusCheckFailed}
            </Typography>
          )}
          {children}
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{
          flexWrap: "wrap",
          justifyContent: "center",
          gap: 1,
          px: 2,
          pb: 2,
          "& .MuiButton-root": { borderRadius: "var(--rd-fx-radius-control)" },
        }}
        disableSpacing
      >
        {canPrint && (
          <Button data-testid={`${testId}-print`} variant="outlined" onClick={() => window.print()}>
            {msg.print}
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
            {msg.shareOnWhatsApp}
          </Button>
        )}
        {onInvoice && (
          <Button data-testid={`${testId}-invoice`} variant="outlined" onClick={onInvoice}>
            {invoiceLabel ?? msg.viewReceipt}
          </Button>
        )}
        {actions ?? (
          <Button data-testid={`${testId}-close`} onClick={onClose}>
            {msg.close}
          </Button>
        )}
        {onNew && !pending && (
          <Button
            data-testid={`${testId}-new`}
            variant={resolvedStatusAction ? "outlined" : "contained"}
            aria-keyshortcuts="N"
            onClick={onNew}
            endIcon={
              <Box
                component="kbd"
                aria-hidden="true"
                sx={{
                  display: { xs: "none", sm: "inline" },
                  "@media (hover: none) and (pointer: coarse)": { display: "none" },
                }}
              >
                N
              </Box>
            }
            sx={{ flexBasis: "100%" }}
          >
            {newLabel ?? msg.newTransaction}
          </Button>
        )}
        {resolvedStatusAction}
      </DialogActions>
      {support && <SupportStrip {...support} />}
    </Dialog>
  );
}
