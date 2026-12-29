import { useRef, useState } from "react";

import { Alert, Button, downloadBlob, PageHeader, Panel, Stack, Typography } from "@rd/ui";
import {
  bodyTooLarge,
  csvError,
  maxBodyBytes,
  CsvSource,
  CsvReason,
  CsvIssues,
} from "./csv-import";
import { Link } from "react-router-dom";
import type { PreviewAdminEmployeeImportApiResponse as Preview } from "../api/generated-api";
import { employeesPath } from "./access";
import { salesApi } from "./api";
import { problem, reasonError, useSalesMessages } from "./common";

const columns = new Set([
  "employee_id",
  "full_name",
  "mobile",
  "email",
  "designation",
  "role",
  "manager_employee_id",
  "zone",
  "state",
  "date_of_joining",
  "work_address",
  "work_city",
  "work_pincode",
  "district",
  "territory",
  "alternate_mobile",
  "tail_mapped_employee_ids",
  "row",
]);

function requestMessage(
  error: unknown,
  m: ReturnType<typeof useSalesMessages>,
  committing = false,
) {
  const response = error as { status?: unknown; originalStatus?: unknown } | undefined;
  const status = response?.status;
  const responseStatus = response?.originalStatus ?? status;
  const { code, fieldErrors } = problem(error);
  const reason = (error as { data?: { reason?: unknown } } | undefined)?.data?.reason;
  const codes = Object.values(fieldErrors);
  if (
    responseStatus === 409 ||
    reason === "EMPLOYEES_IMPORT_DIGEST_MISMATCH" ||
    codes.includes("FIELD_DIGEST_MISMATCH") ||
    codes.includes("FIELD_IMPORT_VALIDATION_FAILED")
  )
    return m.importRefresh;
  if (responseStatus === 413 || code === "PAYLOAD_TOO_LARGE") return m.importTooLarge;
  if (committing && (typeof status !== "number" || status === 408 || status >= 500))
    return m.importUnknown;
  if (status === 403) return m.importForbidden;
  if (codes.length) return codes.map(m.fieldMessage).join(" ");
  if (typeof reason === "string" && reason.startsWith("EMPLOYEES_IMPORT_"))
    return m.fieldMessage(reason);
  return m.importRequestError;
}

export default function EmployeeImportPage() {
  const m = useSalesMessages();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<{ csv: string; result: Preview }>();
  const [reason, setReason] = useState("");
  const [reasonInvalid, setReasonInvalid] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<number>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const reasonInput = useRef<HTMLInputElement>(null);
  const [download] = salesApi.useLazyDownloadAdminEmployeeImportTemplateQuery();
  const [check] = salesApi.usePreviewAdminEmployeeImportMutation();
  const [commit, commitState] = salesApi.useCommitAdminEmployeeImportMutation({
    fixedCacheKey: "employee-import",
  });
  const locked = busy || commitState.isLoading;
  const valid = Boolean(
    preview?.result.valid &&
    preview.result.errorRows === 0 &&
    preview.result.totalErrors === 0 &&
    preview.result.errors.length === 0,
  );

  async function run(action: () => Promise<void>) {
    if (running.current || locked) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function choose(next: File | undefined) {
    setFile(next);
    setPreview(undefined);
    setSuccess(undefined);
    setError("");
    setReason("");
    setReasonInvalid(false);
  }

  async function downloadTemplate() {
    await run(async () => {
      try {
        const content = await download().unwrap();
        if (typeof content !== "string") throw new Error();
        downloadBlob(
          new Blob([content], { type: "text/csv;charset=utf-8" }),
          "employees-template.csv",
        );
      } catch (error) {
        setError(requestMessage(error, m));
      }
    });
  }

  async function previewFile() {
    if (!file) return;
    await run(async () => {
      setPreview(undefined);
      setSuccess(undefined);
      if (file.size > maxBodyBytes) {
        setError(m.importTooLarge);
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
      try {
        const result = await check({ body: { csv } }).unwrap();
        setPreview({ csv, result });
      } catch (error) {
        setError(requestMessage(error, m));
      }
    });
  }

  async function commitFile() {
    if (!preview || !valid) return;
    if (reasonError(reason).reason) {
      setReasonInvalid(true);
      reasonInput.current?.focus();
      return;
    }
    const body = { csv: preview.csv, digest: preview.result.digest, reason: reason.trim() };
    if (bodyTooLarge(body)) {
      setError(m.importTooLarge);
      return;
    }
    await run(async () => {
      // Every attempted commit requires a fresh preview before it can be sent again.
      setPreview(undefined);
      try {
        const result = await commit({ body }).unwrap();
        if (result.digest !== body.digest) {
          setError(m.importRefresh);
          return;
        }
        setSuccess(result.createdCount);
      } catch (error) {
        setError(requestMessage(error, m, true));
      }
    });
  }

  return (
    <Stack spacing={2} data-testid="admin-employee-import">
      <PageHeader
        title={m.importEmployees}
        actions={
          <Link to={employeesPath} data-testid="admin-employee-import-back">
            {m.back}
          </Link>
        }
      />
      <CsvSource
        prefix="admin-employee-import"
        hint={m.importHint}
        locked={locked}
        file={file}
        choose={choose}
        downloadTemplate={downloadTemplate}
      />
      <Panel title={m.importPreview} description={m.importPreviewHint}>
        <Stack spacing={2} alignItems="flex-start">
          <Button
            variant="contained"
            testId="admin-employee-import-preview"
            disabled={!file || locked}
            onClick={() => void previewFile()}
          >
            {m.previewFile}
          </Button>
          {preview && (
            <Stack
              spacing={1}
              data-testid="admin-employee-import-preview-result"
              sx={{ width: "100%", minWidth: 0 }}
            >
              <Typography role="status" data-testid="admin-employee-import-counts">
                {m.importCounts(
                  preview.result.totalRows,
                  preview.result.validRows,
                  preview.result.errorRows,
                  preview.result.tailMappingCount,
                )}
              </Typography>
              <Alert
                severity={valid ? "success" : "error"}
                data-testid="admin-employee-import-preview-status"
              >
                {valid ? m.importReady : m.importBlocked}
              </Alert>
              <CsvIssues
                prefix="admin-employee-import"
                columns={columns}
                issues={preview.result.errors}
                total={preview.result.totalErrors}
                truncated={preview.result.errorsTruncated}
                message={m.fieldMessage}
              />
            </Stack>
          )}
        </Stack>
      </Panel>
      <Panel title={m.importCommit} description={m.importCommitHint}>
        <Stack spacing={2} alignItems="flex-start">
          <CsvReason
            prefix="admin-employee-import"
            reason={reason}
            disabled={!valid || locked}
            invalid={reasonInvalid}
            inputRef={reasonInput}
            change={(value) => {
              setReason(value);
              setReasonInvalid(false);
            }}
          />
          <Button
            variant="contained"
            testId="admin-employee-import-commit"
            disabled={!valid || locked}
            onClick={() => void commitFile()}
          >
            {m.commitImport}
          </Button>
        </Stack>
      </Panel>
      {locked && (
        <Typography role="status" data-testid="admin-employee-import-loading">
          {m.loading}
        </Typography>
      )}
      {error && (
        <Alert severity="error" data-testid="admin-employee-import-error">
          {error}
        </Alert>
      )}
      {success !== undefined && (
        <Alert severity="success" role="status" data-testid="admin-employee-import-success">
          {m.importSuccess(success)}{" "}
          <Link to={employeesPath} data-testid="admin-employee-import-success-link">
            {m.back}
          </Link>
        </Alert>
      )}
    </Stack>
  );
}
