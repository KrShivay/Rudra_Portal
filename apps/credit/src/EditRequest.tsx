import { useRef, useState } from "react";
import { DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { useDispatch } from "react-redux";
import { api, type EditCreditRequestApiArg } from "@rd/api-client";
import { describeApiError, useLanguage } from "@rd/platform";
import {
  Alert,
  Button,
  Dialog,
  KeyValueList,
  Stack,
  TpinDialog,
  Typography,
  useFieldErrors,
  useRemainingSeconds,
} from "@rd/ui";
import {
  amountLabel,
  checkSlip,
  depositErrors,
  istDay,
  modeLabels,
  slipTypes,
  submitFeedback,
  type CreditRequest,
} from "./credit";
import { useCreditTpin } from "./credit-tpin";
import { creditMessages } from "./messages";

type Changes = Omit<EditCreditRequestApiArg["body"], "tpin">;
type Field = "depositDate" | "utr" | "branchName" | "branchCode" | "remarks";

export function EditRequest({
  id,
  onClose,
  onSaved,
}: {
  id: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { language } = useLanguage();
  const msg = creditMessages[language];
  const request = api.endpoints.getCreditRequest.useQuery(
    { id },
    { refetchOnMountOrArgChange: true },
  );
  const accounts = api.endpoints.getCreditAccounts.useQuery();
  const windowDays = accounts.currentData?.limits.depositDateWindowDays;
  if (request.currentData && windowDays !== undefined) {
    return (
      <EditForm
        original={request.currentData}
        windowDays={windowDays}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }

  return (
    <Dialog
      testId="credit-edit-loading-dialog"
      open
      onClose={onClose}
      aria-labelledby="credit-edit-loading"
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle id="credit-edit-loading">{msg.editTitle}</DialogTitle>
      <DialogContent>
        {request.isError || accounts.isError ? (
          <Alert data-testid="credit-edit-load-error" severity="error">
            {describeApiError(request.error ?? accounts.error).message}
          </Alert>
        ) : (
          <Typography data-testid="credit-edit-loading" role="status">
            {msg.loadingRequest}
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button data-testid="credit-edit-loading-close" onClick={onClose}>
          {msg.close}
        </Button>
        {(request.isError || accounts.isError) && (
          <Button
            data-testid="credit-edit-retry"
            onClick={() => {
              if (request.isError) void request.refetch();
              if (accounts.isError) void accounts.refetch();
            }}
          >
            {msg.retry}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

function EditForm({
  original: initial,
  windowDays,
  onClose,
  onSaved,
}: {
  original: CreditRequest;
  windowDays: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { language } = useLanguage();
  const msg = creditMessages[language];
  const [original] = useState(initial);
  const dispatch = useDispatch();
  const tpinPrompt = useCreditTpin();
  const validation = useFieldErrors<Field | "slip">();
  const [draft, setDraft] = useState({
    depositDate: original.depositDate,
    utr: original.utr ?? "",
    branchName: original.branchName ?? original.branch ?? "",
    branchCode: original.branchCode ?? "",
    remarks: original.remarks ?? "",
  });
  const [file, setFile] = useState<File>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [retryAt, setRetryAt] = useState(0);
  const [upload] = api.endpoints.uploadCreditSlip.useMutation();
  const [edit] = api.endpoints.editCreditRequest.useMutation();
  const remaining = useRemainingSeconds(retryAt);
  const active = useRef(false);
  const attempt = useRef<{ file?: File; changes: Changes; key: string; slipId?: string }>();
  const fields: { key: Field; label: string; maxLength?: number }[] = [
    { key: "depositDate", label: msg.date },
    { key: "utr", label: msg.utr, maxLength: 22 },
    { key: "branchName", label: msg.branchName, maxLength: 55 },
    { key: "branchCode", label: msg.branchCode, maxLength: 15 },
    { key: "remarks", label: msg.remarks, maxLength: 140 },
  ];

  function start() {
    setProblem(undefined);
    const errors = depositErrors(
      { ...draft, mode: original.mode },
      windowDays,
      language,
      original.depositDate,
    );
    errors.slip = file ? checkSlip(file, language) : original.slipId ? undefined : msg.slipRequired;
    if (!validation.showErrors(errors)) return;
    const changes: Changes = {};
    for (const { key } of fields) {
      const value = draft[key].trim();
      if (value !== (original[key] ?? "")) {
        if (key === "utr") changes.utr = value || null;
        else changes[key] = value;
      }
    }
    if (!file && !Object.keys(changes).length) {
      setProblem(msg.unchanged);
      return;
    }
    if (
      attempt.current?.file !== file ||
      JSON.stringify(attempt.current?.changes) !== JSON.stringify(changes)
    ) {
      attempt.current = { file, changes, key: crypto.randomUUID() };
    }
    tpinPrompt.start();
  }

  async function save(tpin: string) {
    const operation = attempt.current;
    if (!operation || active.current) return;
    active.current = true;
    setBusy(true);
    try {
      if (operation.file && !operation.slipId) {
        operation.slipId = (await upload({ body: operation.file }).unwrap()).slipId;
      }
      const task = edit({
        id: original.id,
        "idempotency-key": operation.key,
        body: { ...operation.changes, slipId: operation.slipId, tpin },
      }).unwrap();
      tpin = "";
      await task;
      dispatch(
        api.util.invalidateTags([
          { type: "Credit", id: original.id },
          { type: "Credit", id: "LIST" },
        ]),
      );
      onSaved();
    } catch (error) {
      if (tpinPrompt.handle(error)) return;
      const { message, retryAfter } = describeApiError(error);
      const errors = submitFeedback(error, language);
      if (errors.slip) attempt.current = undefined;
      if (Object.keys(errors).length) validation.showErrors(errors);
      else setProblem(message);
      if (retryAfter) setRetryAt(Date.now() + retryAfter * 1000);
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  const pending = original.state === "pending";
  return (
    <>
      <Dialog
        testId="credit-edit-dialog"
        open={!tpinPrompt.open}
        onClose={onClose}
        aria-labelledby="credit-edit-title"
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle id="credit-edit-title">{msg.editTitle}</DialogTitle>
        <DialogContent>
          <Stack ref={validation.formRef} gap={2} sx={{ pt: 1 }}>
            <KeyValueList
              rows={[
                {
                  label: msg.account,
                  value: `${original.account.bankName} · •••• ${original.account.accountLast4}`,
                },
                { label: msg.amount, value: amountLabel(original.amount) },
                { label: msg.mode, value: modeLabels[original.mode] },
              ]}
            />
            {problem && (
              <Alert data-testid="credit-edit-error" severity="error">
                {problem}
              </Alert>
            )}
            {!pending && (
              <Alert data-testid="credit-edit-locked" severity="info">
                {msg.editLocked}
              </Alert>
            )}
            {pending && (
              <>
                {fields.map(({ key, label, maxLength }) => (
                  <TextField
                    data-testid={`credit-edit-details-field-${key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`}
                    key={key}
                    name={key}
                    label={label}
                    required={key !== "utr" || original.mode !== "cash"}
                    type={key === "depositDate" ? "date" : "text"}
                    InputLabelProps={key === "depositDate" ? { shrink: true } : undefined}
                    inputProps={{
                      ...(key === "depositDate"
                        ? { min: istDay(windowDays), max: istDay() }
                        : { maxLength }),
                      "data-testid": `credit-edit-${key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`,
                    }}
                    value={draft[key]}
                    onChange={(event) => {
                      const value = event.target.value;
                      setDraft((previous) => ({
                        ...previous,
                        [key]: key === "utr" ? value.toUpperCase() : value,
                      }));
                      validation.clearError(key);
                    }}
                    error={validation.errorFor(key)}
                    helperText={validation.helperFor(key)}
                  />
                ))}
                <Stack gap={0.5}>
                  <label htmlFor="credit-edit-slip">{msg.slip}</label>
                  <input
                    data-testid="credit-edit-slip"
                    id="credit-edit-slip"
                    name="slip"
                    type="file"
                    accept={slipTypes.join(",")}
                    aria-invalid={validation.errorFor("slip")}
                    aria-describedby="credit-edit-slip-help"
                    onChange={(event) => {
                      setFile(event.target.files?.[0]);
                      validation.clearError("slip");
                    }}
                  />
                  <Typography
                    id="credit-edit-slip-help"
                    variant="body2"
                    color={validation.errorFor("slip") ? "error" : "text.secondary"}
                  >
                    {validation.helperFor("slip", original.slipId ? msg.slipOnFile : msg.slipHelp)}
                  </Typography>
                </Stack>
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button data-testid="credit-edit-close" onClick={onClose}>
            {msg.close}
          </Button>
          {pending && (
            <Button
              data-testid="credit-edit-continue"
              variant="contained"
              disabled={busy || remaining > 0}
              onClick={start}
            >
              {msg.continueTpin}
            </Button>
          )}
        </DialogActions>
      </Dialog>
      <TpinDialog
        testId="credit-edit-tpin"
        open={tpinPrompt.open}
        busy={busy}
        {...tpinPrompt.feedback}
        onCancel={tpinPrompt.close}
        onSubmit={(tpin) => void save(tpin)}
      />
    </>
  );
}
