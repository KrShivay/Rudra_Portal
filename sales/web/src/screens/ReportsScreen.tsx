import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Card,
  Link as MuiLink,
  Stack,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  Typography,
} from "@mui/material";
import { Button, formatInr } from "@rd/ui";
import { Link, useParams } from "react-router-dom";
import { SalesError, type Client } from "../api";
import type {
  SalesReportsDetailApiResponse as Definition,
  SalesReportsExportListApiResponse as ExportList,
  SalesReportsRunApiArg,
  SalesReportsRunApiResponse as Page,
} from "../api/generated-api";
import { EmptyState, ErrorState, LoadingState, formatErrorText } from "../components/States";
import { initialRun, ReportFilters, toFileBody, type FileBody } from "../components/ReportFilters";
import type { Messages } from "../messages";
import { formatIstDate, formatIstDateTime, todayIst } from "../time";

type Props = { client: Client; m: Messages };
type Body = SalesReportsRunApiArg["body"];
type Level = { body: Body; label: string; page: Page };
type Request = { body: Body; label: string };
type Column = Definition["levels"][number]["columns"][number];
type ExportItem = ExportList["items"][number];

function fileName(name: string, date = todayIst()) {
  const safe = Array.from(name.normalize("NFKC"))
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code >= 32 && code !== 127 && !'<>:"/\\|?*'.includes(ch);
    })
    .join("")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 80);
  return `${safe || "report"}-${date}.csv`;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function cell(type: Column["type"], value: string | null) {
  if (value === null) return "—";
  if (type === "date") return formatIstDate(value);
  if (type === "datetime") return formatIstDateTime(value);
  if (type === "money" && /^-?\d+$/.test(value)) {
    // Keep the fractional digits out of floating-point arithmetic, even for large totals.
    const digits = value.replace(/^-/, "").padStart(3, "0");
    const whole = BigInt(digits.slice(0, -2)).toLocaleString("en-IN");
    return formatInr(value.startsWith("-") ? -0 : 0).replace(
      "0.00",
      whole + "." + digits.slice(-2),
    );
  }
  return value;
}
function align({ type }: Column) {
  return type === "money" || type === "number" ? "right" : "left";
}

export default function ReportsScreen(props: Props & { view?: "files" }) {
  const { reportId } = useParams();
  const { m, view } = props;
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const change = () => setOffline(!navigator.onLine);
    window.addEventListener("offline", change);
    window.addEventListener("online", change);
    return () => {
      window.removeEventListener("offline", change);
      window.removeEventListener("online", change);
    };
  }, []);
  return (
    <Stack
      spacing={2}
      data-testid="sales-reports-screen"
      sx={{ minWidth: 0, overflowWrap: "anywhere" }}
    >
      {offline && (
        <Alert severity="warning" data-testid="sales-reports-offline">
          {m.reports.offline}
        </Alert>
      )}
      {view === "files" ? (
        <>
          <MuiLink component={Link} to="/reports" data-testid="sales-files-back">
            {m.back} · {m.reports.title}
          </MuiLink>
          <Typography component="h1" variant="h1">
            {m.reports.files}
          </Typography>
          <MyFiles {...props} offline={offline} />
        </>
      ) : reportId ? (
        <>
          <MuiLink component={Link} to="/reports" data-testid="sales-report-back">
            {m.back} · {m.reports.title}
          </MuiLink>
          <Detail key={reportId} {...props} id={reportId} offline={offline} />
        </>
      ) : (
        <>
          <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
            <Typography component="h1" variant="h1">
              {m.reports.title}
            </Typography>
            <MuiLink component={Link} to="/reports/files" data-testid="sales-reports-files-link">
              {m.reports.files}
            </MuiLink>
          </Stack>
          <List {...props} />
        </>
      )}
    </Stack>
  );
}

function useRead<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<SalesError>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void load().then(
      (value) => {
        if (active) setData(value);
      },
      (err: SalesError) => {
        if (active) setError(err);
      },
    );
    return () => {
      active = false;
    };
  }, [load, revision]);
  const retry = useCallback(() => {
    setData(undefined);
    setError(undefined);
    setRevision((n) => n + 1);
  }, []);
  return { data, error, retry };
}

function List({ client, m }: Props) {
  const { data, error, retry } = useRead(client.reportsList);
  if (error)
    return (
      <ErrorState
        testId="sales-reports-error"
        retryTestId="sales-reports-retry"
        error={error}
        m={m}
        onRetry={retry}
      />
    );
  if (!data) return <LoadingState testId="sales-reports-loading" m={m} />;
  if (!data.items.length) return <EmptyState testId="sales-reports-empty" text={m.reports.empty} />;
  const groups = new Map<string, typeof data.items>();
  for (const item of data.items) {
    const group = groups.get(item.group) ?? [];
    group.push(item);
    groups.set(item.group, group);
  }
  return (
    <Stack spacing={2} data-testid="sales-reports-list">
      {Array.from(groups, ([group, items], i) => (
        <Card
          component="section"
          key={group}
          sx={{ p: 2 }}
          data-testid={"sales-reports-group-" + i}
        >
          <Typography component="h2" variant="h2">
            {group}
          </Typography>
          {items.map((item) => (
            <MuiLink
              key={item.id}
              component={Link}
              to={"/reports/" + item.id}
              data-testid={"sales-reports-item-" + item.id}
              sx={{ display: "flex", alignItems: "center", minHeight: 44 }}
            >
              {item.name}
            </MuiLink>
          ))}
        </Card>
      ))}
    </Stack>
  );
}

function Detail({ client, m, id, offline }: Props & { id: string; offline: boolean }) {
  const { data, error, retry } = useRead(useCallback(() => client.reportDetail(id), [client, id]));
  const [changedVersion, setChangedVersion] = useState<string>();
  const [problem, setProblem] = useState<SalesError>();
  const onProblem = useCallback(
    (err: SalesError) => {
      if (err.code === "SALES_REPORT_CHANGED") {
        setChangedVersion(data?.versionId);
        retry();
      } else if (err.status === 404 || err.code === "SALES_REPORT_FILE_ONLY") setProblem(err);
      else return false;
      return true;
    },
    [retry, data],
  );
  const issue = problem ?? error;
  if (issue?.status === 404)
    return <EmptyState testId="sales-report-missing" text={m.reports.missing} />;
  const fileOnly = issue?.code === "SALES_REPORT_FILE_ONLY" || data?.output.table === false;
  if (fileOnly && (!data || (!data.output.download && !data.output.background)))
    return <EmptyState testId="sales-report-file-only" text={m.reports.fileOnly} />;
  if (issue && !fileOnly)
    return (
      <ErrorState
        testId="sales-report-error"
        retryTestId="sales-report-retry"
        error={issue}
        m={m}
        onRetry={retry}
      />
    );
  return (
    <>
      {changedVersion && (
        <Alert data-testid="sales-report-changed" severity="info">
          {m.reports.changed}
        </Alert>
      )}
      {data ? (
        <>
          <Typography component="h1" variant="h1">
            {data.name}
          </Typography>
          {fileOnly && (
            <Alert severity="info" data-testid="sales-report-file-only">
              {m.reports.fileOnly}
            </Alert>
          )}
          <Results
            key={data.versionId + (fileOnly ? "-file" : "")}
            autoRun={!fileOnly && changedVersion !== data.versionId}
            fileOnly={fileOnly}
            offline={offline}
            definition={data}
            client={client}
            m={m}
            onProblem={onProblem}
          />
        </>
      ) : (
        <LoadingState testId="sales-report-loading" m={m} />
      )}
    </>
  );
}

function Results({
  autoRun,
  fileOnly,
  offline,
  client,
  m,
  definition,
  onProblem,
}: Props & {
  autoRun: boolean;
  fileOnly: boolean;
  offline: boolean;
  definition: Definition;
  onProblem: (err: SalesError) => boolean;
}) {
  const [levels, setLevels] = useState<Level[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [request, setRequest] = useState<Request | undefined>(() => {
    // Avoid a retry loop if the reloaded definition is still the rejected version.
    if (!autoRun) return undefined;
    const body = initialRun(definition, m);
    return body && { body, label: definition.name };
  });
  const [failure, setFailure] = useState<{ error: SalesError; request: Request }>();
  const [fileBusy, setFileBusy] = useState<"download" | "prepare">();
  const [fileNotice, setFileNotice] = useState<"prepared">();
  const [fileError, setFileError] = useState<{
    message: string;
    severity: "warning" | "error";
    requestId?: string;
    offerPrepare?: FileBody;
    showFilesLink?: boolean;
  }>();
  const fileInFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!request) return;
    let active = true;
    const { body, label } = request;
    void client.reportRun({ id: definition.id, body }).then(
      (page) => {
        if (!active) return;
        setLevels((previous) => {
          if (body.cursor === undefined) return [...previous, { body, label, page }];
          const last = previous[previous.length - 1];
          return [
            ...previous.slice(0, -1),
            { ...last, page: { ...page, items: [...last.page.items, ...page.items] } },
          ];
        });
        setRequest(undefined);
      },
      (err: SalesError) => {
        if (!active || onProblem(err)) return;
        setRequest(undefined);
        if (err.status === 422 && err.fieldErrors) setErrors(err.fieldErrors);
        else
          setFailure({
            request,
            error:
              err.code === "SALES_REPORT_TOO_LARGE"
                ? new SalesError(err.status, err.code, err.requestId, undefined, m.reports.tooLarge)
                : err,
          });
      },
    );
    return () => {
      active = false;
    };
  }, [request, definition, client, m, onProblem]);
  const current = levels[levels.length - 1];
  const columns = definition.levels[levels.length - 1]?.columns;
  const deeper = levels.length < definition.levels.length;
  // A run that was too slow for the screen can still be prepared as a file.
  const applied = failure?.request.body ?? current?.body;
  const t = m.reports;
  function start(next: Request) {
    setFailure(undefined);
    setFileError(undefined);
    setFileNotice(undefined);
    setRequest(next);
  }
  function handleFileError(err: SalesError, kind: "download" | "prepare", body: FileBody) {
    if (onProblem(err)) return;
    if (err.status === 422 && err.fieldErrors) {
      setErrors(err.fieldErrors);
      return;
    }
    if (kind === "download" && err.code === "SALES_REPORT_FILE_TOO_LONG") {
      setFileError({
        message: definition.output.background ? t.fileTooLongOffer : t.fileTooLong,
        severity: "warning",
        requestId: err.requestId,
        offerPrepare: definition.output.background ? body : undefined,
      });
      return;
    }
    if (kind === "prepare" && err.code === "SALES_REPORT_EXPORT_BUSY") {
      setFileError({
        message: t.fileBusy,
        severity: "warning",
        requestId: err.requestId,
        showFilesLink: true,
      });
      return;
    }
    if (err.code === "SALES_REPORT_TOO_LARGE") {
      setFileError({ message: t.tooLarge, severity: "error", requestId: err.requestId });
      return;
    }
    setFileError({
      message: formatErrorText(err, m),
      severity: err.status === 409 ? "warning" : "error",
      requestId: err.requestId,
    });
  }
  function downloadFile(body: FileBody) {
    if (fileInFlight.current) return;
    fileInFlight.current = true;
    setFileBusy("download");
    setFileError(undefined);
    setFileNotice(undefined);
    void client
      .reportDownload({ id: definition.id, body })
      .then(
        (blob) => {
          if (mounted.current) saveBlob(blob, fileName(definition.name));
        },
        (err: SalesError) => {
          if (mounted.current) handleFileError(err, "download", body);
        },
      )
      .finally(() => {
        fileInFlight.current = false;
        if (mounted.current) setFileBusy(undefined);
      });
  }
  function prepareFile(body: FileBody) {
    if (fileInFlight.current) return;
    fileInFlight.current = true;
    setFileBusy("prepare");
    setFileError(undefined);
    setFileNotice(undefined);
    void client
      .reportExportCreate({ id: definition.id, body })
      .then(
        () => {
          if (mounted.current) setFileNotice("prepared");
        },
        (err: SalesError) => {
          if (mounted.current) handleFileError(err, "prepare", body);
        },
      )
      .finally(() => {
        fileInFlight.current = false;
        if (mounted.current) setFileBusy(undefined);
      });
  }
  return (
    <>
      <ReportFilters
        client={client}
        definition={definition}
        m={m}
        busy={!!request}
        onProblem={onProblem}
        errors={errors}
        setErrors={setErrors}
        run={
          fileOnly
            ? undefined
            : (body) => {
                setLevels([]);
                start({ body, label: definition.name });
              }
        }
        fileActions={{
          canDownload: definition.output.download,
          canBackground: definition.output.background,
          busy: fileBusy,
          disabled: offline,
          applied: applied && toFileBody(applied),
          onDownload: downloadFile,
          onPrepare: prepareFile,
        }}
      />
      {fileNotice === "prepared" && (
        <Alert
          severity="success"
          data-testid="sales-report-file-prepared"
          action={
            <MuiLink component={Link} to="/reports/files" data-testid="sales-report-files-link">
              {t.files}
            </MuiLink>
          }
        >
          {t.prepared}
        </Alert>
      )}
      {fileError && (
        <Alert
          severity={fileError.severity}
          data-testid="sales-report-file-error"
          role="alert"
          action={
            fileError.offerPrepare ? (
              <Button
                testId="sales-report-prepare-from-error"
                disabled={!!fileBusy || offline}
                onClick={() => prepareFile(fileError.offerPrepare!)}
              >
                {fileBusy === "prepare" ? t.preparing : t.prepare}
              </Button>
            ) : fileError.showFilesLink ? (
              <MuiLink component={Link} to="/reports/files" data-testid="sales-report-files-link">
                {t.files}
              </MuiLink>
            ) : undefined
          }
        >
          {fileError.message}
          {fileError.requestId ? ` (${m.reference}: ${fileError.requestId})` : ""}
        </Alert>
      )}
      {levels.length > 1 && (
        <Stack
          component="nav"
          aria-label={t.levels}
          data-testid="sales-report-levels"
          direction="row"
          flexWrap="wrap"
          alignItems="center"
        >
          {levels.map(({ label }, i) =>
            i === levels.length - 1 ? (
              <Typography key={i} aria-current="page">
                {label}
              </Typography>
            ) : (
              <Button
                key={i}
                disabled={!!request}
                testId={"sales-report-level-" + i}
                onClick={() => {
                  setFailure(undefined);
                  setLevels(levels.slice(0, i + 1));
                }}
              >
                {label} ›
              </Button>
            ),
          )}
        </Stack>
      )}
      {current &&
        (current.page.items.length ? (
          <Card data-testid="sales-report-results" sx={{ overflowX: "auto", maxWidth: "100%" }}>
            <Table
              size="small"
              aria-label={definition.name}
              data-testid="sales-report-table"
              sx={{ whiteSpace: "nowrap" }}
            >
              <TableHead>
                <TableRow>
                  {columns.map((column, i) => (
                    <TableCell scope="col" key={i} align={align(column)}>
                      {column.label}
                    </TableCell>
                  ))}
                  {deeper && <TableCell scope="col">{t.open}</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {current.page.items.map(({ cells, key }, i) => {
                  const label = cell(columns[0].type, cells[0]) || t.row + " " + (i + 1);
                  return (
                    <TableRow key={i} data-testid={"sales-report-row-" + i}>
                      {columns.map((column, j) => (
                        <TableCell key={j} align={align(column)}>
                          {cell(column.type, cells[j])}
                        </TableCell>
                      ))}
                      {deeper && (
                        <TableCell>
                          {key !== null && (
                            <Button
                              disabled={!!request}
                              testId={"sales-report-open-" + i}
                              aria-label={t.open + " " + label}
                              onClick={() =>
                                start({
                                  body: {
                                    ...current.body,
                                    path: [...(current.body.path ?? []), key],
                                  },
                                  label,
                                })
                              }
                            >
                              {t.open}
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        ) : (
          <EmptyState testId="sales-report-empty" text={t.noRows} />
        ))}
      {current?.page.capped && (
        <Alert severity="info" data-testid="sales-report-capped">
          {t.capped}
        </Alert>
      )}
      {request ? (
        <LoadingState testId="sales-report-running" m={m} />
      ) : failure ? (
        <ErrorState
          testId="sales-report-run-error"
          retryTestId="sales-report-run-retry"
          error={failure.error}
          m={m}
          onRetry={() => start(failure.request)}
        />
      ) : (
        current &&
        current.page.nextCursor !== null && (
          <Button
            testId="sales-report-load-more"
            onClick={() =>
              start({
                label: current.label,
                body: { ...current.body, cursor: current.page.nextCursor ?? undefined },
              })
            }
          >
            {m.member.loadMore}
          </Button>
        )
      )}
    </>
  );
}

function MyFiles({ client, m, offline }: Props & { offline: boolean }) {
  const [data, setData] = useState<ExportList>();
  const [error, setError] = useState<SalesError>();
  const [downloadingId, setDownloadingId] = useState<string>();
  const [fileError, setFileError] = useState<{
    message: string;
    severity: "warning" | "error";
    requestId?: string;
  }>();
  const [visible, setVisible] = useState(() => document.visibilityState !== "hidden");
  const downloadInFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const load = useCallback(
    (reset = false) => {
      if (reset) {
        setData(undefined);
        setError(undefined);
      }
      return client.reportExportsList().then(
        (result) => {
          if (mounted.current) {
            setData(result);
            setError(undefined);
          }
        },
        (err: SalesError) => {
          if (mounted.current && (reset || !data)) setError(err);
        },
      );
    },
    [client, data],
  );
  useEffect(() => {
    let active = true;
    void client.reportExportsList().then(
      (result) => {
        if (active) setData(result);
      },
      (err: SalesError) => {
        if (active) setError(err);
      },
    );
    return () => {
      active = false;
    };
  }, [client]);
  useEffect(() => {
    const onVisibility = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);
  const hasPending = Boolean(
    data?.items.some((item) => item.status === "queued" || item.status === "running"),
  );
  useEffect(() => {
    if (!hasPending || !visible || offline) return;
    const id = window.setInterval(() => {
      void client.reportExportsList().then(
        (result) => {
          if (mounted.current) {
            setData(result);
            setError(undefined);
          }
        },
        () => {
          // Keep current rows on screen during a transient poll failure.
        },
      );
    }, 10_000);
    return () => window.clearInterval(id);
  }, [hasPending, visible, offline, client]);
  const t = m.reports;
  function downloadExport(item: ExportItem) {
    if (downloadInFlight.current) return;
    downloadInFlight.current = true;
    setDownloadingId(item.id);
    setFileError(undefined);
    void client
      .reportExportFile(item.id)
      .then(
        (blob) => {
          if (mounted.current)
            saveBlob(blob, fileName(item.name, todayIst(Date.parse(item.createdAt))));
        },
        (err: SalesError) => {
          if (!mounted.current) return;
          if (err.code === "SALES_REPORT_EXPORT_EXPIRED") {
            setFileError({ message: t.fileExpired, severity: "warning", requestId: err.requestId });
            void load();
          } else if (err.code === "SALES_REPORT_EXPORT_NOT_READY") {
            setFileError({
              message: t.fileNotReady,
              severity: "warning",
              requestId: err.requestId,
            });
            void load();
          } else if (err.status === 404 || err.code === "SALES_REPORT_EXPORT_NOT_FOUND") {
            setFileError({ message: t.fileMissing, severity: "warning", requestId: err.requestId });
            void load();
          } else {
            setFileError({
              message: formatErrorText(err, m),
              severity: "error",
              requestId: err.requestId,
            });
          }
        },
      )
      .finally(() => {
        downloadInFlight.current = false;
        if (mounted.current) setDownloadingId(undefined);
      });
  }
  if (error)
    return (
      <ErrorState
        testId="sales-files-error"
        retryTestId="sales-files-retry"
        error={error}
        m={m}
        onRetry={() => void load(true)}
      />
    );
  if (!data) return <LoadingState testId="sales-files-loading" m={m} />;
  if (!data.items.length) return <EmptyState testId="sales-files-empty" text={t.filesEmpty} />;
  return (
    <Stack spacing={2} data-testid="sales-files-list">
      {fileError && (
        <Alert severity={fileError.severity} data-testid="sales-files-action-error" role="alert">
          {fileError.message}
          {fileError.requestId ? ` (${m.reference}: ${fileError.requestId})` : ""}
        </Alert>
      )}
      <Card sx={{ overflowX: "auto", maxWidth: "100%" }}>
        <Table size="small" aria-label={t.files} data-testid="sales-files-table">
          <TableHead>
            <TableRow>
              <TableCell scope="col">{t.fileName}</TableCell>
              <TableCell scope="col">{t.fileStatus}</TableCell>
              <TableCell scope="col">{t.fileCreated}</TableCell>
              <TableCell scope="col" align="right">
                {t.fileRows}
              </TableCell>
              <TableCell scope="col">{t.fileExpires}</TableCell>
              <TableCell scope="col">{t.fileAction}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {data.items.map((item) => (
              <TableRow key={item.id} data-testid={"sales-file-row-" + item.id}>
                <TableCell>{item.name}</TableCell>
                <TableCell>
                  <Typography variant="body2">{t.fileStatuses[item.status]}</Typography>
                  {item.status === "failed" && (
                    <Typography variant="caption" color="error" display="block">
                      {t.fileFailures[item.failure ?? "error"]}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{formatIstDateTime(item.createdAt)}</TableCell>
                <TableCell align="right">
                  {item.rowCount !== null ? item.rowCount.toLocaleString("en-IN") : "—"}
                  {item.capped && (
                    <Typography variant="caption" color="text.secondary" display="block">
                      {t.fileCapped}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{item.expiresAt ? formatIstDateTime(item.expiresAt) : "—"}</TableCell>
                <TableCell>
                  {item.status === "ready" ? (
                    <Button
                      testId={"sales-file-download-" + item.id}
                      disabled={!!downloadingId || offline}
                      onClick={() => downloadExport(item)}
                    >
                      {downloadingId === item.id ? t.downloading : t.download}
                    </Button>
                  ) : (
                    "—"
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Stack>
  );
}
