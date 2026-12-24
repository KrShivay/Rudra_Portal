import { Fragment, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MenuItem } from "@mui/material";
import {
  api,
  useGetPgPaymentQuery,
  useGetPgReportQuery,
  useListPgReportsQuery,
  type ExportPgReportApiArg,
  type GetPgReportApiResponse,
  type ListPgReportsApiResponse,
} from "@rd/api-client";
import { extractFieldErrors, useLeaveGuard } from "@rd/platform";
import {
  Button,
  downloadBlob,
  focusFirstError,
  Panel,
  SearchSelect,
  Stack,
  Typography,
} from "@rd/ui";
import { PgField, PgLoad, PgProblem, usePgForm, usePgMessages } from "./PgForm";
import { PgReceipt } from "./PgReceipt";
import { PgTable } from "./PgTable";
import { validId } from "./pg";
import { CreditStatus } from "./CreditRequest";
import { InterReportPull, reportPull } from "./InterFT";
import { OwnedImpsReceipt } from "./imps/ImpsReceipt";
import { PaymentOutcome } from "./PaymentOutcome";

const csvApi = api.injectEndpoints({
  endpoints: (build) => ({
    downloadPgReportCsv: build.query<string, ExportPgReportApiArg>({
      query: ({ reportId, ...params }) => ({
        url: `/portal/pg/v1/reports/${encodeURIComponent(reportId)}/export`,
        params,
        redirect: "error",
        responseHandler: (response) => (response.ok ? response.text() : response.json()),
      }),
    }),
  }),
});

type Report = ListPgReportsApiResponse["items"][number];
type RowAction = NonNullable<GetPgReportApiResponse["actions"]>[number]["actions"][number];
type Range = { from: string; to: string };
const reportFields = {
  from: "from",
  to: "to",
  searchField: "searchField",
  search: "search",
} as const;

function ReportAction({ action, onClose }: { action: RowAction; onClose: () => void }) {
  const msg = usePgMessages();
  const isPayment = ["invoice", "details"].includes(action.name) && validId(action.reference);
  const query = useGetPgPaymentQuery({ id: action.reference }, { skip: !isPayment });
  const payment = query.currentData;
  if (payment?.status === "success" && payment.completedAt) {
    if (action.name === "invoice") return <PgReceipt payment={payment} onClose={onClose} />;
    return <PaymentOutcome payment={payment} title={action.label} onClose={onClose} />;
  }
  return (
    <PaymentOutcome
      title={action.label}
      onClose={onClose}
      message={
        isPayment ? (query.isError || payment ? msg.loadFailed : msg.loading) : action.reference
      }
      loading={isPayment && !query.isError && !payment}
    />
  );
}

function ReportView({
  report,
  range,
  onRange,
}: {
  report: Report;
  range: Range;
  onRange: (range: Range) => void;
}) {
  const msg = usePgMessages();
  const form = usePgForm<string>();
  const [draft, setDraft] = useState<Record<string, string>>(range);
  const [applied, setApplied] = useState<ExportPgReportApiArg>({ reportId: report.id, ...range });
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [action, setSelected] = useState<RowAction>();
  const pulling = report.id === "inter-ft" && action?.name === "pull";
  const [orderingError, setOrderingError] = useState<string>();
  const query = useGetPgReportQuery(
    { ...applied, cursor: cursors.at(-1) },
    {
      refetchOnMountOrArgChange: true,
    },
  );
  const [exportCsv, exporting] = csvApi.useLazyDownloadPgReportCsvQuery();
  const dirty = report.filters.some(
    ({ name }) => (draft[name] ?? "") !== (applied[name as keyof ExportPgReportApiArg] ?? ""),
  );
  const guard = useLeaveGuard(dirty && !pulling, {
    title: msg.leaveTitle,
    message: msg.leaveMessage,
    stayLabel: msg.stay,
    leaveLabel: msg.leave,
    blockSearch: true,
  });

  function apply() {
    const from = draft.from ?? range.from;
    const to = draft.to ?? range.to;
    const searchField = draft.searchField;
    const search = draft.search?.trim();
    const gap = Date.parse(to) - Date.parse(from);
    const errors: Record<string, string | undefined> = {};
    for (const filter of report.filters) {
      if (filter.required && !draft[filter.name]?.trim()) errors[filter.name] = msg.filterRequired;
    }
    if (from && to && (gap < 0 || gap >= 31 * 86_400_000)) errors.to = msg.dateRange;
    if (Boolean(searchField) !== Boolean(search))
      errors[search ? "searchField" : "search"] = msg.searchPair;
    if (!form.validate(() => errors)) return;
    onRange({ from, to });
    setApplied({
      reportId: report.id,
      from,
      to,
      ...(searchField && search && { searchField, search }),
    });
    setCursors([undefined]);
    setOrderingError(undefined);
    if (query.isError) void query.refetch();
  }

  function change(field: string, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    form.clearError(field);
  }

  async function download() {
    try {
      const csv = await exportCsv(applied).unwrap();
      downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${report.id}.csv`);
    } catch (error) {
      form.fail(error, reportFields);
    }
  }

  const fields = query.isError ? extractFieldErrors(query.error) : undefined;
  const { formRef } = form;
  useEffect(() => {
    if (query.isError && extractFieldErrors(query.error)) focusFirstError(formRef.current);
  }, [formRef, query.error, query.isError]);

  if (pulling)
    return (
      <InterReportPull
        pull={reportPull(action)}
        onClose={() => setSelected(undefined)}
        onDone={() => {
          setSelected(undefined);
          void query.refetch();
        }}
      />
    );

  if (report.id === "credit-request" && action?.name === "details" && validId(action.reference)) {
    return (
      <Stack spacing={2}>
        <CreditStatus id={action.reference} />
        <Button testId="pg-report-back" onClick={() => setSelected(undefined)}>
          {msg.back}
        </Button>
        {guard}
      </Stack>
    );
  }

  return (
    <Stack spacing={2}>
      <Stack
        data-testid="pg-report-filter-form"
        direction="row"
        component="form"
        noValidate
        autoComplete="off"
        ref={form.formRef}
        gap={1}
        flexWrap="wrap"
        alignItems="flex-start"
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        {report.filters.map(({ name, label, type, options, required }) => (
          <PgField
            testId={`pg-report-field-${name.replaceAll("_", "-").toLowerCase()}`}
            key={name}
            name={name}
            label={label}
            required={required}
            value={draft[name] ?? ""}
            type={type === "date" ? "date" : "text"}
            select={type === "select"}
            InputLabelProps={type === "date" ? { shrink: true } : undefined}
            sx={{ width: { xs: "100%", sm: 180 } }}
            feedback={form.helperFor(name) ?? (dirty ? undefined : fields?.[name])}
            onChange={(event) => change(name, event.target.value)}
          >
            {type === "select" && [
              <MenuItem
                data-testid={`pg-report-option-${name.replaceAll("_", "-").toLowerCase()}-empty`}
                key=""
                value=""
              >
                —
              </MenuItem>,
              ...(options ?? []).map((item) => (
                <MenuItem
                  data-testid={`pg-report-option-${name.replaceAll("_", "-").toLowerCase()}-${item.value}`}
                  key={item.value}
                  value={item.value}
                >
                  {item.label}
                </MenuItem>
              )),
            ]}
          </PgField>
        ))}
        <Button
          testId="pg-report-apply"
          type="submit"
          variant="contained"
          disabled={query.isFetching}
        >
          {msg.apply}
        </Button>
        <Button
          testId="pg-report-export"
          variant="outlined"
          onClick={() => void download()}
          disabled={exporting.isFetching || !query.currentData || dirty}
        >
          {msg.exportCsv}
        </Button>
      </Stack>
      {query.isError ? (
        fields?.cursor ? (
          <Typography data-testid="pg-report-error" role="alert" color="error">
            {fields.cursor}
          </Typography>
        ) : !fields ? (
          <PgLoad retry={() => void query.refetch()} />
        ) : null
      ) : !query.currentData ? (
        <PgLoad />
      ) : (
        <>
          <PgTable
            testId="pg-report-table"
            label={report.label}
            rows={query.currentData.rows}
            renderActions={(index) =>
              query.currentData?.actions
                ?.filter(({ rowIndex }) => rowIndex === index)
                .flatMap(({ actions }) => actions)
                .map((item, actionIndex) => {
                  const invalidPull =
                    report.id === "inter-ft" && item.name === "pull" && !reportPull(item);
                  return (
                    <Fragment key={actionIndex}>
                      <Button
                        testId={`pg-report-action-${item.reference}-${actionIndex}`}
                        disabled={invalidPull}
                        onClick={() => setSelected(item)}
                      >
                        {item.label}
                      </Button>
                      {invalidPull && <Typography color="error">{msg.invalidPull}</Typography>}
                    </Fragment>
                  );
                })
            }
          />
          {query.currentData.rows.length <= 1 && (
            <Typography data-testid="pg-report-empty" role="status">
              {msg.noRows}
            </Typography>
          )}
        </>
      )}
      {orderingError && (
        <Typography data-testid="pg-report-order-error" role="alert" color="error">
          {orderingError}
        </Typography>
      )}
      {(cursors.length > 1 || query.currentData?.nextCursor) && (
        <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
          <Button
            testId="pg-report-previous"
            disabled={cursors.length === 1 || query.isFetching}
            onClick={() => {
              setOrderingError(undefined);
              setCursors((current) => current.slice(0, -1));
            }}
          >
            {msg.previous}
          </Button>
          <Typography data-testid="pg-report-page" role="status">
            {msg.page(cursors.length)}
          </Typography>
          <Button
            testId="pg-report-next"
            disabled={!query.currentData?.nextCursor || query.isFetching}
            onClick={() => {
              const next = query.currentData?.nextCursor;
              if (next && !cursors.includes(next)) setCursors((current) => [...current, next]);
              else setOrderingError(msg.loadFailed);
            }}
          >
            {msg.next}
          </Button>
        </Stack>
      )}
      {action &&
        (report.id === "dmp" && action.name === "invoice" && validId(action.reference) ? (
          <OwnedImpsReceipt id={action.reference} onClose={() => setSelected(undefined)} />
        ) : (
          <ReportAction action={action} onClose={() => setSelected(undefined)} />
        ))}
      <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
      {guard}
    </Stack>
  );
}

export function PgReports({ range, onRange }: { range: Range; onRange: (range: Range) => void }) {
  const msg = usePgMessages();
  const query = useListPgReportsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [params, setParams] = useSearchParams();
  const items = query.currentData?.items ?? [];
  const report = items.find(({ id }) => id === params.get("report")) ?? items[0];
  return (
    <Panel testId="pg-reports" title={msg.reports}>
      <Stack spacing={2}>
        {query.isError ? (
          <PgLoad retry={() => void query.refetch()} />
        ) : !query.currentData ? (
          <PgLoad />
        ) : !report ? (
          <Typography>{msg.noReports}</Typography>
        ) : (
          <>
            <SearchSelect
              testId="pg-report-picker"
              label={msg.reports}
              options={items}
              value={report}
              getOptionKey={({ id }) => id}
              getOptionLabel={({ label }) => label}
              onChange={(value) => {
                if (value && value.id !== report.id)
                  setParams({ tab: "reports", report: value.id });
              }}
            />
            <ReportView key={report.id} report={report} range={range} onRange={onRange} />
          </>
        )}
      </Stack>
    </Panel>
  );
}
