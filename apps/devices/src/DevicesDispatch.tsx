import { useEffect, useRef, useState } from "react";
import { TextField } from "@mui/material";
import { useStore } from "react-redux";
import {
  api,
  useListDeviceBookingsQuery,
  useListDeviceDispatchesQuery,
  useLookupDispatchRecipientMutation,
  type createApiStore,
  type GetDeviceDispatchApiResponse,
  type ListDeviceBookingsApiResponse,
  type LookupDispatchRecipientApiResponse,
} from "@rd/api-client";
import { describeApiError, extractFieldErrors, useLanguage, useOutcomeSupport } from "@rd/platform";
import {
  Alert,
  ApiOutcomeDialog,
  Button,
  EmptyState,
  KeyValueList,
  ResultDialog,
  SearchSelect,
  SensitiveInput,
  Skeleton,
  Stack,
  StepperForm,
  Typography,
  formatDateTime,
  useFieldErrors,
} from "@rd/ui";
import { deviceStatusMessages } from "./device-status-messages";
import { dispatchDevices } from "./dispatch-submit";

type Order = ListDeviceBookingsApiResponse["items"][number];
type Field = "bookingId" | "mobile" | "shippingDetails" | "quantity" | "tpin";
const prefix = "devices-dispatch";
const mobilePattern = /^[6-9]\d{9}$/;
const shippingPattern = /^[ -~]{1,500}$/;

export default function DevicesDispatch({ active = true }: { active?: boolean }) {
  const { language } = useLanguage();
  const msg = deviceStatusMessages[language];
  const support = useOutcomeSupport();
  const store = useStore() as ReturnType<typeof createApiStore>;
  const fields = useFieldErrors<Field>();
  const [step, setStep] = useState(0);
  const [order, setOrder] = useState<Order | null>(null);
  const [mobile, setMobile] = useState("");
  const [shippingDetails, setShipping] = useState("");
  const [quantity, setQuantity] = useState("");
  const [tpin, setTpin] = useState("");
  const [tpinKey, setTpinKey] = useState(0);
  const [recipient, setRecipient] = useState<
    LookupDispatchRecipientApiResponse & { mobile: string }
  >();
  const [receipt, showReceipt] = useState<GetDeviceDispatchApiResponse>();
  const [feedback, setFeedback] = useState<{
    message: string;
    requestId?: string;
    pending?: boolean;
  }>();
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [orderCursor, setOrderCursor] = useState<string>();
  const [pages, setPages] = useState<string[]>([]);
  const key = useRef("");
  const inFlight = useRef(false);
  const lookupSeq = useRef(0);
  const latestMobile = useRef(mobile);
  const wasActive = useRef(active);
  const orders = useListDeviceBookingsQuery({ cursor: orderCursor });
  const history = useListDeviceDispatchesQuery({ cursor: pages.at(-1) });
  const [lookup] = useLookupDispatchRecipientMutation();
  const options = (orders.currentData?.items ?? []).filter(
    (item) => (item.remainingQuantity ?? 0) > 0,
  );
  const hasOtherOrderPages = Boolean(orderCursor || orders.currentData?.nextCursor);
  const emptyOrdersPage = Boolean(orders.currentData && !options.length);
  const isGlobalEmptyOrders =
    emptyOrdersPage && !orders.currentData?.items.length && !hasOtherOrderPages;

  useEffect(() => {
    if (wasActive.current && !active) {
      setTpin("");
      setTpinKey((count) => count + 1);
      fields.clearError("tpin");
    }
    wasActive.current = active;
  }, [active, fields]);

  function record(dispatch: GetDeviceDispatchApiResponse) {
    showReceipt(dispatch);
    setFeedback(undefined);
    setPending(false);
    key.current = "";
    lookupSeq.current += 1;
    latestMobile.current = "";
    setStep(0);
    setOrder(null);
    setMobile("");
    setShipping("");
    setQuantity("");
    setRecipient(undefined);
    void orders.refetch();
    void history.refetch();
  }

  async function review() {
    if (
      !fields.validate(() => ({
        bookingId: order ? undefined : msg.orderError,
        mobile: mobilePattern.test(mobile) ? undefined : msg.mobileError,
        shippingDetails: shippingPattern.test(shippingDetails.trim())
          ? undefined
          : msg.shippingError,
        quantity:
          /^\d+$/.test(quantity) &&
          Number(quantity) >= 1 &&
          Number(quantity) <= (order?.remainingQuantity ?? 0)
            ? undefined
            : msg.quantityError,
      }))
    )
      return false;
    const requestedMobile = mobile;
    const seq = ++lookupSeq.current;
    const call = lookup({ body: { mobile: requestedMobile } });
    try {
      const found = await call.unwrap();
      if (seq !== lookupSeq.current || latestMobile.current !== requestedMobile) return false;
      setRecipient({ ...found, mobile: requestedMobile });
      key.current = crypto.randomUUID();
      return true;
    } catch (error) {
      if (seq !== lookupSeq.current || latestMobile.current !== requestedMobile) return false;
      const failure = describeApiError(error, language);
      if ((error as { status?: number }).status === 404)
        fields.setFieldError("mobile", failure.message);
      else setFeedback(failure);
      return false;
    } finally {
      call.reset();
    }
  }

  async function submit() {
    if (!order || !recipient || recipient.mobile !== mobile || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const task = store.dispatch(
        dispatchDevices({
          "idempotency-key": key.current,
          body: {
            bookingId: order.id,
            recipientId: recipient.id,
            shippingDetails: shippingDetails.trim(),
            quantity: Number(quantity),
            tpin,
          },
        }),
      );
      setTpin("");
      const dispatch = await task;
      if (dispatch.status === "pending") {
        setPending(true);
        setFeedback({ message: dispatch.message, requestId: dispatch.requestId, pending: true });
      } else {
        record(dispatch);
      }
    } catch (error) {
      const failure = describeApiError(error, language);
      const { status, data } = error as { status?: number; data?: { code?: string } };
      if (typeof status !== "number" || status >= 500 || data?.code === "REQUEST_IN_PROGRESS") {
        setPending(true);
        setFeedback({ message: msg.waiting, requestId: failure.requestId, pending: true });
      } else {
        const validation = extractFieldErrors<Field>(error);
        if (validation && !pending) {
          if (Object.keys(validation).some((field) => field !== "tpin")) {
            setStep(0);
            void orders.refetch();
          }
          fields.showErrors(validation);
        } else setFeedback(failure);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function check() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const { dispatch } = await store
        .dispatch(
          api.endpoints.findDeviceDispatch.initiate(
            { key: key.current },
            { subscribe: false, forceRefetch: true },
          ),
        )
        .unwrap();
      if (dispatch) record(dispatch);
      else setFeedback({ message: msg.waiting, pending: true });
    } catch (error) {
      setFeedback(describeApiError(error, language));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function readReceipt(id: string) {
    try {
      showReceipt(
        await store
          .dispatch(api.endpoints.getDeviceDispatch.initiate({ id }, { subscribe: false }))
          .unwrap(),
      );
    } catch (error) {
      setFeedback(describeApiError(error, language));
    }
  }

  const input = (
    name: Exclude<Field, "bookingId">,
    value: string,
    change: (value: string) => void,
    maxLength: number,
  ) => ({
    label: msg[name],
    value,
    name,
    autoComplete: "off",
    error: fields.errorFor(name),
    helperText: fields.helperFor(name),
    inputProps: {
      maxLength,
      inputMode: name === "shippingDetails" ? ("text" as const) : ("numeric" as const),
      "data-testid": `${prefix}-${name === "shippingDetails" ? "shipping" : name}-input`,
    },
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const nextValue =
        name === "shippingDetails" ? event.target.value : event.target.value.replace(/\D/g, "");
      if (name === "mobile") {
        lookupSeq.current += 1;
        latestMobile.current = nextValue;
        setRecipient(undefined);
      }
      change(nextValue);
      fields.clearError(name);
    },
  });

  return (
    <Stack spacing={3} data-testid={prefix}>
      <Stack ref={fields.formRef}>
        <StepperForm
          testId={`${prefix}-form`}
          activeStep={step}
          onStepChange={(next) => {
            setTpin("");
            setStep(next);
          }}
          onSubmit={() => void submit()}
          submitLabel={pending ? msg.retry : msg.submit}
          nextLabel={msg.next}
          busy={busy}
          backDisabled={pending || busy}
          steps={[
            {
              label: msg.dispatch,
              validate: review,
              content: (
                <>
                  {orders.isError ? (
                    <Alert
                      data-testid={`${prefix}-orders-error`}
                      severity="error"
                      action={
                        <Button
                          data-testid={`${prefix}-orders-retry`}
                          onClick={() => void orders.refetch()}
                        >
                          {msg.reload}
                        </Button>
                      }
                    >
                      {msg.unavailable}
                    </Alert>
                  ) : !orders.currentData ? (
                    <Skeleton data-testid={`${prefix}-orders-loading`} />
                  ) : (
                    emptyOrdersPage && (
                      <EmptyState
                        testId={`${prefix}-orders-empty`}
                        title={isGlobalEmptyOrders ? msg.noOrders : msg.noOrdersOnPage}
                      >
                        {!isGlobalEmptyOrders && hasOtherOrderPages
                          ? msg.noOrdersOnPageHelp
                          : undefined}
                      </EmptyState>
                    )
                  )}
                  <SearchSelect<Order>
                    label={msg.order}
                    name="bookingId"
                    testId={`${prefix}-order`}
                    value={order}
                    options={options}
                    getOptionKey={(item) => item.id}
                    getOptionLabel={(item) =>
                      `${item.model.name} · ${item.id} · ${item.remainingQuantity}`
                    }
                    onChange={(item) => {
                      setOrder(item);
                      fields.clearError("bookingId");
                    }}
                    error={fields.errorFor("bookingId")}
                    helperText={fields.helperFor("bookingId")}
                  />
                  <Stack direction="row" gap={1}>
                    {orderCursor && (
                      <Button
                        data-testid={`${prefix}-orders-first`}
                        onClick={() => setOrderCursor(undefined)}
                      >
                        {msg.first}
                      </Button>
                    )}
                    {orders.currentData?.nextCursor && (
                      <Button
                        data-testid={`${prefix}-orders-next`}
                        onClick={() => setOrderCursor(orders.currentData?.nextCursor ?? undefined)}
                      >
                        {msg.more}
                      </Button>
                    )}
                  </Stack>
                  <TextField {...input("mobile", mobile, setMobile, 10)} />
                  <TextField {...input("shippingDetails", shippingDetails, setShipping, 500)} />
                  <TextField {...input("quantity", quantity, setQuantity, 2)} />
                </>
              ),
            },
            {
              label: msg.submit,
              validate: () =>
                fields.validate(() => ({ tpin: /^\d{6}$/.test(tpin) ? undefined : msg.tpinError })),
              content: (
                <>
                  <Stack data-testid={`${prefix}-review`}>
                    <KeyValueList
                      rows={[
                        { label: msg.recipient, value: recipient?.name },
                        { label: msg.mobile, value: recipient?.mobile },
                        { label: msg.device, value: order?.model.name },
                        { label: msg.shippingDetails, value: shippingDetails },
                        { label: msg.quantity, value: quantity },
                      ]}
                    />
                  </Stack>
                  <SensitiveInput
                    key={tpinKey}
                    {...input("tpin", tpin, setTpin, 6)}
                    testId={`${prefix}-tpin-input`}
                    disabled={busy}
                  />
                  {pending && (
                    <Button
                      data-testid={`${prefix}-check`}
                      disabled={busy}
                      onClick={() => void check()}
                    >
                      {msg.check}
                    </Button>
                  )}
                </>
              ),
            },
          ]}
        />
      </Stack>
      <Stack data-testid={`${prefix}-history`} spacing={1}>
        <Typography variant="h3">{msg.dispatched}</Typography>
        {history.isError ? (
          <Alert
            data-testid={`${prefix}-history-error`}
            severity="error"
            action={
              <Button
                data-testid={`${prefix}-history-retry`}
                onClick={() => void history.refetch()}
              >
                {msg.reload}
              </Button>
            }
          >
            {msg.unavailable}
          </Alert>
        ) : !history.currentData ? (
          <Skeleton data-testid={`${prefix}-history-loading`} />
        ) : !history.currentData.items.length ? (
          <EmptyState testId={`${prefix}-history-empty`} title={msg.noDispatches} />
        ) : (
          history.currentData.items.map((row) => (
            <Stack
              direction="row"
              gap={1}
              flexWrap="wrap"
              key={row.id}
              data-testid={`${prefix}-row-${row.id}`}
            >
              <Typography>
                {row.device} · {row.recipientName} · {row.quantity} ·{" "}
                {formatDateTime(row.createdAt)}
              </Typography>
              <Button
                data-testid={`${prefix}-receipt-${row.id}`}
                onClick={() => void readReceipt(row.id)}
              >
                {msg.details}
              </Button>
            </Stack>
          ))
        )}
        <Stack direction="row" gap={1}>
          {pages.length > 0 && (
            <Button
              data-testid={`${prefix}-history-previous`}
              onClick={() => setPages(pages.slice(0, -1))}
            >
              {msg.previous}
            </Button>
          )}
          {history.currentData?.nextCursor && (
            <Button
              data-testid={`${prefix}-history-next`}
              onClick={() => setPages([...pages, history.currentData!.nextCursor!])}
            >
              {msg.more}
            </Button>
          )}
        </Stack>
      </Stack>
      {feedback && (
        <ApiOutcomeDialog
          open
          testId={`${prefix}-outcome`}
          title={msg.dispatch}
          message={feedback.message}
          severity={feedback.pending ? "pending" : "error"}
          support={support(undefined, feedback.requestId)}
          onClose={() => setFeedback(undefined)}
        />
      )}
      {receipt && (
        <ResultDialog
          open
          testId={`${prefix}-receipt`}
          status="success"
          title={msg.details}
          message={receipt.message}
          support={support()}
          onClose={() => showReceipt(undefined)}
          actions={[{ id: "close", label: msg.close, onClick: () => showReceipt(undefined) }]}
        >
          <KeyValueList
            rows={[
              { label: msg.reference, value: receipt.id },
              { label: msg.order, value: receipt.bookingId },
              { label: msg.device, value: receipt.device },
              { label: msg.recipient, value: receipt.recipientName },
              { label: msg.quantity, value: receipt.quantity },
              { label: msg.shippingDetails, value: receipt.shippingDetails },
              { label: msg.date, value: formatDateTime(receipt.createdAt) },
            ]}
          />
        </ResultDialog>
      )}
    </Stack>
  );
}
