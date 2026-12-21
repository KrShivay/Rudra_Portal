import { useId } from "react";
import { Link } from "react-router-dom";
import { DialogActions, DialogContent, DialogTitle, GlobalStyles } from "@mui/material";
import { useLanguage } from "@rd/platform";
import { InvoiceDialog } from "@rd/history";
import {
  Amount,
  Box,
  Button,
  CopyButton,
  Dialog,
  Stack,
  StatusPill,
  SupportStrip,
  TpinDialog,
  Typography,
  brandName,
  formatDateTime,
  monoSx,
  receiptShareText,
  usePaymentReceiptTitle,
} from "@rd/ui";
import type { useDmtPayment } from "./DmtPayment";
import {
  amountLabel,
  modeLabel,
  reasonText,
  type Beneficiary,
  type Mode,
  type Quote,
  type Sender,
} from "./dmt";
import { dmtMessages } from "./messages";
import { TransferChunks } from "./TransferChunks";
import { maskedNumber } from "./SenderCard";

export const pendingCooldownMessage =
  "New transfers to this beneficiary are paused for 10 minutes to avoid charging the customer twice.";

const printStyles = {
  "@media print": {
    "body > *:not(.rd-dmt-receipt), .rd-dmt-receipt .MuiBackdrop-root, .rd-dmt-receipt .MuiDialogActions-root":
      { display: "none !important" },
    ".rd-dmt-receipt": { position: "static !important" },
    ".rd-dmt-receipt [data-outcome-title]": { display: "none" },
    ".rd-dmt-receipt .MuiDialog-container": { display: "block", height: "auto" },
    ".rd-dmt-receipt .MuiDialog-paper": {
      bgcolor: "white",
      color: "black",
      boxShadow: "none",
      m: 0,
      maxHeight: "none",
      overflow: "visible",
    },
  },
};

export function TransferPaymentStatus({
  payment,
  quote,
  sender,
  beneficiary,
  mode,
  coolingDown,
  onNew,
}: {
  payment: ReturnType<typeof useDmtPayment>;
  quote: Quote;
  sender: Sender;
  beneficiary: Beneficiary;
  mode: Mode;
  coolingDown: boolean;
  onNew: () => void;
}) {
  const titleId = useId();
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  const { money, result, outcome, error, invoiceId, setInvoiceId } = payment;
  const pending = outcome === "pending";
  const success = outcome === "success";
  const status = result?.state === "reversed" ? "reversed" : outcome;
  const chunks = result?.dmtChunks;
  const mixed = chunks?.some(({ state }) => state !== "success");
  const title =
    status === "reversed"
      ? "Transfer reversed"
      : success
        ? mixed
          ? msg.partialSuccess
          : "Transfer successful"
        : pending
          ? result
            ? "Transfer pending"
            : "Transfer status unknown"
          : "Transfer failed";
  const name = beneficiary.verifiedName || beneficiary.name;
  const maskedAccount = maskedNumber(beneficiary.accountMasked);
  const bank = beneficiary.bankName;
  const recipient = (
    <>
      {name} · {bank}{" "}
      <Box component="span" sx={monoSx}>
        {maskedAccount}
      </Box>
    </>
  );
  const receipt = result?.dmtReceipt;
  const reference = receipt?.bankRef ?? result?.partnerRef;
  const timestamp = result?.completedAt ?? result?.createdAt;
  const receiptTitle = usePaymentReceiptTitle();
  const rows = [
    ["Sender", sender.name],
    ["Mode", modeLabel[mode]],
    ...(reference && reference !== receipt?.utr && reference !== result?.id
      ? [["Bank ref / RRN", reference] as const]
      : []),
    ...(receipt?.utr && receipt.utr !== result?.id ? [["UTR", receipt.utr] as const] : []),
    ...(quote.fee ? [["Customer fee", amountLabel(quote.fee)] as const] : []),
    [success ? "Collected from customer" : "Collect from customer", amountLabel(quote.total)],
  ] as const;
  const shareText =
    success &&
    receipt &&
    receiptShareText({
      brand: brandName,
      title: receiptTitle,
      amount: quote.amount,
      rows: [["Beneficiary", name], ["Bank", bank], ["Account", maskedAccount], ...rows],
      completedAt: receipt.completedAt,
    });

  return (
    <>
      <TpinDialog
        {...money.dialogProps}
        testId="dmt-transfer-tpin"
        onCancel={payment.cancelTpin}
        summary={
          <Stack gap={1.25}>
            <Typography fontWeight={600}>
              Sending {amountLabel(quote.amount)} to {recipient}
            </Typography>
            <Stack direction="row" gap={1} flexWrap="wrap">
              {(
                [
                  ["Mode", modeLabel[mode]],
                  ["Collect from customer", amountLabel(quote.total)],
                ] as const
              ).map(([label, value]) => (
                <Stack
                  key={label}
                  sx={{
                    flex: "1 0 auto",
                    px: 1.25,
                    py: 0.75,
                    bgcolor: "background.paper",
                    border: 1,
                    borderColor: "divider",
                    borderRadius: "10px",
                  }}
                >
                  <Typography variant="caption" color="text.secondary">
                    {label}
                  </Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {value}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </Stack>
        }
      />
      {outcome && (
        <Dialog
          testId="dmt-transfer-result"
          open={payment.resultOpen}
          onClose={payment.closeResult}
          aria-labelledby={titleId}
          fullWidth
          maxWidth="xs"
          scroll={payment.support ? "body" : "paper"}
          className="rd-dmt-receipt"
          PaperProps={{
            sx: { borderRadius: "20px", maxWidth: 400, m: 2, width: "calc(100% - 32px)" },
          }}
          onKeyDown={(event) => {
            if (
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
          {payment.resultOpen && <GlobalStyles styles={printStyles} />}
          <DialogTitle
            id={titleId}
            variant="subtitle1"
            sx={{ textAlign: "center", pt: 2.5, pb: 0 }}
          >
            <span data-outcome-title>{title}</span>
            <Box component="span" sx={{ display: "none", "@media print": { display: "inline" } }}>
              {receiptTitle}
            </Box>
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
                <Typography component="div" sx={{ fontSize: "1.75rem", lineHeight: 1.25 }}>
                  <Amount value={quote.amount / 100} variant="hero" />
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  to {recipient}
                </Typography>
                <Stack
                  role="status"
                  direction="row"
                  flexWrap="wrap"
                  gap={0.75}
                  alignItems="center"
                  justifyContent="center"
                >
                  <StatusPill status={status} />
                  {pending
                    ? payment.lastCheckedAt && (
                        <Typography variant="caption" color="text.secondary">
                          Last checked{" "}
                          {formatDateTime(new Date(payment.lastCheckedAt).toISOString())}
                        </Typography>
                      )
                    : timestamp && (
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

              <Stack component="dl" gap={0.75} sx={{ m: 0 }}>
                {result && (
                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    flexWrap="wrap"
                    columnGap={1}
                  >
                    <Typography
                      component="dt"
                      variant="caption"
                      color="text.secondary"
                      fontWeight={600}
                    >
                      Transaction ID
                    </Typography>
                    <Stack
                      component="dd"
                      direction="row"
                      alignItems="center"
                      flexWrap="wrap"
                      sx={{ m: 0, minWidth: 0 }}
                    >
                      <Typography variant="caption" sx={{ ...monoSx, overflowWrap: "anywhere" }}>
                        {result.id}
                      </Typography>
                      <CopyButton
                        testId="dmt-transfer-result-copy-id"
                        text={result.id}
                        label="Copy transaction ID"
                      />
                    </Stack>
                  </Stack>
                )}
                {rows.map(([label, value]) => (
                  <Stack
                    key={label}
                    direction="row"
                    justifyContent="space-between"
                    alignItems="baseline"
                    flexWrap="wrap"
                    columnGap={1}
                  >
                    <Typography
                      component="dt"
                      variant="body2"
                      color="text.secondary"
                      fontWeight={600}
                    >
                      {label}
                    </Typography>
                    <Typography
                      component="dd"
                      variant="body2"
                      fontWeight={400}
                      sx={{ m: 0, overflowWrap: "anywhere", ...(label === "UTR" && monoSx) }}
                    >
                      {value}
                    </Typography>
                  </Stack>
                ))}
              </Stack>

              {chunks && result && <TransferChunks clientRef={result.id} chunks={chunks} />}
              {pending && !chunks && (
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
                    {result
                      ? "Check the transfer status before sending again."
                      : "We couldn't confirm the transfer and don't have a transaction ID yet. Check Transfer history before sending again."}
                  </Typography>
                </Box>
              )}
              {pending && payment.statusCheckFailed && (
                <Typography role="alert" variant="body2">
                  Couldn't get the latest status. Check again before sending.
                </Typography>
              )}
              {coolingDown && (
                <Typography variant="caption" color="text.secondary">
                  {pendingCooldownMessage}
                </Typography>
              )}
              {(result?.message || (!success && (payment.failureMessage || !pending))) && (
                <Typography
                  variant="body2"
                  sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                >
                  {result?.message ??
                    payment.failureMessage ??
                    error ??
                    (result && reasonText(result))}
                </Typography>
              )}
            </Stack>
          </DialogContent>
          <DialogActions
            sx={{ flexWrap: "wrap", justifyContent: "center", gap: 0.5, px: 2, pb: 2 }}
          >
            {!chunks && (success || pending) && (
              <Button
                testId="dmt-transfer-result-print"
                variant="outlined"
                onClick={() => window.print()}
              >
                Print
              </Button>
            )}
            {shareText && (
              <Button
                variant="outlined"
                testId="dmt-transfer-result-share"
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
            {!chunks && result && (success || pending) && (
              <Button
                testId="dmt-transfer-result-invoice"
                variant="outlined"
                onClick={() => setInvoiceId(result.id)}
              >
                Invoice
              </Button>
            )}
            <Button testId="dmt-transfer-result-close" onClick={payment.closeResult}>
              Close
            </Button>
            <Button
              variant={pending ? "outlined" : "contained"}
              aria-keyshortcuts="N"
              testId="dmt-transfer-result-new"
              onClick={onNew}
              endIcon={<kbd aria-hidden="true">N</kbd>}
              sx={{ flexBasis: "100%", borderRadius: "var(--rd-fx-radius-pill)" }}
            >
              New transfer
            </Button>
            {pending &&
              !chunks &&
              (result ? (
                <Button
                  variant="contained"
                  disabled={payment.checkingStatus}
                  testId="dmt-transfer-result-check"
                  onClick={payment.checkStatus}
                  sx={{ flexBasis: "100%" }}
                >
                  Check status
                </Button>
              ) : (
                <Button
                  component={Link}
                  testId="dmt-transfer-result-history"
                  to="/dmt?tab=today"
                  variant="contained"
                  sx={{ flexBasis: "100%" }}
                >
                  Check Transfer history
                </Button>
              ))}
          </DialogActions>
          {payment.support && <SupportStrip {...payment.support} />}
        </Dialog>
      )}
      {invoiceId && (
        <InvoiceDialog service="bc" id={invoiceId} onClose={() => setInvoiceId(undefined)} />
      )}
    </>
  );
}
