import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import QRCode from "react-qr-code";
import { useStore } from "react-redux";
import {
  api,
  useGetDynamicQrQuery,
  useCancelUpiCollectionMutation,
  useGetUpiCollectionQuery,
  type createApiStore,
} from "@rd/api-client";
import { describeApiError, useLanguage, useLeaveGuard, useOutcomeSupport } from "@rd/platform";
import {
  Alert,
  BankMark,
  Box,
  Button,
  KeyValueList,
  Paper,
  Stack,
  StatusBadge,
  SupportStrip,
  tabularNumerals,
  TickMeter,
  Typography,
  useRemainingSeconds,
} from "@rd/ui";
import { upiMessages } from "./messages";
import { UpiReceipt } from "./UpiReceipt";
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
  merchant = false,
  onRetry,
}: {
  initial: Collection;
  frame: (form: ReactNode) => ReactNode;
  onDone: () => void;
  inHistory?: boolean;
  merchant?: boolean;
  onRetry?: () => void;
}) {
  const store = useStore() as ReturnType<typeof createApiStore>;
  const [local, setLocal] = useState<Collection>();
  const [failure, setFailure] = useState<string>();
  const [receipt, setReceipt] = useState(false);
  const [polling, setPolling] = useState(pollInterval(initial));
  const { language } = useLanguage();
  const msg = upiMessages[language];
  const cash = useGetUpiCollectionQuery(
    { id: initial.id },
    { pollingInterval: polling, skip: merchant },
  );
  const dynamic = useGetDynamicQrQuery(
    { id: initial.id },
    { pollingInterval: polling, skip: !merchant },
  );
  const polled = merchant ? dynamic : cash;
  const current =
    merchant && dynamic.currentData
      ? { ...dynamic.currentData, customerMobile: "" }
      : cash.currentData;
  const [cancel, cancelling] = useCancelUpiCollectionMutation();
  const collection = newest(initial, local, current) ?? initial;
  const { status } = collection;
  const [, setVisibilityTick] = useState(0);
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) setVisibilityTick((tick) => tick + 1);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);
  const expiresMs = Date.parse(collection.expiresAt);
  const createdMs = Date.parse(collection.createdAt);
  const remaining = useRemainingSeconds(status === "pending" ? expiresMs : 0);
  const totalSeconds =
    Number.isFinite(createdMs) && Number.isFinite(expiresMs) && expiresMs > createdMs
      ? Math.max(1, Math.round((expiresMs - createdMs) / 1000))
      : Math.max(1, remaining);
  const interval = pollInterval(collection);
  const unresolved = status === "pending" || status === "expired";
  const monitoringEnded = unresolved && interval === 0;
  const leaveGuard = useLeaveGuard(status === "pending", {
    title: "QR is still live",
    message:
      "This UPI QR is still live and the customer's payment may still arrive. You can reopen it from History while it is pending.",
    blockSearch: !inHistory,
  });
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

  const support = useOutcomeSupport();
  const done = merchant
    ? (
        {
          success: { title: msg.merchantPaid, severity: "success" },
          failed: { title: msg.merchantFailed, severity: "error" },
          expired: { title: msg.merchantExpired, severity: "warning" },
        } as const
      )[status as "success" | "failed" | "expired"]
    : outcome(collection);
  const detail = done && "detail" in done ? done.detail : undefined;
  const badge = statuses[status];
  const rows = [
    ...(!merchant
      ? [
          {
            label: "Customer mobile",
            value:
              inHistory && status !== "pending"
                ? collection.customerMobile
                : maskMobile(collection.customerMobile),
          },
          { label: "Cash to give", value: amountLabel(collection.amount) },
        ]
      : [{ label: msg.merchantFee, value: amountLabel(collection.fee) }]),
    { label: "Customer pays", value: amountLabel(collection.payable) },
    ...(collection.utr
      ? [
          {
            label: "UPI reference",
            value: collection.utr,
            copyText: collection.utr,
            copyTestId: "upi-qr-copy-reference",
          },
        ]
      : []),
  ];

  return frame(
    <Paper data-testid="upi-qr-result" variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
      <Stack spacing={2} alignItems="center">
        <Stack
          direction="row"
          gap={1}
          alignItems="center"
          justifyContent="space-between"
          data-testid={`upi-qr-status-${status}`}
          width="100%"
        >
          <Typography component="h2" variant="h6">
            {merchant ? msg.dynamic : "UPI QR"}
          </Typography>
          <StatusBadge status={badge.badge} label={badge.label} />
        </Stack>
        {status === "pending" ? (
          remaining > 0 ? (
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={2.5}
              alignItems={{ xs: "center", sm: "flex-start" }}
              width="100%"
            >
              <Box
                role="img"
                data-testid="upi-qr-image"
                aria-label={`UPI QR code for ${amountLabel(collection.payable)}`}
                sx={{
                  bgcolor: "common.white",
                  p: 2,
                  borderRadius: 2,
                  lineHeight: 0,
                  flexShrink: 0,
                }}
              >
                <QRCode value={collection.qrPayload} size={220} />
              </Box>
              <Stack spacing={1.5} sx={{ flex: 1, minWidth: 0, width: "100%" }}>
                <Typography variant="h4" component="p" fontWeight={700} sx={tabularNumerals}>
                  {amountLabel(collection.payable)}
                </Typography>
                <Stack spacing={0.75} data-testid="upi-qr-expiry-group">
                  <Typography
                    variant="h6"
                    component="p"
                    role="timer"
                    data-testid="upi-qr-timer"
                    fontWeight={700}
                    color={remaining <= 20 ? "warning.main" : "text.primary"}
                    sx={tabularNumerals}
                  >
                    {`Expires in ${clock(remaining)}`}
                  </Typography>
                  <TickMeter
                    label={msg.qrValidityRemaining}
                    value={remaining}
                    max={totalSeconds}
                    valueText={clock(remaining)}
                  />
                  {remaining <= 20 && (
                    <Typography
                      variant="body2"
                      fontWeight={600}
                      color="warning.main"
                      data-testid="upi-qr-expiring-soon"
                    >
                      {msg.qrExpiringSoon}
                    </Typography>
                  )}
                </Stack>
                <Box sx={{ width: "100%" }}>
                  <KeyValueList rows={rows} />
                </Box>
                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  flexWrap="wrap"
                  data-testid="upi-qr-scan-instructions"
                >
                  <Stack direction="row" spacing={0.5} alignItems="center" aria-hidden="true">
                    <BankMark name="HDFC Bank" code="HDFC" size="small" />
                    <BankMark name="ICICI Bank" code="ICIC" size="small" />
                    <BankMark name="State Bank of India" code="SBIN" size="small" />
                    <BankMark name="Paytm Payments Bank" code="PYTM" size="small" />
                  </Stack>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ flex: 1, minWidth: 180 }}
                  >
                    The customer scans this QR with any UPI app. Please do not refresh this page.
                  </Typography>
                </Stack>
              </Stack>
            </Stack>
          ) : (
            <>
              <Alert severity="warning" data-testid="upi-qr-validity-ended" sx={{ width: "100%" }}>
                Expired. Do not collect payment.
              </Alert>
              <Typography variant="h4" component="p" fontWeight={700} sx={tabularNumerals}>
                {amountLabel(collection.payable)}
              </Typography>
              <Stack spacing={0.75} width="100%" data-testid="upi-qr-expiry-group">
                <Typography
                  variant="h6"
                  component="p"
                  role="timer"
                  data-testid="upi-qr-timer"
                  fontWeight={700}
                  color="warning.main"
                  sx={tabularNumerals}
                >
                  QR validity ended
                </Typography>
                <TickMeter
                  label={msg.qrValidityRemaining}
                  value={0}
                  max={totalSeconds}
                  valueText={clock(0)}
                />
              </Stack>
            </>
          )
        ) : (
          (done || collection.message) && (
            <Alert
              data-testid={`upi-qr-outcome-${status}`}
              severity={done?.severity ?? "info"}
              sx={{ width: "100%" }}
            >
              {done && <Typography fontWeight={700}>{done.title}</Typography>}
              {(collection.message ?? detail) && (
                <Typography variant="body2">{collection.message ?? detail}</Typography>
              )}
            </Alert>
          )
        )}
        {!merchant && status === "pending" && remaining > 0 && (
          <Alert severity="warning" data-testid="upi-qr-cash-warning" sx={{ width: "100%" }}>
            Wait for confirmation before handing cash to the customer
          </Alert>
        )}
        {polled.isError && (
          <Alert
            severity="warning"
            data-testid="upi-qr-status-error"
            sx={{ width: "100%" }}
            action={
              <Button
                testId="upi-qr-check-again"
                disabled={polled.isFetching}
                onClick={() => void polled.refetch()}
              >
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
            data-testid="upi-qr-monitoring-ended"
            sx={{ width: "100%" }}
            action={
              inHistory || merchant ? (
                polled.isError ? undefined : (
                  <Button
                    testId="upi-qr-check-again"
                    disabled={polled.isFetching}
                    onClick={() => void polled.refetch()}
                  >
                    Check again
                  </Button>
                )
              ) : (
                <Button
                  testId="upi-qr-history"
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
        {(status !== "pending" || remaining === 0) && (
          <Box sx={{ width: "100%" }}>
            <KeyValueList rows={rows} />
          </Box>
        )}
        {failure && (
          <Alert severity="error" data-testid="upi-qr-error" sx={{ width: "100%" }}>
            {failure}
          </Alert>
        )}
        <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="flex-end" width="100%">
          {status === "pending" ? (
            <>
              {!merchant && (
                <Button
                  testId="upi-qr-cancel"
                  disabled={cancelling.isLoading}
                  onClick={() => void cancelQr()}
                >
                  {cancelling.isLoading ? "Cancelling…" : "Cancel QR"}
                </Button>
              )}
              {!merchant && remaining === 0 && (
                <Button testId="upi-qr-new" variant="contained" onClick={onDone}>
                  New QR
                </Button>
              )}
            </>
          ) : (
            <>
              {status === "success" && (
                <Button testId="upi-qr-receipt" onClick={() => setReceipt(true)}>
                  View receipt
                </Button>
              )}
              <Button
                testId="upi-qr-done"
                variant="contained"
                onClick={merchant && status !== "success" ? (onRetry ?? onDone) : onDone}
              >
                {inHistory
                  ? "Back to History"
                  : merchant
                    ? status === "success"
                      ? msg.merchantNew
                      : msg.merchantRetry
                    : status === "success"
                      ? "New withdrawal"
                      : "Start again"}
              </Button>
            </>
          )}
        </Stack>
        {status !== "success" && status !== "late_credited" && (
          <Box sx={{ width: "100%" }}>
            <SupportStrip {...support(collection.completedAt ?? collection.updatedAt)} />
          </Box>
        )}
      </Stack>
      {status === "success" && receipt && (
        <UpiReceipt merchant={merchant} collection={collection} onClose={() => setReceipt(false)} />
      )}
      {leaveGuard}
    </Paper>,
  );
}
