import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import QRCode from "react-qr-code";
import { useStore } from "react-redux";
import {
  api,
  useCancelUpiCollectionMutation,
  useGetUpiCollectionQuery,
  type createApiStore,
} from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  KeyValueList,
  Paper,
  ServicePaymentReceipt,
  Stack,
  StatusBadge,
  Typography,
  useRemainingSeconds,
} from "@rd/ui";
import { amountLabel, maskMobile, newest, pollInterval, statuses, type Collection } from "./upi";

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

// What the agent must do for each final status.
function outcome(collection: Collection) {
  switch (collection.status) {
    case "success":
      return {
        severity: "success",
        title: `Payment received. Give ${amountLabel(collection.amount)} cash to the customer.`,
        detail: `${amountLabel(collection.walletCredit ?? 0)} is credited to your wallet.`,
      } as const;
    case "failed":
      return {
        severity: "error",
        title: "Payment failed. Do not give cash.",
        detail: collection.reason?.message,
      } as const;
    case "expired":
      return {
        severity: "warning",
        title: "The QR expired. Do not give cash.",
      } as const;
    case "cancelled":
      return {
        severity: "info",
        title: "The QR was cancelled.",
        detail: "Nothing was collected.",
      } as const;
    case "late_refunded":
      return {
        severity: "warning",
        title: "Paid after the QR expired. Do not give cash.",
        detail: "The payment is refunded to the customer.",
      } as const;
    case "late_credited":
      return {
        severity: "warning",
        title: "Paid after the QR expired.",
        detail: `${amountLabel(collection.walletCredit ?? collection.payable)} is credited to your wallet. Check with the customer before giving cash.`,
      } as const;
    default:
      return undefined;
  }
}

export function QrPanel({
  initial,
  frame,
  onDone,
  inHistory = false,
}: {
  initial: Collection;
  frame: (form: ReactNode) => ReactNode;
  onDone: () => void;
  inHistory?: boolean;
}) {
  const store = useStore() as ReturnType<typeof createApiStore>;
  const [local, setLocal] = useState<Collection>();
  const [failure, setFailure] = useState<string>();
  const [receipt, setReceipt] = useState(false);
  const [polling, setPolling] = useState(pollInterval(initial));
  const polled = useGetUpiCollectionQuery({ id: initial.id }, { pollingInterval: polling });
  const [cancel, cancelling] = useCancelUpiCollectionMutation();
  const collection = newest(initial, local, polled.currentData) ?? initial;
  const { status } = collection;
  const remaining = useRemainingSeconds(Date.parse(collection.expiresAt));
  const interval = pollInterval(collection);
  const unresolved = status === "pending" || status === "expired";
  const monitoringEnded = unresolved && interval === 0;
  useEffect(() => {
    setPolling(interval);
    if (!interval) return;
    const deadline = Date.parse(collection.expiresAt) + 60_000;
    const timer = setTimeout(() => setPolling(0), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [interval, collection.expiresAt]);
  // A payment changes the wallet, statement and home figures.
  useEffect(() => {
    if (status === "success" || status === "late_credited")
      store.dispatch(api.util.invalidateTags([{ type: "Transaction", id: "LIST" }]));
  }, [status, store]);

  async function cancelQr() {
    setFailure(undefined);
    const result = await cancel({ id: collection.id });
    if ("error" in result) setFailure(describeApiError(result.error).message);
    else setLocal(result.data);
  }

  const done = outcome(collection);
  const badge = statuses[status];
  const rows = [
    {
      label: "Customer mobile",
      value:
        inHistory && status !== "pending"
          ? collection.customerMobile
          : maskMobile(collection.customerMobile),
    },
    { label: "Cash to give", value: amountLabel(collection.amount) },
    { label: "Customer pays", value: amountLabel(collection.payable) },
    ...(collection.utr
      ? [{ label: "UPI reference", value: collection.utr, copyText: collection.utr }]
      : []),
  ];

  return frame(
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
      <Stack spacing={2.5} alignItems="center">
        <Stack
          direction="row"
          gap={1}
          alignItems="center"
          justifyContent="space-between"
          width="100%"
        >
          <Typography component="h2" variant="h6">
            UPI QR
          </Typography>
          <StatusBadge status={badge.badge} label={badge.label} />
        </Stack>
        {status === "pending" ? (
          <>
            <Box
              role="img"
              aria-label={`UPI QR code for ${amountLabel(collection.payable)}`}
              sx={{ bgcolor: "common.white", p: 2, borderRadius: 2, lineHeight: 0 }}
            >
              <QRCode value={collection.qrPayload} size={220} />
            </Box>
            <Typography variant="h4" component="p" fontWeight={700}>
              {amountLabel(collection.payable)}
            </Typography>
            <Typography role="timer" color={remaining <= 20 ? "warning.main" : "text.secondary"}>
              {remaining > 0 ? `Expires in ${clock(remaining)}` : "QR validity ended"}
            </Typography>
            <Typography variant="body2" color="text.secondary" textAlign="center">
              The customer scans this QR with any UPI app. Please do not refresh this page.
            </Typography>
          </>
        ) : (
          done && (
            <Alert severity={done.severity} sx={{ width: "100%" }}>
              <Typography fontWeight={700}>{done.title}</Typography>
              {done.detail && <Typography variant="body2">{done.detail}</Typography>}
            </Alert>
          )
        )}
        {status === "pending" && (
          <Alert severity="warning" sx={{ width: "100%" }}>
            Wait for confirmation before handing cash to the customer
          </Alert>
        )}
        {polled.isError && (
          <Alert
            severity="warning"
            sx={{ width: "100%" }}
            action={
              <Button disabled={polled.isFetching} onClick={() => void polled.refetch()}>
                Check again
              </Button>
            }
          >
            Couldn't get the latest status
          </Alert>
        )}
        {monitoringEnded && (
          <Alert
            severity="info"
            sx={{ width: "100%" }}
            action={
              inHistory ? (
                polled.isError ? undefined : (
                  <Button disabled={polled.isFetching} onClick={() => void polled.refetch()}>
                    Check again
                  </Button>
                )
              ) : (
                <Button
                  component={Link}
                  to={`/upi?${new URLSearchParams({ tab: "history", id: collection.id })}`}
                >
                  View collection in History
                </Button>
              )
            }
          >
            Automatic status checks have ended.
          </Alert>
        )}
        <Box sx={{ width: "100%" }}>
          <KeyValueList rows={rows} />
        </Box>
        {failure && (
          <Alert severity="error" sx={{ width: "100%" }}>
            {failure}
          </Alert>
        )}
        <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="flex-end" width="100%">
          {status === "pending" ? (
            <Button disabled={cancelling.isLoading} onClick={() => void cancelQr()}>
              {cancelling.isLoading ? "Cancelling…" : "Cancel QR"}
            </Button>
          ) : (
            <>
              {status === "success" && (
                <Button onClick={() => setReceipt(true)}>View receipt</Button>
              )}
              <Button variant="contained" onClick={onDone}>
                {inHistory
                  ? "Back to History"
                  : status === "success"
                    ? "New withdrawal"
                    : "Start again"}
              </Button>
            </>
          )}
        </Stack>
      </Stack>
      {status === "success" && receipt && (
        <ServicePaymentReceipt
          open
          onClose={() => setReceipt(false)}
          title="UPI cash withdrawal"
          status="success"
          amount={collection.amount}
          id={collection.id}
          timestamp={collection.completedAt ?? collection.updatedAt}
          reference={collection.utr ? { label: "UPI reference", value: collection.utr } : undefined}
          customerCollection={false}
          wide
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
      )}
    </Paper>,
  );
}
