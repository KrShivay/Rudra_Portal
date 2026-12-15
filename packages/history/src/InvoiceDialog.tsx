import { useEffect, useId, useRef } from "react";
import {
  Box,
  Button,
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
  useGetCmsPaymentQuery,
  useGetLicPaymentQuery,
  useGetNetworkTransferQuery,
  useGetPgPaymentQuery,
  useGetTransactionQuery,
  useGetUpiCollectionQuery,
  useListBbpsCategoriesQuery,
  type GetTransactionApiResponse,
} from "@rd/api-client";
import {
  brandName,
  Dialog,
  EmptyState,
  formatDate,
  formatDateTime,
  KeyValueList,
  PortalBrand,
  ReceiptDialog,
  receiptShareText,
  ServicePaymentReceipt,
  StatusBadge,
  tabularNumerals,
} from "@rd/ui";
import { ServicePaymentResult } from "./ServicePaymentResult";
import { amountLabel, modeLabels, statuses } from "./labels";
import { receiptContent } from "./receiptContent";
import type { ReportRow, ReportService, ReportState } from "./reportColumns";

type PaymentService = Exclude<ReportService, "credit">;
type CoreService = "upi" | "pg" | "insurance" | "cms" | "network";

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

function ReceiptFallbackDialog({
  loading,
  onRetry,
  onClose,
}: {
  loading: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <DialogTitle id={titleId}>Receipt</DialogTitle>
      <DialogContent>
        {loading ? (
          <Box role="status" aria-label="Loading receipt">
            <Skeleton height={80} />
          </Box>
        ) : (
          <Stack alignItems="center">
            <EmptyState title="Receipt unavailable" />
            <Button onClick={onRetry} size="small" variant="outlined">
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

function fallback(
  query: { isFetching: boolean; isUninitialized: boolean; refetch: () => unknown },
  onClose: () => void,
) {
  return (
    <ReceiptFallbackDialog
      loading={query.isFetching || query.isUninitialized}
      onRetry={() => void query.refetch()}
      onClose={onClose}
    />
  );
}

function PaymentInvoice({
  service,
  id,
  settlementRow,
  onClose,
}: {
  service: Exclude<PaymentService, CoreService>;
  id: string;
  settlementRow?: ReportRow;
  onClose: () => void;
}) {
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
    rows.push(
      ["Transaction ID", detail.id],
      ["Date & time (IST)", formatDateTime(detail.createdAt)],
    );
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

  return fallback(query, onClose);
}

function UpiInvoice({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useGetUpiCollectionQuery({ id }, { refetchOnMountOrArgChange: true });
  const collection = query.currentData;
  if (!collection) return fallback(query, onClose);
  const status =
    collection.status === "late_refunded"
      ? "reversed"
      : collection.status === "late_credited"
        ? "success"
        : collection.status === "expired" || collection.status === "cancelled"
          ? "failed"
          : collection.status;
  const message =
    collection.status === "late_refunded"
      ? "Paid after the QR expired; refunded to the customer."
      : collection.status === "late_credited"
        ? `Paid after the QR expired; ${amountLabel(collection.walletCredit ?? collection.payable)} credited to your wallet.`
        : collection.reason?.message;
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      title="UPI cash withdrawal"
      status={status}
      amount={collection.amount}
      id={collection.id}
      timestamp={collection.completedAt ?? collection.updatedAt}
      reference={collection.utr ? { label: "UPI reference", value: collection.utr } : undefined}
      customerCollection={false}
      wide
      message={message}
    >
      <KeyValueList
        rows={[
          { label: "Customer mobile", value: collection.customerMobile },
          { label: "Customer fee", value: amountLabel(collection.fee) },
          { label: "Paid by customer", value: amountLabel(collection.payable) },
          { label: "Commission", value: amountLabel(collection.commission) },
          { label: "Wallet credit", value: amountLabel(collection.walletCredit ?? 0) },
        ]}
      />
    </ServicePaymentReceipt>
  );
}

function PgInvoice({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useGetPgPaymentQuery({ id }, { refetchOnMountOrArgChange: true });
  const payment = query.currentData;
  if (!payment) return fallback(query, onClose);
  const method = payment.card ? `${payment.card.network} ${payment.card.type}` : "Net banking";
  const destination = payment.accountLast4
    ? `Bank account ending in ${payment.accountLast4}`
    : "Agent wallet";
  const success = payment.status === "success" && Boolean(payment.completedAt);
  const title = success ? "Card payments receipt" : "Card payment";
  const rows: [string, string][] = [
    ["Method", method],
    ["Gateway fee", amountLabel(payment.fee)],
    ["Net settlement", amountLabel(payment.settlementAmount)],
    ["Destination", destination],
    ...(payment.providerRef
      ? [["Gateway reference", payment.providerRef] as [string, string]]
      : []),
  ];
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      title={title}
      status={payment.status === "expired" ? "failed" : payment.status}
      amount={payment.amount}
      id={payment.id}
      idLabel="Payment ID"
      timestamp={payment.completedAt ?? payment.createdAt}
      customerCollection={false}
      reference={
        payment.providerRef ? { label: "Gateway reference", value: payment.providerRef } : undefined
      }
      message={
        payment.reason === "SESSION_EXPIRED"
          ? "The payment session expired."
          : payment.reason === "PAYMENT_DECLINED"
            ? "The payment was declined."
            : undefined
      }
      shareText={
        success && payment.completedAt
          ? receiptShareText({
              brand: brandName,
              title,
              rows,
              amount: payment.amount,
              reference: payment.id,
              completedAt: payment.completedAt,
            })
          : undefined
      }
    >
      <KeyValueList
        rows={[
          { label: "Method", value: method },
          { label: "Gateway fee", value: amountLabel(payment.fee) },
          { label: "Net settlement", value: amountLabel(payment.settlementAmount) },
          { label: "Destination", value: destination },
        ]}
      />
    </ServicePaymentReceipt>
  );
}

function InsuranceInvoice({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useGetLicPaymentQuery({ id }, { refetchOnMountOrArgChange: true });
  const payment = query.currentData;
  if (!payment) return fallback(query, onClose);
  return (
    <ServicePaymentResult
      initial={payment}
      invoice={payment.status === "success"}
      onClose={onClose}
      tag="Insurance"
      useGetQuery={useGetLicPaymentQuery}
      paymentTitle="LIC premium payment"
      receiptTitle="LIC premium receipt"
      referenceLabel="LIC reference"
      declinedMessage="LIC declined this payment."
      receiptRows={(item) => [
        { label: "Policy number", value: item.policyNumber },
        { label: "Premium", value: amountLabel(item.amount) },
        { label: "Service fee", value: amountLabel(item.fee) },
      ]}
    />
  );
}

function CmsInvoice({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useGetCmsPaymentQuery({ id }, { refetchOnMountOrArgChange: true });
  const payment = query.currentData;
  if (!payment) return fallback(query, onClose);
  return (
    <ServicePaymentResult
      initial={payment}
      invoice={payment.status === "success"}
      onClose={onClose}
      tag="Cms"
      useGetQuery={useGetCmsPaymentQuery}
      paymentTitle="Cash collection payment"
      receiptTitle="Cash collection receipt"
      referenceLabel="Provider reference"
      declinedMessage="The biller declined this payment."
      receiptRows={(item) => [
        { label: "Biller", value: item.billerName },
        { label: "Customer reference", value: item.reference },
        { label: "Collected amount", value: amountLabel(item.amount) },
        { label: "Service fee", value: amountLabel(item.fee) },
      ]}
    />
  );
}

function NetworkInvoice({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useGetNetworkTransferQuery({ id }, { refetchOnMountOrArgChange: true });
  const transfer = query.currentData;
  if (!transfer) return fallback(query, onClose);
  const title = transfer.kind === "credit" ? "Credit to network" : "Inter-network transfer";
  const sent = transfer.direction === "sent";
  const success = transfer.status === "success" && Boolean(transfer.completedAt);
  const rows: [string, string][] = [
    [sent ? "Recipient" : "Sender", transfer.counterparty.name ?? transfer.counterparty.id],
    [sent ? "Recipient ID" : "Sender ID", transfer.counterparty.id],
    ...(transfer.counterparty.mobile
      ? [["Mobile number", transfer.counterparty.mobile] as [string, string]]
      : []),
    ["Amount", amountLabel(transfer.amount)],
    ...(sent ? [["Service fee", amountLabel(transfer.fee)] as [string, string]] : []),
    ...(transfer.remarks ? [["Remarks", transfer.remarks] as [string, string]] : []),
  ];
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      title={success ? title + " receipt" : title}
      status={transfer.status}
      amount={transfer.total}
      id={transfer.id}
      idLabel="Transfer ID"
      timestamp={transfer.completedAt ?? transfer.createdAt}
      customerCollection={false}
      message={
        transfer.status === "pending"
          ? "The transfer is processing."
          : transfer.reason === "INSUFFICIENT_BALANCE"
            ? "Insufficient available wallet balance."
            : transfer.reason === "PARTNER_DECLINED"
              ? "The transfer was declined."
              : undefined
      }
      shareText={
        success && transfer.completedAt
          ? receiptShareText({
              brand: brandName,
              title,
              rows,
              amount: transfer.total,
              reference: transfer.id,
              completedAt: transfer.completedAt,
            })
          : undefined
      }
    >
      <KeyValueList rows={rows.map(([label, value]) => ({ label, value }))} />
    </ServicePaymentReceipt>
  );
}

function CreditInvoice({ row, onClose }: { row: ReportRow; onClose: () => void }) {
  const title = "Credit request slip";
  const details = [
    ["Company account", row.companyAccount ?? "—"],
    ["Mode", row.mode ? modeLabels[row.mode] : "—"],
    ["UTR", row.utr ?? "—"],
    ["Deposit date", row.depositDate ? formatDate(row.depositDate) : "—"],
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
  switch (props.service) {
    case "upi":
      return <UpiInvoice key={id} id={id} onClose={props.onClose} />;
    case "pg":
      return <PgInvoice key={id} id={id} onClose={props.onClose} />;
    case "insurance":
      return <InsuranceInvoice key={id} id={id} onClose={props.onClose} />;
    case "cms":
      return <CmsInvoice key={id} id={id} onClose={props.onClose} />;
    case "network":
      return <NetworkInvoice key={id} id={id} onClose={props.onClose} />;
    default:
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
}
