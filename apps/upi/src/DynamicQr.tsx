import { useState, type ReactNode } from "react";
import { useDispatch } from "react-redux";
import {
  type createApiStore,
  useGetDynamicQrLimitsQuery,
  type GetDynamicQrLimitsApiResponse,
} from "@rd/api-client";
import { describeApiError, extractFieldErrors, useLanguage, useLeaveGuard } from "@rd/platform";
import {
  Alert,
  Button,
  EmptyState,
  KeyValueList,
  Paper,
  PaymentAmountField,
  Stack,
  TpinDialog,
  Typography,
  useFieldErrors,
} from "@rd/ui";
import { createQr } from "./createQr";
import { upiMessages } from "./messages";
import { QrPanel } from "./QrPanel";
import { amountLabel, parseRupees, type Collection } from "./upi";
import { useQrSubmit } from "./useQrSubmit";

type Frame = (form: ReactNode) => ReactNode;

export function DynamicQr({ frame }: { frame: Frame }) {
  const query = useGetDynamicQrLimitsQuery(undefined, { refetchOnMountOrArgChange: true });
  const { language } = useLanguage();
  const msg = upiMessages[language];
  const [active, setActive] = useState<Collection>();
  const [retryAmount, setRetryAmount] = useState<number>();
  if (active)
    return (
      <QrPanel
        key={active.id}
        initial={active}
        merchant
        frame={frame}
        onDone={() => setActive(undefined)}
        onRetry={() => {
          setRetryAmount(active.amount);
          setActive(undefined);
        }}
      />
    );
  if (query.currentData)
    return frame(
      <DynamicQrForm
        limits={query.currentData}
        initial={retryAmount}
        onCreated={(collection) => {
          setRetryAmount(undefined);
          setActive(collection);
        }}
      />,
    );
  return query.isError ? (
    <EmptyState
      testId="upi-dynamic-unavailable"
      title={msg.merchantUnavailable}
      actionLabel={msg.retry}
      onAction={() => void query.refetch()}
    />
  ) : (
    <Typography role="status" data-testid="upi-dynamic-loading">
      {msg.merchantLoading}
    </Typography>
  );
}

function DynamicQrForm({
  limits,
  initial,
  onCreated,
}: {
  limits: GetDynamicQrLimitsApiResponse;
  initial?: number;
  onCreated: (collection: Collection) => void;
}) {
  const { language } = useLanguage();
  const msg = upiMessages[language];
  const [amount, setAmount] = useState(initial === undefined ? "" : String(initial / 100));
  const [failure, setFailure] = useState<string>();
  const [attempt, setAttempt] = useState<{ amount: number; payable: number }>();
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const fields = useFieldErrors<"amount">();
  const amountHint = msg.merchantAmountHint(
    amountLabel(limits.minAmount),
    amountLabel(limits.maxAmount),
    amountLabel(limits.step),
  );
  const paise = parseRupees(amount) ?? 0;
  const submit = useQrSubmit(
    async (tpin, key) => {
      if (!attempt) return;
      onCreated(
        await dispatch(
          createQr(
            {
              kind: "dynamic",
              body: { ...attempt, tpin },
            },
            key,
          ),
        ),
      );
    },
    (error) => {
      const mapped = extractFieldErrors<"amount">(error);
      if (mapped?.amount) fields.showErrors({ amount: mapped.amount });
      else setFailure(describeApiError(error).message);
    },
  );
  const leaveGuard = useLeaveGuard(Boolean(amount) || submit.dialog.open || submit.uncertain, {
    blockSearch: true,
  });
  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
      <Stack
        component="form"
        data-testid="upi-dynamic-form"
        ref={fields.formRef}
        noValidate
        spacing={2}
        onSubmit={(event) => {
          event.preventDefault();
          setFailure(undefined);
          if (submit.uncertain) {
            submit.open();
            return;
          }
          if (
            fields.validate(() => ({
              amount: !amount
                ? msg.merchantAmount
                : paise < limits.minAmount || paise > limits.maxAmount || paise % limits.step !== 0
                  ? msg.amountRange(
                      amountLabel(limits.minAmount),
                      amountLabel(limits.maxAmount),
                      amountLabel(limits.step),
                    )
                  : undefined,
            }))
          ) {
            setAttempt({ amount: paise, payable: paise + limits.fee });
            submit.open();
          }
        }}
      >
        <PaymentAmountField
          testId="upi-dynamic-amount"
          name="amount"
          value={amount}
          disabled={submit.uncertain || submit.dialog.open}
          onChange={(event) => {
            setAmount(event.target.value);
            fields.clearError("amount");
          }}
          error={fields.errorFor("amount")}
          helperText={fields.helperFor("amount", amountHint)}
          inputProps={{ inputMode: "decimal", autoComplete: "off" }}
        />
        <KeyValueList
          rows={[
            {
              label: msg.merchantFee,
              value: amountLabel(
                submit.uncertain && attempt ? attempt.payable - attempt.amount : limits.fee,
              ),
            },
            ...(paise
              ? [
                  {
                    label: msg.payable,
                    value: amountLabel(
                      submit.uncertain && attempt ? attempt.payable : paise + limits.fee,
                    ),
                  },
                ]
              : []),
          ]}
        />
        {submit.uncertain && (
          <Alert severity="warning" data-testid="upi-dynamic-unknown">
            {msg.merchantUnknown}
          </Alert>
        )}
        {failure && (
          <Alert severity="error" data-testid="upi-dynamic-error">
            {failure}
          </Alert>
        )}
        <Button
          testId="upi-dynamic-submit"
          type="submit"
          variant="contained"
          disabled={submit.dialog.open}
        >
          {msg.generateQr}
        </Button>
      </Stack>
      {submit.dialog.open && <TpinDialog {...submit.dialog} testId="upi-dynamic-tpin" />}
      {leaveGuard}
    </Paper>
  );
}
