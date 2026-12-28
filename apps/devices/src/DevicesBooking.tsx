import { useRef, useState } from "react";
import { useStore } from "react-redux";
import { useNavigate } from "react-router-dom";
import { DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";
import {
  api,
  createDeviceBooking,
  type createApiStore,
  type DeviceBooking,
  type ListDeviceCatalogueApiResponse,
} from "@rd/api-client";
import {
  describeApiError,
  extractFieldErrors,
  useLanguage,
  useSession,
  useSessionActions,
} from "@rd/platform";
import { deviceStatusMessages } from "./device-status-messages";
import {
  Alert,
  Button,
  Dialog,
  Stack,
  TpinDialog,
  Typography,
  formatInr,
  useFieldErrors,
  useToast,
} from "@rd/ui";

export type DeviceModel = ListDeviceCatalogueApiResponse["items"][number];
const fields = ["recipient", "line1", "line2", "city", "state", "postalCode"] as const;
type Field = (typeof fields)[number];
const labels: Record<Field, string> = {
  recipient: "Recipient name",
  line1: "Address line 1",
  line2: "Address line 2 (optional)",
  city: "City",
  state: "State",
  postalCode: "PIN code",
};

function validate(
  values: Record<Field, string>,
  msg: { requiredError: string; postalCodeError: string },
) {
  const errors: Partial<Record<Field, string>> = {};
  for (const field of ["recipient", "line1", "city", "state"] as const)
    if (!values[field].trim()) errors[field] = msg.requiredError;
  if (!/^[1-9]\d{5}$/.test(values.postalCode.trim())) errors.postalCode = msg.postalCodeError;
  return errors;
}
const errorCode = (error: unknown) => (error as { data?: { code?: string } })?.data?.code;

export function DevicesBooking({
  model,
  onClose,
  onBooked,
}: {
  model: DeviceModel;
  onClose: () => void;
  onBooked: (booking: DeviceBooking) => void;
}) {
  const { language } = useLanguage();
  const msg = deviceStatusMessages[language];
  const session = useSession();
  const store = useStore() as ReturnType<typeof createApiStore>;
  const { notify } = useToast();
  const { refresh } = useSessionActions();
  const navigate = useNavigate();
  // The profile holds a name but no postal address, so only the recipient is prefilled.
  const [values, setValues] = useState<Record<Field, string>>({
    recipient: session.status === "active" ? session.agent.name : "",
    line1: "",
    line2: "",
    city: "",
    state: "",
    postalCode: "",
  });
  const [quantity, setQuantity] = useState(1);
  const {
    formRef,
    fieldProps,
    validate: runValidate,
    showErrors,
    clearError,
  } = useFieldErrors<Field>();
  const [step, setStep] = useState<"form" | "tpin">("form");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [tpinError, setTpinError] = useState<{ error: string; attemptsLeft?: number }>();
  // A retry of the same order reuses the key, so the BFF replays instead of booking twice.
  const attempt = useRef<{ payload: string; key: string }>();
  const total = model.total * quantity;

  function body() {
    const { line2, ...rest } = values;
    return {
      modelId: model.id,
      quantity,
      total,
      address: {
        ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v.trim()])),
        ...(line2.trim() ? { line2: line2.trim() } : {}),
      } as Omit<Record<Field, string>, "line2"> & { line2?: string },
    };
  }

  function review() {
    if (!runValidate(() => validate(values, msg))) return;
    const payload = JSON.stringify(body());
    if (attempt.current?.payload !== payload)
      attempt.current = { payload, key: crypto.randomUUID() };
    setProblem(undefined);
    setTpinError(undefined);
    setStep("tpin");
  }

  async function book(tpin: string) {
    const current = attempt.current;
    if (!current || busy) return;
    setBusy(true);
    try {
      const task = store.dispatch(
        createDeviceBooking({ "idempotency-key": current.key, body: { ...body(), tpin } }),
      );
      tpin = "";
      const booking = await task;
      attempt.current = undefined;
      store.dispatch(api.util.invalidateTags([{ type: "Transaction", id: "LIST" }]));
      onBooked(booking);
    } catch (error) {
      const code = errorCode(error);
      if (code === "TPIN_INVALID") {
        const { attemptsLeft } = (error as { data: { attemptsLeft?: number } }).data;
        setTpinError({ error: "Incorrect TPIN.", attemptsLeft });
      } else if (code === "TPIN_SETUP_REQUIRED") {
        void refresh();
        void navigate("/setup", { replace: true });
      } else if (code === "TPIN_LOCKED") {
        notify({ message: "TPIN locked — contact support" });
        onClose();
      } else {
        // A rejected order did not book, so the next attempt needs a new key. A switched-off service
        // keeps it: nothing was accepted and there is nothing to order again.
        if (
          code &&
          !["REQUEST_IN_PROGRESS", "SERVICE_UNAVAILABLE", "SERVICE_NOT_ENABLED"].includes(code)
        )
          attempt.current = undefined;
        const mapped = extractFieldErrors(error);
        if (mapped) {
          const addressErrors: Partial<Record<Field, string>> = {};
          for (const [k, v] of Object.entries(mapped)) {
            addressErrors[(k.startsWith("address.") ? k.slice(8) : k) as Field] = v;
          }
          showErrors(addressErrors);
        } else {
          setProblem(describeApiError(error).message);
        }
        store.dispatch(
          api.endpoints.listDeviceCatalogue.initiate(undefined, { forceRefetch: true }),
        );
        setStep("form");
      }
    } finally {
      setBusy(false);
    }
  }

  const set = (field: Field) => (event: { target: { value: string } }) => {
    setValues((previous) => ({ ...previous, [field]: event.target.value }));
    clearError(field);
  };

  return (
    <>
      <Dialog
        open={step === "form"}
        onClose={onClose}
        fullWidth
        maxWidth="sm"
        aria-labelledby="device-booking-title"
      >
        <DialogTitle id="device-booking-title">Book {model.name}</DialogTitle>
        <DialogContent>
          <Stack ref={formRef} spacing={2} sx={{ pt: 1 }}>
            {problem && <Alert severity="error">{problem}</Alert>}
            <TextField
              data-testid="device-booking-quantity"
              select
              size="small"
              label="Quantity"
              value={quantity}
              onChange={(event) => setQuantity(Number(event.target.value))}
            >
              {Array.from({ length: 10 }, (_, index) => (
                // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
                <MenuItem key={index + 1} value={index + 1}>
                  {index + 1}
                </MenuItem>
              ))}
            </TextField>
            <Typography variant="subtitle2" component="h3">
              Delivery address
            </Typography>
            {fields.map((field) => {
              const testId = `device-booking-field-${field.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`;
              return (
                <TextField
                  data-testid={testId}
                  key={field}
                  size="small"
                  label={labels[field]}
                  value={values[field]}
                  onChange={set(field)}
                  {...fieldProps(field, { testId })}
                  inputProps={{ maxLength: field === "postalCode" ? 6 : 160 }}
                  autoComplete="off"
                />
              );
            })}
            <Typography>
              Total to pay: <strong>{formatInr(total / 100)}</strong> from your wallet
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <Button onClick={onClose}>Cancel</Button>
          <Button data-testid="device-booking-review" variant="contained" onClick={review}>
            Continue to TPIN
          </Button>
        </DialogActions>
      </Dialog>
      <TpinDialog
        open={step === "tpin"}
        title="Confirm booking with TPIN"
        amountLabel={`Pay ${formatInr(total / 100)} for ${quantity} × ${model.name}`}
        onCancel={() => setStep("form")}
        onSubmit={(tpin) => void book(tpin)}
        busy={busy}
        {...tpinError}
      />
    </>
  );
}
