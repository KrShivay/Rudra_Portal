import { useEffect, useId, useRef } from "react";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  GlobalStyles,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from "@mui/material";
import {
  useGetTransactionQuery,
  useListBbpsCategoriesQuery,
  type GetTransactionApiResponse,
} from "@rd/api-client";
import {
  brandName,
  EmptyState,
  formatIst,
  KeyValueList,
  PortalBrand,
  ReceiptDialog,
  StatusBadge,
  tabularNumerals,
} from "@rd/ui";
import { amountLabel, modeLabels, statuses } from "./labels";
import { receiptContent } from "./receiptContent";
import type { ReportRow, ReportService, ReportState } from "./reportColumns";

type PaymentService = Exclude<ReportService, "credit">;

export type InvoiceDialogProps = {
  onClose: () => void;
} & (
  | { service: ReportService; row: ReportRow; id?: never }
  | { service: PaymentService; id: string; row?: never }
);

type SlipRow = readonly [label: string, value: string];

function SlipDialog({
  title,
  amount,
  status,
  rows,
  shareText,
  onClose,
}: {
  title: string;
  amount: number;
  status: ReportState;
  rows: readonly SlipRow[];
  shareText?: string;
  onClose: () => void;
}) {
  const titleId = useId();

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="xs"
      aria-labelledby={titleId}
      className="rd-invoice-slip"
    >
      <GlobalStyles
        styles={{
          "@media print": {
            html: { colorScheme: "light !important" },
            "body > :not(.rd-invoice-slip), .rd-invoice-slip .MuiBackdrop-root, .rd-invoice-slip .MuiDialogActions-root":
              {
                display: "none !important",
              },
            ".rd-invoice-slip": { position: "static !important" },
            ".rd-invoice-slip .MuiDialog-container": { display: "block", height: "auto" },
            ".rd-invoice-slip .MuiDialog-paper": {
              backgroundColor: "Canvas",
              color: "CanvasText",
              boxShadow: "none",
              margin: 0,
              maxHeight: "none",
              maxWidth: "none",
              overflow: "visible",
            },
            ".rd-invoice-slip .MuiDialogContent-root": { overflow: "visible" },
          },
        }}
      />
      <DialogTitle id={titleId}>{title}</DialogTitle>
      <DialogContent>
        <Paper
          component="article"
          aria-labelledby={titleId}
          variant="outlined"
          sx={{
            p: 2,
            "@media print": {
              bgcolor: "white",
              borderColor: "black",
              breakInside: "avoid",
              "&, & *": { color: "black !important" },
            },
          }}
        >
          <Stack spacing={2}>
            <Box component="header" sx={{ pb: 2, borderBottom: 1, borderColor: "divider" }}>
              <PortalBrand />
            </Box>
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              flexWrap="wrap"
              gap={1}
            >
              <Typography component="p" variant="h2" sx={tabularNumerals}>
                {amountLabel(amount)}
              </Typography>
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Typography variant="caption" color="text.secondary">
                  Status
                </Typography>
                <StatusBadge status={status} />
              </Stack>
            </Stack>
            <KeyValueList
              rows={rows.map(([label, value]) => ({
                label,
                value,
                copyText:
                  value !== "—" && /(?:\breference|\bID|\bUTR)$/i.test(label) ? value : undefined,
              }))}
            />
          </Stack>
        </Paper>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap" }}>
        <Button onClick={() => window.print()}>Print</Button>
        {shareText && (
          <Button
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
        <Button variant="contained" onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const reasons = {
  INSUFFICIENT_BALANCE: "Insufficient wallet balance.",
  LIMIT_EXCEEDED: "The transaction exceeded the allowed limit.",
  PARTNER_DECLINED: "The payment partner declined the transaction.",
  PARTNER_TIMEOUT: "The payment partner did not respond in time.",
  PARTNER_REVERSED: "The payment partner reversed the transaction.",
  DEADLINE_EXCEEDED: "The request expired.",
  UTR_NOT_FOUND: "UTR not found.",
  AMOUNT_MISMATCH: "Amount mismatch.",
  DUPLICATE_UTR: "Duplicate reference.",
  CANCELLED: "The request was cancelled.",
  CORE_REJECTED: "The wallet service rejected the transaction.",
  CORE_UNAVAILABLE: "The wallet service was unavailable.",
} satisfies Record<NonNullable<GetTransactionApiResponse["reason"]>["code"], string>;

function PaymentInvoice({
  service,
  id,
  settlementRow,
  onClose,
}: {
  service: PaymentService;
  id: string;
  settlementRow?: ReportRow;
  onClose: () => void;
}) {
  const titleId = useId();
  const refreshedAt = useRef<string>();
  const query = useGetTransactionQuery(
    { id },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const detail = query.currentData?.service === service ? query.currentData : undefined;
  const bbpsReceipt = detail?.state === "success" ? detail.bbpsReceipt : undefined;
  const categories = useListBbpsCategoriesQuery(undefined, {
    skip: service !== "bbps" || !bbpsReceipt,
  });
  const categoryName = categories.currentData?.items.find(
    ({ code }) => code === bbpsReceipt?.category,
  )?.name;
  const receipt =
    detail?.state === "success" ? receiptContent[service](detail, categoryName) : undefined;

  // SSE can provide a successful transaction summary before its receipt is fetched.
  const missingReceiptAt = detail?.state === "success" && !receipt ? detail.updatedAt : undefined;
  const { isFetching, isError, refetch } = query;
  useEffect(() => {
    if (missingReceiptAt && !isFetching && !isError && refreshedAt.current !== missingReceiptAt) {
      refreshedAt.current = missingReceiptAt;
      void refetch();
    }
  }, [missingReceiptAt, isFetching, isError, refetch]);

  if (receipt) return <ReceiptDialog open onClose={onClose} {...receipt} />;

  if (detail && detail.state !== "success") {
    const rows: SlipRow[] = [];
    if (detail.reason) rows.push(["Reason", reasons[detail.reason.code] ?? detail.reason.code]);
    rows.push(["Transaction ID", detail.id], ["Date & time (IST)", formatIst(detail.createdAt)]);
    if (detail.partnerRef) rows.push(["Reference", detail.partnerRef]);
    if (settlementRow?.accountNumber) rows.push(["Account number", settlementRow.accountNumber]);
    if (settlementRow?.utr) rows.push(["UTR", settlementRow.utr]);
    return (
      <SlipDialog
        title="Transaction status"
        amount={detail.amount}
        status={detail.state}
        rows={rows}
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <DialogTitle id={titleId}>Receipt</DialogTitle>
      <DialogContent>
        {isFetching || query.isUninitialized ? (
          <Box role="status" aria-label="Loading receipt">
            <Skeleton height={80} />
          </Box>
        ) : (
          <Stack alignItems="center">
            <EmptyState title="Receipt unavailable" />
            <Button onClick={() => void refetch()} size="small" variant="outlined">
              Retry
            </Button>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}

function CreditInvoice({ row, onClose }: { row: ReportRow; onClose: () => void }) {
  const title = "Credit request slip";
  const details = [
    ["Company account", row.companyAccount ?? "—"],
    ["Mode", row.mode ? modeLabels[row.mode] : "—"],
    ["UTR", row.utr ?? "—"],
    ["Deposit date", row.depositDate ?? "—"],
  ] as const;
  const shareText = [
    `${brandName} - ${title}`,
    `Amount: ${amountLabel(row.amount)}`,
    ...details.map(([label, value]) => `${label}: ${value}`),
    `Status: ${statuses[row.state].label}`,
  ].join("\n");

  return (
    <SlipDialog
      title={title}
      amount={row.amount}
      status={row.state}
      rows={[...details, ["Request ID", row.id]]}
      shareText={shareText}
      onClose={onClose}
    />
  );
}

export function InvoiceDialog(props: InvoiceDialogProps) {
  if (props.service === "credit") return <CreditInvoice row={props.row} onClose={props.onClose} />;

  const id = props.row ? props.row.id : props.id;
  return (
    <PaymentInvoice
      key={id}
      service={props.service}
      id={id}
      settlementRow={props.service === "settlement" ? props.row : undefined}
      onClose={props.onClose}
    />
  );
}
