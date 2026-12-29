import { useEffect, useRef, useState } from "react";
import { Card, Stack, TextField, Typography } from "@mui/material";
import { Button, SearchSelect } from "@rd/ui";
import type { Client, SalesError } from "../api";
import type {
  SalesReportsDetailApiResponse as Definition,
  SalesReportsDownloadApiArg,
  SalesReportsRunApiArg,
} from "../api/generated-api";
import type { Messages } from "../messages";
import { ErrorState } from "./States";

type Filter = Definition["filters"][number];
type Option = Filter["options"][number];
type Draft = { text?: string; min?: string; max?: string; choices?: Option[] };
type Body = SalesReportsRunApiArg["body"];
export type FileBody = SalesReportsDownloadApiArg["body"];

export function toFileBody(body: Body): FileBody {
  return {
    versionId: body.versionId,
    filters: body.filters,
    ...(body.date ? { date: body.date } : {}),
    path: body.path ?? [],
  };
}
type Props = {
  client: Client;
  definition: Definition;
  m: Messages;
  busy: boolean;
  onProblem: (error: SalesError) => boolean;
};

/** Where the server puts the problem of one filter. */
const errorKey = (key: string) => "filters." + key;

function bound(raw: string | undefined, money: boolean) {
  if (!raw) return undefined;
  if (!(money ? /^\d+(\.\d{1,2})?$/ : /^\d+$/).test(raw)) return NaN;
  const [whole, fraction = ""] = raw.split(".");
  const value = Number(money ? whole + fraction.padEnd(2, "0") : whole);
  return Number.isSafeInteger(value) ? value : NaN;
}

function prepare(
  definition: Definition,
  drafts: Draft[],
  date: NonNullable<Body["date"]>,
  m: Messages,
) {
  const errors: Record<string, string> = Object.create(null);
  const filters: NonNullable<Body["filters"]> = [];
  definition.filters.forEach(({ key, kind, valueType, required }, i) => {
    const draft = drafts[i] ?? {};
    if (kind === "number" && (draft.min || draft.max)) {
      const min = bound(draft.min, valueType === "money");
      const max = bound(draft.max, valueType === "money");
      if (
        Number.isNaN(min) ||
        Number.isNaN(max) ||
        (min !== undefined && max !== undefined && max < min)
      )
        errors[errorKey(key)] = m.reports.invalid;
      filters.push({ key, min, max });
    } else if (draft.text?.trim()) filters.push({ key, text: draft.text.trim() });
    else if (draft.choices?.length)
      filters.push({ key, values: draft.choices.map((o) => o.value) });
    else if (required) errors[errorKey(key)] = m.reports.required;
  });
  const hasDate = Boolean(date.month || date.from || date.to);
  if (definition.date && (definition.date.required || hasDate)) {
    if (definition.date.mode === "month" ? !date.month : !date.from || !date.to)
      errors.date = m.reports.required;
  }
  const body: Body = {
    versionId: definition.versionId,
    filters,
    date: hasDate ? date : undefined,
    path: [],
    limit: 20,
  };
  return { body, errors };
}

export function initialRun(definition: Definition, m: Messages) {
  const { errors, body } = prepare(definition, [], definition.date?.start ?? {}, m);
  return Object.keys(errors).length ? undefined : body;
}

function Choices({
  client,
  definition,
  m,
  busy,
  onProblem,
  filter,
  selected,
  change,
  id,
  error,
}: Props & {
  filter: Filter;
  selected: Option[];
  change: (items: Option[]) => void;
  id: string;
  error?: string;
}) {
  const [options, setOptions] = useState(filter.options);
  const [failure, setFailure] = useState<SalesError>();
  const [loading, setLoading] = useState(false);
  const generation = useRef(0);
  const term = useRef("");
  const remote = filter.kind === "lookup";
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  function resetSearch(text: string) {
    const next = text.trim();
    if (term.current === next) return;
    generation.current++;
    term.current = next;
    setOptions([]);
    setFailure(undefined);
    setLoading(!!next);
  }
  function search(search: string) {
    if (!search || search !== term.current) return;
    const current = ++generation.current;
    setLoading(true);
    setFailure(undefined);
    void client
      .reportLookup({
        id: definition.id,
        body: { versionId: definition.versionId, filter: filter.key, search },
      })
      .then(
        (result) => {
          if (current !== generation.current) return;
          setLoading(false);
          setOptions(result.items);
        },
        (err: SalesError) => {
          if (current !== generation.current) return;
          setLoading(false);
          if (!onProblem(err)) setFailure(err);
        },
      );
  }
  const fieldError =
    failure?.status === 422 ? failure.fieldErrors?.[errorKey(filter.key)] : undefined;
  return (
    <Stack spacing={1} data-testid={id + "-choices"}>
      <SearchSelect
        key={selected.length}
        testId={id}
        label={filter.label + (filter.required ? " *" : "")}
        disabled={busy || selected.length >= 50}
        value={null}
        error={!!(fieldError || error)}
        helperText={fieldError || error}
        options={options.filter((option) => !selected.some((o) => o.value === option.value))}
        getOptionKey={(option) => option.value}
        getOptionLabel={(option) => option.label}
        onChange={(option) => {
          if (option) change([...selected, option]);
        }}
        minChars={0}
        maxLength={100}
        placeholder={m.search}
        noOptionsText={
          loading ? (
            <span data-testid={id + "-loading"}>{m.loading}</span>
          ) : remote && !term.current ? (
            m.search
          ) : (
            m.reports.noOptions
          )
        }
        onInputChange={remote ? resetSearch : undefined}
        onSearch={remote ? search : undefined}
      />
      {selected.map((option, i) => (
        <Button
          key={option.value}
          testId={id + "-remove-" + i}
          disabled={busy}
          onClick={() => {
            if (remote) resetSearch("");
            change(selected.filter((o) => o !== option));
          }}
        >
          {option.label} · {m.reports.remove}
        </Button>
      ))}
      {failure && !fieldError && (
        <ErrorState
          error={failure}
          m={m}
          testId={id + "-lookup-error"}
          retryTestId={id + "-retry"}
          onRetry={() => search(term.current)}
        />
      )}
    </Stack>
  );
}

export function ReportFilters(
  props: Props & {
    run?: (body: Body) => void;
    errors: Record<string, string>;
    setErrors: (value: Record<string, string>) => void;
    fileActions?: {
      canDownload: boolean;
      canBackground: boolean;
      busy: "download" | "prepare" | undefined;
      disabled?: boolean;
      /** Returns the applied filters for table reports; omitted for file-only reports (validates form). */
      applied?: FileBody;
      onDownload: (body: FileBody) => void;
      onPrepare: (body: FileBody) => void;
    };
  },
) {
  const { definition, m, busy, run, errors, setErrors, fileActions } = props;
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [date, setDate] = useState(definition.date?.start ?? {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus();
  }, [errors]);
  const t = m.reports;
  const dateFields =
    definition.date?.mode === "month" ? (["month"] as const) : (["from", "to"] as const);
  function triggerFile(kind: "download" | "prepare") {
    if (!fileActions || fileActions.busy || busy) return;
    if (run) {
      if (!fileActions.applied) return;
      if (kind === "download") fileActions.onDownload(fileActions.applied);
      else fileActions.onPrepare(fileActions.applied);
      return;
    }
    const next = prepare(definition, drafts, date, m);
    setErrors(next.errors);
    if (!Object.keys(next.errors).length) {
      const body = toFileBody(next.body);
      if (kind === "download") fileActions.onDownload(body);
      else fileActions.onPrepare(body);
    }
  }
  const hasFileButtons = fileActions && (fileActions.canDownload || fileActions.canBackground);
  const fileDisabled =
    busy || !!fileActions?.busy || !!fileActions?.disabled || (!!run && !fileActions?.applied);
  return (
    <Card
      component="form"
      ref={form}
      data-testid="sales-report-form"
      autoComplete="off"
      noValidate
      sx={{ p: 2 }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!run) return;
        const next = prepare(definition, drafts, date, m);
        setErrors(next.errors);
        if (!busy && !Object.keys(next.errors).length) run(next.body);
      }}
    >
      <Stack spacing={2}>
        {definition.filters.map((filter, i) => {
          const id = "sales-report-filter-" + i;
          const draft = drafts[i] ?? {};
          const error = errors[errorKey(filter.key)];
          function update(patch: Draft) {
            const next = drafts.slice();
            next[i] = { ...draft, ...patch };
            setDrafts(next);
          }
          if (filter.kind === "select" || filter.kind === "lookup")
            return (
              <Choices
                key={id}
                {...props}
                id={id}
                filter={filter}
                selected={draft.choices ?? []}
                change={(choices) => update({ choices })}
                error={error}
              />
            );
          const money = filter.valueType === "money";
          return (
            <Stack key={id} direction={{ xs: "column", sm: "row" }} spacing={1}>
              {(filter.kind === "number" ? (["min", "max"] as const) : (["text"] as const)).map(
                (field) => (
                  <TextField
                    fullWidth
                    key={field}
                    data-testid={id + "-" + field + "-field"}
                    label={[
                      filter.label,
                      field === "text" ? "" : t[field],
                      money ? "(₹)" : "",
                      filter.required ? "*" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    disabled={busy}
                    value={draft[field] ?? ""}
                    error={!!error}
                    helperText={
                      field !== "max" && error ? (
                        <span data-testid={id + "-error"}>{error}</span>
                      ) : undefined
                    }
                    inputProps={{
                      "data-testid": id + "-" + field,
                      maxLength: 100,
                      inputMode: field === "text" ? "text" : money ? "decimal" : "numeric",
                    }}
                    onChange={(event) => update({ [field]: event.target.value })}
                  />
                ),
              )}
            </Stack>
          );
        })}
        {definition.date && (
          <Stack spacing={1}>
            <Typography>
              {definition.date.label}
              {definition.date.required ? " *" : ""}
              {definition.date.mode === "range" && " · " + t.days + " " + definition.date.maxDays}
            </Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
              {dateFields.map((field) => (
                <TextField
                  fullWidth
                  key={field}
                  data-testid={"sales-report-" + field + "-field"}
                  type={field === "month" ? "month" : "date"}
                  InputLabelProps={{ shrink: true }}
                  label={field === "month" ? definition.date?.label : t[field]}
                  disabled={busy}
                  value={date[field] ?? ""}
                  error={!!errors.date}
                  helperText={
                    field !== "to" && errors.date ? (
                      <span data-testid="sales-report-date-error">{errors.date}</span>
                    ) : undefined
                  }
                  inputProps={{ "data-testid": "sales-report-" + field }}
                  onChange={(event) => setDate({ ...date, [field]: event.target.value })}
                />
              ))}
            </Stack>
          </Stack>
        )}
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {run && (
            <Button variant="contained" type="submit" testId="sales-report-run" disabled={busy}>
              {t.run}
            </Button>
          )}
          {hasFileButtons && fileActions.canDownload && (
            <Button
              variant={run ? "outlined" : "contained"}
              type="button"
              testId="sales-report-download"
              disabled={fileDisabled}
              onClick={() => triggerFile("download")}
            >
              {fileActions.busy === "download" ? t.downloading : t.download}
            </Button>
          )}
          {hasFileButtons && fileActions.canBackground && (
            <Button
              variant="outlined"
              type="button"
              testId="sales-report-prepare"
              disabled={fileDisabled}
              onClick={() => triggerFile("prepare")}
            >
              {fileActions.busy === "prepare" ? t.preparing : t.prepare}
            </Button>
          )}
        </Stack>
      </Stack>
    </Card>
  );
}
