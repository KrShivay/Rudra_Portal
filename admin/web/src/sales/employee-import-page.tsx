import { useRef, useState } from "react";
import { TableCell, TableRow, TextField } from "@mui/material";
import {
  Alert,
  Button,
  DataTable,
  downloadBlob,
  PageHeader,
  Panel,
  Stack,
  Typography,
} from "@rd/ui";
import { parseCsv } from "@rd/server-kit/csv";
import { Link } from "react-router-dom";
import type { PreviewAdminEmployeeImportApiResponse as Preview } from "../api/generated-api";
import { employeesPath } from "./access";
import { salesApi } from "./api";
import { problem, reasonError, useSalesMessages } from "./common";
import { fieldMessage } from "./messages";

// Match the API body limit and the number of nonblank data records (excluding the header).
const maxBodyBytes = 4 * 1024 * 1024;
const maxRows = 5_000;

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

function bodyTooLarge(body: object) {
  return new TextEncoder().encode(JSON.stringify(body)).length > maxBodyBytes;
}

function csvError(csv: string) {
  if (bodyTooLarge({ csv })) return "PAYLOAD_TOO_LARGE";
  const parsed = parseCsv(csv);
  if (!parsed.ok || parsed.rows.every((row) => row.every((value) => !value)))
    return "FIELD_INVALID_CSV";
  const count = parsed.rows.slice(1).filter((row) => row.some(Boolean)).length;
  if (count === 0) return "FIELD_NO_ROWS";
  if (count > maxRows) return "FIELD_TOO_MANY_ROWS";
  // Header validation belongs to the API, which also checks all row contents.
  return undefined;
}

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
  if (codes.length) return codes.map(fieldMessage).join(" ");
  if (typeof reason === "string" && reason.startsWith("EMPLOYEES_IMPORT_"))
    return fieldMessage(reason);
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
        setError(fieldMessage(code));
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
      <Panel title={m.importTemplate}>
        <Button
          variant="outlined"
          testId="admin-employee-import-template"
          disabled={locked}
          onClick={() => void downloadTemplate()}
        >
          {m.downloadTemplate}
        </Button>
      </Panel>
      <Panel title={m.importChoose} description={m.importHint}>
        <Stack spacing={1}>
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label={m.importChoose}
            data-testid="admin-employee-import-file"
            disabled={locked}
            onChange={(event) => choose(event.target.files?.[0])}
          />
          <Typography
            data-testid={file ? "admin-employee-import-selected" : "admin-employee-import-empty"}
            role="status"
          >
            {file ? m.importSelected : m.importEmpty}
          </Typography>
        </Stack>
      </Panel>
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
              {preview.result.totalErrors > 0 && (
                <>
                  <Typography role="status" data-testid="admin-employee-import-error-count">
                    {preview.result.errorsTruncated
                      ? m.importCapped(preview.result.errors.length, preview.result.totalErrors)
                      : m.importErrors(preview.result.totalErrors)}
                  </Typography>
                  <DataTable
                    title={m.importErrors(preview.result.totalErrors)}
                    testId="admin-employee-import-errors"
                    columns={[m.importRow, m.importColumn, m.importMessage]}
                  >
                    {preview.result.errors.map((item, index) => (
                      <TableRow
                        key={index}
                        data-testid={`admin-employee-import-error-row-${index}`}
                      >
                        <TableCell>{item.row}</TableCell>
                        <TableCell>
                          {columns.has(item.column) ? item.column : m.importOtherColumn}
                        </TableCell>
                        <TableCell>{fieldMessage(item.code)}</TableCell>
                      </TableRow>
                    ))}
                  </DataTable>
                </>
              )}
            </Stack>
          )}
        </Stack>
      </Panel>
      <Panel title={m.importCommit} description={m.importCommitHint}>
        <Stack spacing={2} alignItems="flex-start">
          <TextField
            data-testid="admin-employee-import-reason-field"
            label={m.reason}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              setReasonInvalid(false);
            }}
            inputRef={reasonInput}
            required
            multiline
            disabled={!valid || locked}
            autoComplete="off"
            error={reasonInvalid}
            helperText={reasonInvalid ? fieldMessage("FIELD_REASON_LENGTH") : m.reasonHint}
            inputProps={{ maxLength: 500, "data-testid": "admin-employee-import-reason" }}
            FormHelperTextProps={
              { "data-testid": "admin-employee-import-reason-message" } as object
            }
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
