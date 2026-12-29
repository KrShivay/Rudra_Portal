import { useRef, useState } from "react";
import { TableRow, TableCell } from "@mui/material";
import { DataTable, Panel, Stack, Typography, formatDate, formatDateTime } from "@rd/ui";
import {
  api,
  type PreviewAdminReportDefinitionApiResponse as View,
  type PreviewAdminReportRunApiResponse as Rows,
} from "../../api/generated-api";
import { useAdminDispatch } from "../../store";
import { Actions, Act, Grid, Input, Issue, useCopy } from "./fields";
import {
  prepare,
  parseValue,
  rupees,
  type Draft,
  type Entry,
  type Options,
  type Errors,
} from "./model";
import { Values, usePreviewRequest, type Fail, type Target } from "./values";

const untracked = { track: false };

function cell(value: string | null, type: string) {
  if (value === null) return "—";
  if (type === "money")
    return "₹" + Number(rupees(value)).toLocaleString("en-IN", { minimumFractionDigits: 2 });
  if (type === "date") return formatDate(value);
  if (type === "datetime") return formatDateTime(value);
  return value;
}

export function Preview({
  draft,
  options,
  employeeId,
  language,
  fail,
  clear,
}: {
  clear: () => void;
  draft: Draft;
  options: Options;
  employeeId?: string;
  language: Target["language"];
  fail: Fail;
}) {
  const m = useCopy();
  const dispatch = useAdminDispatch();
  const submitted = useRef<string[]>([]);
  const { busy, request } = usePreviewRequest((errors) => {
    // Schema failures use array indices, while engine failures already use filter keys.
    fail(
      Object.fromEntries(
        Object.entries(errors).map(([path, code]) => [
          path.replace(
            /^filters\[(\d+)\](?:\.value)?/,
            (_, i) => "filters." + submitted.current[Number(i)],
          ),
          code,
        ]),
      ),
    );
  });
  const [definition, setDefinition] = useState<{ view: View; target: Target }>();
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [period, setPeriod] = useState<{ from?: string; to?: string; month?: string }>({});
  const [result, setResult] = useState<Rows & { path: string[] }>();
  const view = definition?.view;
  const path = result?.path ?? [];
  const columns = view?.levels[path.length]?.columns ?? [];
  function open() {
    if (!employeeId) return;
    clear();
    const errors: Errors = {};
    const config = prepare(draft, options, errors);
    if (Object.keys(errors).length) return fail(errors);
    const target = { employeeId, language, config };
    void request(
      () =>
        dispatch(api.endpoints.previewAdminReportDefinition.initiate({ body: target }, untracked)),
      (data) => {
        setDefinition({ view: data, target });
        setPeriod(data.date?.start ?? {});
      },
    );
  }
  function run(next: string[], cursor?: number) {
    if (!definition) return;
    clear();
    const errors: Errors = {};
    const filters = definition.view.filters.flatMap((f) => {
      const value = parseValue(
        entries[f.key] ?? {},
        f.valueType === "money",
        "filters." + f.key,
        errors,
      );
      return Object.keys(value).length ? [{ key: f.key, value }] : [];
    });
    if (Object.keys(errors).length) return fail(errors);
    const date = Object.values(period).some(Boolean) ? period : undefined;
    submitted.current = filters.map((f) => f.key);
    const body = { ...definition.target, filters, date, path: next, cursor };
    void request(
      () => dispatch(api.endpoints.previewAdminReportRun.initiate({ body }, untracked)),
      (page) => {
        setResult({
          ...page,
          path: next,
          items: cursor ? [...(result?.items ?? []), ...page.items] : page.items,
        });
      },
    );
  }
  return (
    <Panel testId="report-preview" title={m.preview}>
      <Stack spacing={2}>
        {!definition ? (
          <Actions>
            <Act primary name="preview.open" disabled={!employeeId || busy} click={open}>
              {m.preview}
            </Act>
          </Actions>
        ) : (
          <>
            <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
              <Stack spacing={2}>
                <Issue path="filters" />
                {definition.view.filters.map((f) => {
                  const name = "filters." + f.key;
                  return (
                    <Stack
                      key={f.key}
                      spacing={1}
                      data-testid={"report-preview-filter-" + f.key.replaceAll("_", "-")}
                    >
                      <Typography variant="subtitle2">
                        {f.label}
                        {f.required ? " · " + m.required : ""}
                      </Typography>
                      <Values
                        path={name}
                        column={f.key}
                        kind={f.kind}
                        options={f.options}
                        value={entries[f.key] ?? {}}
                        set={(entry) => {
                          setEntries({ ...entries, [f.key]: entry });
                          setResult(undefined);
                        }}
                        money={f.valueType === "money"}
                        target={definition.target}
                        fail={fail}
                      />
                      <Issue path={name} />
                      <Issue path={name + ".key"} />
                    </Stack>
                  );
                })}
                {view?.date && (
                  <>
                    <Typography>
                      {view.date.label}
                      {view.date.required ? " · " + m.required : ""}
                    </Typography>
                    <Grid>
                      {(view.date.mode === "month"
                        ? (["month"] as const)
                        : (["from", "to"] as const)
                      ).map((key) => (
                        <Input
                          key={key}
                          name={"date." + key}
                          label={m[key]}
                          type={key === "month" ? "month" : "date"}
                          required={view.date!.required}
                          value={period[key] ?? ""}
                          set={(v) => {
                            setPeriod({ ...period, [key]: v || undefined });
                            setResult(undefined);
                          }}
                        />
                      ))}
                    </Grid>
                    <Issue path="date" />
                  </>
                )}
                <Actions>
                  <Act name="preview.run" primary disabled={busy} click={() => run([])}>
                    {m.run}
                  </Act>
                  {path.length > 0 && (
                    <Act
                      name="preview.previous"
                      disabled={busy}
                      click={() => run(path.slice(0, -1))}
                    >
                      {m.previous}
                    </Act>
                  )}
                </Actions>
              </Stack>
            </fieldset>
            <Issue path="cursor" />
            <Issue path="path" children />
            {result &&
              (result.items.length ? (
                <DataTable
                  testId="report-preview-table"
                  title={m.level + " " + (path.length + 1)}
                  columns={[
                    ...columns.map((c) => ({ label: c.label })),
                    ...(result.items.some((row) => row.key !== null)
                      ? [{ label: m.openLevel }]
                      : []),
                  ]}
                >
                  {result.items.map((row, i) => (
                    <TableRow key={i} data-testid={"report-preview-row-" + i}>
                      {row.cells.map((value, j) => (
                        <TableCell key={j}>{cell(value, columns[j]?.type)}</TableCell>
                      ))}
                      {row.key !== null && (
                        <TableCell>
                          <Act
                            name={"preview.drill[" + i + "]"}
                            disabled={busy}
                            click={() => run([...path, row.key!])}
                          >
                            {m.openLevel}
                          </Act>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </DataTable>
              ) : (
                <Typography data-testid="report-preview-empty">{m.noRows}</Typography>
              ))}
            {result?.nextCursor != null && (
              <Actions>
                <Act
                  name="preview.more"
                  disabled={busy}
                  click={() => run(path, result.nextCursor!)}
                >
                  {m.more}
                </Act>
              </Actions>
            )}
            {result?.capped && (
              <Typography data-testid="report-preview-limit">{m.capped}</Typography>
            )}
          </>
        )}
        {busy && (
          <Typography role="status" data-testid="report-preview-loading">
            {m.loading}
          </Typography>
        )}
      </Stack>
    </Panel>
  );
}
