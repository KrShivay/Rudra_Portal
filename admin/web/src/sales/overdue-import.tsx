import { useRef, useState } from "react";
import { Alert, Button, downloadBlob, Panel, Stack, Typography } from "@rd/ui";
import type { PreviewAdminOverdueImportApiResponse as Preview } from "../api/generated-api";
import { salesApi } from "./api";
import { problem, reasonError } from "./common";
import {
  bodyTooLarge,
  csvError,
  CsvIssues,
  CsvReason,
  CsvSource,
  maxBodyBytes,
} from "./csv-import";
import { useOverdueMessages } from "./overdue-messages";

const prefix = "admin-overdue-import";
const columns = new Set([
  "loan_id",
  "customer_name",
  "customer_mobile",
  "customer_type",
  "overdue_amount",
  "dpd",
  "assigned_employee_id",
  "as_of_date",
  "shop_address",
  "pincode",
  "agent_code",
  "shop_name",
  "alternate_mobile",
  "lender",
  "loan_amount",
  "edi",
  "disbursal_date",
  "last_payment_date",
  "latitude",
  "longitude",
]);

export default function OverdueImport({ saved }: { saved: () => void }) {
  const m = useOverdueMessages();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<{ csv: string; result: Preview }>();
  const [reason, setReason] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [success, setSuccess] = useState(false);
  const [fileKey, setFileKey] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const reasonInput = useRef<HTMLInputElement>(null);
  const [download] = salesApi.useLazyDownloadAdminOverdueImportTemplateQuery();
  const [check] = salesApi.usePreviewAdminOverdueImportMutation();
  const [commit, state] = salesApi.useCommitAdminOverdueImportMutation({
    fixedCacheKey: "overdue-import",
  });
  const locked = busy || state.isLoading;
  const result = preview?.result;
  const valid =
    result?.valid &&
    result.asOfDate &&
    !result.olderAsOfDate &&
    !result.errorRows &&
    !result.totalErrors &&
    !result.errors.length;

  function resetPreview() {
    setPreview(undefined);
    setConfirmed(false);
    setUncertain(false);
    setInvalid(false);
    setSuccess(false);
    setError("");
  }

  async function run(action: () => Promise<void>, committing = false) {
    if (running.current || locked) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      const response = error as { status?: unknown; originalStatus?: number };
      const status = response.originalStatus ?? response.status;
      const { code, fieldErrors } = problem(error);
      const fields = Object.values(fieldErrors);
      if (
        committing &&
        (typeof status !== "number" || status === 408 || status >= 500 || status === 200)
      ) {
        setUncertain(true);
        return;
      }
      if (committing) resetPreview();
      if (status === 409 || code === "CONFLICT") setError(m.overdueConflict);
      else if (status === 413 || code === "PAYLOAD_TOO_LARGE")
        setError(m.fieldMessage("PAYLOAD_TOO_LARGE"));
      else if (status === 403) setError(m.overdueForbidden);
      else if (fields.length) setError(fields.map(m.fieldMessage).join(" "));
      else setError(committing ? m.importRefresh : m.importRequestError);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function inspect() {
    if (!file) return;
    resetPreview();
    if (file.size > maxBodyBytes) {
      setError(m.fieldMessage("PAYLOAD_TOO_LARGE"));
      return;
    }
    let csv: string;
    try {
      csv = await file.text();
    } catch {
      setError(m.importReadError);
      return;
    }
    const code = csvError(csv);
    if (code) {
      setError(m.fieldMessage(code));
      return;
    }
    const result = await check({ body: { csv } }).unwrap();
    setPreview({ csv, result });
  }

  function submit() {
    if (!preview || !valid || (preview.result.requiresConfirm && !confirmed)) return;
    if (reasonError(reason).reason) {
      setInvalid(true);
      reasonInput.current?.focus();
      return;
    }
    const body = {
      csv: preview.csv,
      digest: preview.result.digest,
      reason: reason.trim(),
      ...(preview.result.requiresConfirm ? { confirm: true } : {}),
    };
    if (bodyTooLarge(body)) {
      setError(m.fieldMessage("PAYLOAD_TOO_LARGE"));
      return;
    }
    void run(async () => {
      const batch = await commit({ body }).unwrap();
      if (!batch) {
        setUncertain(true);
        return;
      }
      resetPreview();
      if (batch.digest !== body.digest) {
        setError(m.fieldMessage("FIELD_DIGEST_MISMATCH"));
        return;
      }
      setFileKey((key) => key + 1);
      setFile(undefined);
      setReason("");
      setSuccess(true);
      saved();
    }, true);
  }

  return (
    <Stack spacing={2} data-testid={prefix}>
      <CsvSource
        key={fileKey}
        prefix={prefix}
        hint={m.overdueHint}
        locked={locked}
        file={file}
        choose={(next) => {
          resetPreview();
          setFile(next);
          setReason("");
        }}
        downloadTemplate={() =>
          run(async () => {
            const content = await download().unwrap();
            if (typeof content !== "string") throw new Error();
            downloadBlob(
              new Blob([content], { type: "text/csv;charset=utf-8" }),
              "overdue-template.csv",
            );
          })
        }
      />
      <Panel title={m.importPreview} description={m.importPreviewHint}>
        <Stack spacing={2} alignItems="flex-start">
          <Button
            variant="contained"
            testId={prefix + "-preview"}
            disabled={!file || locked}
            onClick={() => void run(inspect)}
          >
            {m.previewFile}
          </Button>
          {result && (
            <Stack
              spacing={1}
              data-testid={prefix + "-preview-result"}
              sx={{ width: "100%", minWidth: 0 }}
            >
              <Typography role="status" data-testid={prefix + "-counts"}>
                {m.asOf} · {m.date(result)} · {m.counts(result)}
              </Typography>
              <Alert
                severity={valid ? "success" : "error"}
                data-testid={prefix + "-preview-status"}
              >
                {result.olderAsOfDate
                  ? m.fieldMessage("FIELD_OVERDUE_OLDER_AS_OF_DATE")
                  : valid
                    ? m.importReady
                    : m.importBlocked}
              </Alert>
              <CsvIssues
                prefix={prefix}
                columns={columns}
                issues={result.errors}
                total={result.totalErrors}
                truncated={result.errorsTruncated}
                message={m.fieldMessage}
              />
              <CsvIssues
                warning
                prefix={prefix}
                columns={columns}
                issues={result.warnings}
                total={result.totalWarnings}
                truncated={result.warningsTruncated}
                message={m.fieldMessage}
              />
            </Stack>
          )}
        </Stack>
      </Panel>
      {valid && result && (
        <Panel title={m.importCommit} description={m.overdueCommitHint}>
          <Stack spacing={2} alignItems="flex-start">
            <CsvReason
              prefix={prefix}
              reason={reason}
              inputRef={reasonInput}
              disabled={locked || uncertain}
              invalid={invalid}
              change={(value) => {
                setReason(value);
                setInvalid(false);
              }}
            />
            {result.requiresConfirm && (
              <label>
                <input
                  type="checkbox"
                  data-testid={prefix + "-confirm"}
                  required
                  disabled={locked || uncertain}
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                />{" "}
                {m.confirmRemoval(result.removedCount)}
              </label>
            )}
            {uncertain && (
              <Alert severity="warning" data-testid={prefix + "-unknown"}>
                {m.overdueUnknown}
              </Alert>
            )}
            <Button
              variant="contained"
              testId={prefix + "-commit"}
              disabled={locked || (result.requiresConfirm && !confirmed)}
              onClick={submit}
            >
              {uncertain ? m.retry : m.overdueCommit}
            </Button>
          </Stack>
        </Panel>
      )}
      {locked && (
        <Typography role="status" data-testid={prefix + "-loading"}>
          {m.loading}
        </Typography>
      )}
      {error && (
        <Alert severity="error" data-testid={prefix + "-error"}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert severity="success" role="status" data-testid={prefix + "-success"}>
          {m.overdueDone}
        </Alert>
      )}
    </Stack>
  );
}
