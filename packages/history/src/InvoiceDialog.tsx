import { useHistoryMessages, type HistoryMessages } from "./i18n";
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
  useGetDynamicQrQuery,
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
  statusLabel,
  tabularNumerals,
} from "@rd/ui";
import { ServicePaymentResult } from "./ServicePaymentResult";
import { amountLabel, modeLabels } from "./labels";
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
  testId,
  title,
  amount,
  status,
  rows,
  shareText,
  onClose,
}: {
  testId?: string;
  title: string;
  amount: number;
  status: ReportState;
  rows: readonly SlipRow[];
  shareText?: string;
  onClose: () => void;
}) {
  const msg = useHistoryMessages();
  const titleId = useId();

  return (
    <Dialog
      testId={testId && `${testId}-dialog`}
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
          data-testid={testId}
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
                  {msg.status}
                </Typography>
                <StatusBadge status={status} label={statusLabel(status, msg.language)} />
              </Stack>
            </Stack>
            <KeyValueList
              rows={rows.map(([label, value], index) => ({
                label,
                value,
                copyText:
                  value !== "—" &&
                  [msg.reference, msg.transactionId, msg.requestId, msg.utr].includes(label)
                    ? value
                    : undefined,
                copyTestId: testId && `${testId}-copy-${index}`,
              }))}
            />
          </Stack>
        </Paper>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap" }}>
        <Button data-testid={testId && `${testId}-print`} onClick={() => window.print()}>
          {msg.print}
        </Button>
        {shareText && (
          <Button
            data-testid={testId && `${testId}-share`}
            onClick={() =>
              window.open(
                `https://wa.me/?text=${encodeURIComponent(shareText)}`,
                "_blank",
                "noopener,noreferrer",
              )
            }
          >
            {msg.shareWhatsApp}
          </Button>
        )}
        <Button data-testid={testId && `${testId}-close`} variant="contained" onClick={onClose}>
          {msg.close}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const reasonsFor = (msg: HistoryMessages) =>
  ({
    INSUFFICIENT_BALANCE: msg.insufficientBalance,
    LIMIT_EXCEEDED: msg.limitExceeded,
    PARTNER_DECLINED: msg.partnerDeclined,
    PARTNER_TIMEOUT: msg.partnerTimeout,
    PARTNER_REVERSED: msg.partnerReversed,
    DEADLINE_EXCEEDED: msg.deadlineExceeded,
    UTR_NOT_FOUND: msg.utrNotFound,
    AMOUNT_MISMATCH: msg.amountMismatch,
    DUPLICATE_UTR: msg.duplicateUtr,
    CANCELLED: msg.cancelled,
    CORE_REJECTED: msg.coreRejected,
    CORE_UNAVAILABLE: msg.coreUnavailable,
  }) satisfies Record<NonNullable<GetTransactionApiResponse["reason"]>["code"], string>;

function ReceiptFallbackDialog({
  loading,
  onRetry,
  onClose,
}: {
  loading: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  const msg = useHistoryMessages();
  const titleId = useId();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <DialogTitle id={titleId}>{msg.receipt}</DialogTitle>
      <DialogContent>
        {loading ? (
          <Box role="status" aria-label={msg.loadingReceipt}>
            <Skeleton height={80} />
          </Box>
        ) : (
          <Stack alignItems="center">
            <EmptyState title={msg.receiptUnavailable} />
            <Button onClick={onRetry} size="small" variant="outlined">
              {msg.retry}
            </Button>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{msg.close}</Button>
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
  const msg = useHistoryMessages();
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
    detail?.state === "success" ? receiptContent[service](detail, msg, categoryName) : undefined;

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
    if (detail.reason)
      rows.push([msg.reason, reasonsFor(msg)[detail.reason.code] ?? detail.reason.code]);
    rows.push([msg.transactionId, detail.id], [msg.dateTime, formatDateTime(detail.createdAt)]);
    if (detail.partnerRef) rows.push([msg.reference, detail.partnerRef]);
    if (settlementRow?.accountNumber) rows.push([msg.accountNumber, settlementRow.accountNumber]);
    if (settlementRow?.utr) rows.push([msg.utr, settlementRow.utr]);
    return (
      <SlipDialog
        title={msg.transactionStatus}
        amount={detail.amount}
        status={detail.state}
        rows={rows}
        onClose={onClose}
      />
    );
  }

  return fallback(query, onClose);
}

function UpiInvoice({
  id,
  merchant,
  onClose,
}: {
  id: string;
  merchant: boolean;
  onClose: () => void;
}) {
  const msg = useHistoryMessages();
  const cash = useGetUpiCollectionQuery(
    { id },
    { skip: merchant, refetchOnMountOrArgChange: true },
  );
  const dynamic = useGetDynamicQrQuery(
    { id },
    { skip: !merchant, refetchOnMountOrArgChange: true },
  );
  const query = merchant ? dynamic : cash;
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
    collection.status === "late_refunded" ? msg.lateRefunded : collection.reason?.message;
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      title={status === "success" ? undefined : merchant ? msg.dynamicQr : msg.upiWithdrawal}
      status={status}
      amount={collection.amount}
      id={collection.id}
      timestamp={collection.completedAt ?? collection.updatedAt}
      reference={collection.utr ? { label: msg.upiReference, value: collection.utr } : undefined}
      customerCollection={false}
      wide
      message={message}
    >
      <KeyValueList
        rows={[
          ...(!merchant && cash.currentData
            ? [{ label: msg.customerMobile, value: cash.currentData.customerMobile }]
            : []),
          ...(collection.fee
            ? [
                {
                  label: merchant ? msg.merchantFee : msg.customerFee,
                  value: amountLabel(collection.fee),
                },
              ]
            : []),
          { label: msg.paidByCustomer, value: amountLabel(collection.payable) },
        ]}
      />
    </ServicePaymentReceipt>
  );
}

function PgInvoice({ id, onClose }: { id: string; onClose: () => void }) {
  const msg = useHistoryMessages();
  const query = useGetPgPaymentQuery({ id }, { refetchOnMountOrArgChange: true });
  const payment = query.currentData;
  if (!payment) return fallback(query, onClose);
  const method = payment.card ? `${payment.card.network} ${payment.card.type}` : msg.netBanking;
  const success = payment.status === "success" && Boolean(payment.completedAt);
  const providerRef = payment.providerRef !== payment.id ? payment.providerRef : undefined;
  const rows: [string, string][] = [
    [msg.method, method],
    ...(payment.fee ? [[msg.gatewayFee, amountLabel(payment.fee)] as [string, string]] : []),
  ];
  if (payment.accountLast4)
    rows.push([msg.destination, msg.bankAccountEnding(payment.accountLast4)]);
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      title={success ? undefined : msg.cardPayment}
      status={payment.status === "expired" ? "failed" : payment.status}
      amount={payment.amount}
      id={payment.id}
      idLabel={msg.paymentId}
      timestamp={payment.completedAt ?? payment.createdAt}
      customerCollection={false}
      reference={providerRef ? { label: msg.gatewayReference, value: providerRef } : undefined}
      message={
        payment.reason === "SESSION_EXPIRED"
          ? msg.sessionExpired
          : payment.reason === "PAYMENT_DECLINED"
            ? msg.paymentDeclined
            : undefined
      }
      shareText={
        success && payment.completedAt
          ? receiptShareText({
              brand: brandName,
              title: msg.paymentReceipt,
              rows: providerRef ? [...rows, [msg.gatewayReference, providerRef]] : rows,
              amount: payment.amount,
              reference: payment.id,
              completedAt: payment.completedAt,
              labels: msg,
            })
          : undefined
      }
    >
      <KeyValueList rows={rows.map(([label, value]) => ({ label, value }))} />
    </ServicePaymentReceipt>
  );
}

function InsuranceInvoice({ id, onClose }: { id: string; onClose: () => void }) {
  const msg = useHistoryMessages();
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
      paymentTitle={msg.licPayment}
      referenceLabel={msg.licReference}
      declinedMessage={msg.licDeclined}
      receiptRows={(item) => [
        { label: msg.policyNumber, value: item.policyNumber },
        { label: msg.premium, value: amountLabel(item.amount) },
        ...(item.fee ? [{ label: msg.serviceFee, value: amountLabel(item.fee) }] : []),
      ]}
    />
  );
}

function CmsInvoice({ id, onClose }: { id: string; onClose: () => void }) {
  const msg = useHistoryMessages();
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
      paymentTitle={payment.kind === "cash_pickup" ? msg.cashPickup : msg.cashCollectionPayment}
      complaintService={payment.kind === "cash_pickup" ? "cms" : undefined}
      referenceLabel={msg.providerReference}
      declinedMessage={msg.billerDeclined}
      receiptRows={(item) => [
        ...(item.kind === "cash_pickup"
          ? [{ label: msg.employeeId, value: item.reference }]
          : [
              { label: msg.biller, value: item.billerName },
              { label: msg.customerReference, value: item.reference },
            ]),
        { label: msg.collectedAmount, value: amountLabel(item.amount) },
        ...(item.fee ? [{ label: msg.serviceFee, value: amountLabel(item.fee) }] : []),
      ]}
    />
  );
}

function NetworkInvoice({ id, onClose }: { id: string; onClose: () => void }) {
  const msg = useHistoryMessages();
  const query = useGetNetworkTransferQuery({ id }, { refetchOnMountOrArgChange: true });
  const transfer = query.currentData;
  if (!transfer) return fallback(query, onClose);
  const title =
    transfer.kind === "credit"
      ? msg.networkCredit
      : transfer.kind === "reversal"
        ? msg.networkReversal
        : msg.interNetwork;
  const sent = transfer.direction === "sent";
  const success = transfer.status === "success" && Boolean(transfer.completedAt);
  const rows: [string, string][] = [
    [sent ? msg.recipient : msg.sender, transfer.counterparty.name ?? transfer.counterparty.id],
    [sent ? msg.recipientId : msg.senderId, transfer.counterparty.id],
    ...(transfer.counterparty.mobile
      ? [[msg.mobileNumber, transfer.counterparty.mobile] as [string, string]]
      : []),
    [msg.amount, amountLabel(transfer.amount)],
    ...(sent && transfer.fee
      ? [[msg.serviceFee, amountLabel(transfer.fee)] as [string, string]]
      : []),
    ...(transfer.remarks ? [[msg.remarks, transfer.remarks] as [string, string]] : []),
  ];
  return (
    <ServicePaymentReceipt
      open
      onClose={onClose}
      title={success ? undefined : title}
      status={transfer.status}
      amount={transfer.total}
      id={transfer.id}
      idLabel={msg.transferId}
      timestamp={transfer.completedAt ?? transfer.createdAt}
      customerCollection={false}
      message={
        transfer.status === "pending"
          ? msg.transferProcessing
          : transfer.reason === "INSUFFICIENT_BALANCE"
            ? msg.insufficientAvailableBalance
            : transfer.reason === "PARTNER_DECLINED"
              ? msg.transferDeclined
              : undefined
      }
      shareText={
        success && transfer.completedAt
          ? receiptShareText({
              brand: brandName,
              title: msg.paymentReceipt,
              rows,
              amount: transfer.total,
              reference: transfer.id,
              completedAt: transfer.completedAt,
              labels: msg,
            })
          : undefined
      }
    >
      <KeyValueList rows={rows.map(([label, value]) => ({ label, value }))} />
    </ServicePaymentReceipt>
  );
}

function CreditInvoice({ row, onClose }: { row: ReportRow; onClose: () => void }) {
  const msg = useHistoryMessages();
  const title = msg.creditRequestSlip;
  const details = [
    [msg.companyAccount, row.companyAccount ?? "—"],
    [msg.mode, row.mode ? modeLabels(msg)[row.mode] : "—"],
    [msg.utr, row.utr ?? "—"],
    [msg.depositDate, row.depositDate ? formatDate(row.depositDate) : "—"],
  ] as const;
  const shareText = [
    `${brandName} - ${title}`,
    `${msg.amount}: ${amountLabel(row.amount)}`,
    ...details.map(([label, value]) => `${label}: ${value}`),
    `${msg.status}: ${statusLabel(row.state, msg.language)}`,
  ].join("\n");

  return (
    <SlipDialog
      testId="credit-request-slip"
      title={title}
      amount={row.amount}
      status={row.state}
      rows={[...details, [msg.requestId, row.id]]}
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
      return (
        <UpiInvoice
          key={id}
          id={id}
          merchant={props.row?.kind === "dynamic_qr"}
          onClose={props.onClose}
        />
      );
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
