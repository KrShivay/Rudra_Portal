import type { Ref } from "react";
import { TableCell, TableRow, TextField } from "@mui/material";
import { Button, DataTable, Panel, Stack, Typography } from "@rd/ui";
import { parseCsv } from "@rd/server-kit/csv";
import { useSalesMessages } from "./common";

// Match the API body limit and the number of nonblank data records (excluding the header).
export const maxBodyBytes = 4 * 1024 * 1024;
const maxRows = 5_000;

export function bodyTooLarge(body: object) {
  return new TextEncoder().encode(JSON.stringify(body)).length > maxBodyBytes;
}

export function csvError(csv: string) {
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

export function CsvSource({
  prefix,
  hint,
  locked,
  file,
  choose,
  downloadTemplate,
}: {
  prefix: string;
  hint: string;
  locked: boolean;
  file?: File;
  choose: (next?: File) => void;
  downloadTemplate: () => Promise<void>;
}) {
  const m = useSalesMessages();
  return (
    <>
      <Panel title={m.importTemplate}>
        <Button
          variant="outlined"
          testId={prefix + "-template"}
          disabled={locked}
          onClick={() => void downloadTemplate()}
        >
          {m.downloadTemplate}
        </Button>
      </Panel>
      <Panel title={m.importChoose} description={hint}>
        <Stack spacing={1}>
          <input
            type="file"
            style={{ maxWidth: "100%" }}
            accept=".csv,text/csv"
            aria-label={m.importChoose}
            data-testid={prefix + "-file"}
            disabled={locked}
            onChange={(event) => choose(event.target.files?.[0])}
          />
          <Typography data-testid={file ? prefix + "-selected" : prefix + "-empty"} role="status">
            {file ? m.importSelected : m.importEmpty}
          </Typography>
        </Stack>
      </Panel>
    </>
  );
}

export function CsvReason({
  prefix,
  reason,
  disabled,
  invalid,
  inputRef,
  change,
}: {
  prefix: string;
  reason: string;
  disabled: boolean;
  invalid: boolean;
  inputRef: Ref<HTMLInputElement>;
  change: (value: string) => void;
}) {
  const m = useSalesMessages();
  return (
    <TextField
      data-testid={prefix + "-reason-field"}
      label={m.reason}
      value={reason}
      onChange={(event) => {
        change(event.target.value);
      }}
      inputRef={inputRef}
      required
      multiline
      disabled={disabled}
      autoComplete="off"
      error={invalid}
      helperText={invalid ? m.fieldMessage("FIELD_REASON_LENGTH") : m.reasonHint}
      inputProps={{ maxLength: 500, "data-testid": prefix + "-reason" }}
      FormHelperTextProps={{ "data-testid": prefix + "-reason-message" } as object}
    />
  );
}

export function CsvIssues({
  prefix,
  columns,
  issues,
  total,
  truncated,
  message,
  warning = false,
}: {
  prefix: string;
  columns: ReadonlySet<string>;
  issues: { row: number; column: string; code: string }[];
  total: number;
  truncated: boolean;
  message: (code: string) => string;
  warning?: boolean;
}) {
  const m = useSalesMessages();
  if (!total) return null;
  const id = prefix + (warning ? "-warning" : "-error");
  const title = warning ? m.warnings(total) : m.importErrors(total);
  return (
    <>
      <Typography role="status" data-testid={id + "-count"}>
        {truncated ? (warning ? m.warningsCapped : m.importCapped)(issues.length, total) : title}
      </Typography>
      <DataTable
        title={title}
        testId={id + "s"}
        mobileCards
        columns={[m.importRow, m.importColumn, m.importMessage].map((label) => ({
          label,
          mobileLabel: label,
        }))}
      >
        {issues.map((item, index) => (
          <TableRow key={index} data-testid={id + "-row-" + index}>
            <TableCell>{item.row}</TableCell>
            <TableCell sx={{ overflowWrap: "anywhere" }}>
              {columns.has(item.column) ? item.column : m.importOtherColumn}
            </TableCell>
            <TableCell data-wide>{message(item.code)}</TableCell>
          </TableRow>
        ))}
      </DataTable>
    </>
  );
}
