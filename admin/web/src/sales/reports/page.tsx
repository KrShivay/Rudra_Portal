import { useEffect, useState } from "react";
import { TableCell, TableRow } from "@mui/material";
import { useMatch, useNavigate, useParams } from "react-router-dom";
import { Alert, DataTable, Stack, Typography, formatDateTime } from "@rd/ui";
import { api, type GetAdminAuthV1MeApiResponse as Profile } from "../../api/generated-api";
import { can } from "../../roles/access";
import { reportsPath } from "../access";
import { Act, Actions, ReportContext, Tick, useCopy } from "./fields";
import { useReports } from "./messages";
import type { Detail } from "./model";
import { Editor } from "./editor";

function List({ manage }: { manage: boolean }) {
  const m = useCopy();
  const navigate = useNavigate();
  const [all, setAll] = useState(false);
  const query = api.useListAdminReportsQuery(undefined, { refetchOnMountOrArgChange: true });
  const items = query.data?.items.filter((r) => all || r.status !== "archived");
  return (
    <Stack spacing={2} data-testid="admin-reports">
      <Typography variant="h1" component="h1">
        {m.reports}
      </Typography>
      <Actions>
        {manage && (
          <Act primary name="new" click={() => navigate(reportsPath + "/new")}>
            {m.create}
          </Act>
        )}
        <Tick name="includeArchived" checked={all} label={m.include} set={setAll} />
      </Actions>
      {query.isError || !items ? (
        <State error={query.isError} retry={query.refetch} />
      ) : !items.length ? (
        <Typography role="status" data-testid="report-list-empty">
          {m.empty}
        </Typography>
      ) : (
        <DataTable
          testId="report-list"
          title={m.reports}
          mobileCards
          columns={[m.group, m.name, m.status, m.changed].map((label) => ({
            label,
            mobileLabel: label,
          }))}
        >
          {items.map(({ latest, status, id, updatedAt, publishedVersionNo: n }) => (
            <TableRow key={id} data-testid={"report-row-" + id}>
              <TableCell>{m.language === "hi" ? latest.groupHi : latest.groupEn}</TableCell>
              <TableCell>
                <Act name={"open-" + id} click={() => navigate(reportsPath + "/" + id)}>
                  {m.language === "hi" ? latest.nameHi : latest.nameEn}
                </Act>
              </TableCell>
              <TableCell>
                {status === "archived"
                  ? m.archived
                  : !n
                    ? m.draft
                    : m.published +
                      " v" +
                      n +
                      (latest.versionNo > n ? " · " + m.newer + " v" + latest.versionNo : "")}
              </TableCell>
              <TableCell>{formatDateTime(updatedAt)}</TableCell>
            </TableRow>
          ))}
        </DataTable>
      )}
    </Stack>
  );
}

function State({ error, retry }: { error: boolean; retry: () => unknown }) {
  const m = useCopy();
  return error ? (
    <Alert
      severity="error"
      data-testid="report-error"
      action={
        <Act name="retry" click={retry}>
          {m.retry}
        </Act>
      }
    >
      {m.failed}
    </Alert>
  ) : (
    <Typography role="status" data-testid="report-loading">
      {m.loading}
    </Typography>
  );
}

function Load({ id, manage }: { id?: string; manage: boolean }) {
  const options = api.useGetAdminReportOptionsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [fetchReport, report] = api.useLazyGetAdminReportQuery();
  // Only the initial fetch gates mounting. A failed reload must leave the draft in place.
  const [initial, setInitial] = useState<Detail>();
  useEffect(() => {
    if (id) void fetchReport({ id });
  }, [id, fetchReport]);
  useEffect(() => {
    if (report.isSuccess && !report.isFetching) setInitial(report.currentData);
  }, [report.isSuccess, report.isFetching, report.currentData]);
  if (options.isError || !options.data)
    return <State error={options.isError} retry={options.refetch} />;
  if (id && !initial) return <State error={report.isError} retry={() => fetchReport({ id })} />;
  return (
    <Editor
      options={options.data}
      initial={initial}
      manage={manage}
      reload={() => fetchReport({ id: id! }).unwrap()}
    />
  );
}

export default function Reports({ profile }: { profile: Profile }) {
  const messages = useReports();
  const manage = can(profile, "admin.report-config.manage");
  const { reportId } = useParams();
  const create = useMatch(reportsPath + "/new");
  return (
    <ReportContext.Provider value={messages}>
      {reportId || create ? (
        <Load key={reportId ?? "new"} id={reportId} manage={manage} />
      ) : (
        <List manage={manage} />
      )}
    </ReportContext.Provider>
  );
}
