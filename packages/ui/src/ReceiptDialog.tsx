import {
  Button,
  DialogActions,
  DialogContent,
  GlobalStyles,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { BRAND } from "@rd/tokens";
import { Dialog } from "./Dialog";
import { ReceiptCard } from "./ReceiptCard";
import { formatDateTime } from "./format";
import { formatInr } from "./home";
import { paymentEnglish, useUiPaymentMessages } from "./payment-messages";

type ReceiptCardProps = Parameters<typeof ReceiptCard>[0];

export type ReceiptDialogProps = ReceiptCardProps & {
  open: boolean;
  onClose: () => void;
  shareText: string;
};

export const brandName = BRAND.name;

export function receiptShareText({
  brand,
  title,
  amount,
  rows,
  reference,
  completedAt,
  labels = paymentEnglish,
}: {
  brand: string;
  title: string;
  amount: number;
  rows: readonly (readonly [string, string])[];
  reference?: string;
  completedAt: string;
  labels?: Pick<typeof paymentEnglish, "amount" | "reference" | "completed">;
}) {
  return [
    `${brand} - ${title}`,
    `${labels.amount}: ${formatInr(amount / 100)}`,
    ...rows.map(([label, value]) => `${label}: ${value}`),
    ...(reference ? [`${labels.reference}: ${reference}`] : []),
    `${labels.completed}: ${formatDateTime(completedAt)}`,
  ].join("\n");
}

async function share(text: string) {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) throw error;
    }
    return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
}

export function ReceiptDialog({
  open,
  onClose,
  shareText,
  testId = "payment-receipt",
  ...card
}: ReceiptDialogProps) {
  const msg = useUiPaymentMessages();
  const fullScreen = useMediaQuery(useTheme().breakpoints.down("sm"));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={fullScreen}
      fullWidth
      maxWidth="sm"
      testId={`${testId}-dialog`}
      PaperProps={{ "aria-label": msg.paymentReceipt }}
      className="rd-receipt-dialog"
    >
      {open && (
        <GlobalStyles
          styles={{
            "@media print": {
              "body > *:not(.rd-receipt-dialog)": { display: "none !important" },
              ".rd-receipt-dialog": { position: "static !important", display: "block" },
              ".rd-receipt-dialog .MuiBackdrop-root, .rd-receipt-dialog [data-receipt-actions]": {
                display: "none !important",
              },
              ".rd-receipt-dialog .MuiDialog-container": {
                display: "block !important",
                height: "auto !important",
              },
              ".rd-receipt-dialog .MuiDialog-paper": {
                margin: "0 !important",
                maxWidth: "none !important",
                maxHeight: "none !important",
                overflow: "visible !important",
                boxShadow: "none !important",
                backgroundColor: "white !important",
                color: "black !important",
              },
              ".rd-receipt-dialog .MuiDialogContent-root": { overflow: "visible !important" },
            },
          }}
        />
      )}
      <DialogContent>
        <ReceiptCard {...card} testId={testId} />
      </DialogContent>
      <DialogActions data-receipt-actions>
        <Button data-testid={`${testId}-print`} onClick={() => window.print()}>
          {msg.print}
        </Button>
        <Button data-testid={`${testId}-share`} onClick={() => void share(shareText)}>
          {msg.shareOnWhatsApp}
        </Button>
        <Button data-testid={`${testId}-close`} variant="contained" onClick={onClose}>
          {msg.close}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
