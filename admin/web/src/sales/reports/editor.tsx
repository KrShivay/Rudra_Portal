import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Panel, Stack, Typography, formatDateTime, useToast } from "@rd/ui";
import { api } from "../../api/generated-api";
import { ActionDialog } from "../../forms";
import { mayLeave, useLeaveWarning } from "../../leave";
import { reportsPath } from "../access";
import { EmployeePicker, problem, reasonError, type PickedEmployee } from "../common";
import { Act, Actions, Grid, Input, Issue, Issues, useCopy, useFocus } from "./fields";
import {
  draftOf,
  prepare,
  type Detail,
  type Draft,
  type Errors,
  type Options,
  type Version,
} from "./model";
import { Setup } from "./setup";
import { Preview } from "./preview";

type Action = "publish" | "rollback" | "archive" | "restore";
function Confirmation({
  action,
  version,
  options,
  close,
  submit,
}: {
  action: Action;
  version?: Version;
  options: Options;
  close: () => void;
  submit: (reason: string) => Promise<void>;
}) {
  const m = useCopy();
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  useFocus(errors);
  return (
    <ActionDialog
      title={m[action]}
      testId="report-confirm"
      label={m.confirm}
      cancelLabel={m.cancelPickUp}
      destructive={action === "archive" || action === "rollback"}
      close={close}
      validate={false}
      submit={async () => {
        const found = reasonError(reason);
        if (found.reason) return setErrors({ confirmReason: found.reason });
        try {
          await submit(reason.trim());
        } catch (error) {
          const { reason, ...rest } = problem(error).fieldErrors;
          setErrors(reason ? { ...rest, confirmReason: reason } : rest);
        }
      }}
    >
      {() => (
        <Issues.Provider value={errors}>
          {version ? (
            <Stack spacing={1}>
              <Typography>
                {m[action]} · v{version.versionNo} ·{" "}
                {m.language === "hi" ? version.nameHi : version.nameEn}
              </Typography>
              <Issue path="versionId" />
              <Typography>
                {m.roles} ·{" "}
                {version.roleIds
                  .map((id) => options.roles.find((r) => r.id === id)?.name ?? m.inactive)
                  .join(", ") || m.none}
              </Typography>
              <Issue path="roleIds" children />
            </Stack>
          ) : (
            <Typography>{m.hidden}</Typography>
          )}
          <Issue path="$" />
          <Issue path="expectedVersion" />
          <Input
            name="confirmReason"
            required
            label={m.reason}
            value={reason}
            set={setReason}
            limit={500}
          />
        </Issues.Provider>
      )}
    </ActionDialog>
  );
}

export function Editor({
  initial,
  reload,
  options,
  manage,
}: {
  initial?: Detail;
  reload: () => Promise<Detail>;
  options: Options;
  manage: boolean;
}) {
  const m = useCopy();
  const navigate = useNavigate();
  const toast = useToast();
  const [detail, setDetail] = useState(initial);
  const [draft, setDraft] = useState(() => draftOf(options, initial?.latest));
  const [view, setView] = useState<Version>();
  const [copied, setCopied] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [reason, setReason] = useState("");
  const [action, setAction] = useState<Action>();
  const [errors, setErrors] = useState<Errors>({});
  const [conflict, setConflict] = useState(false);
  const [employee, setEmployee] = useState<PickedEmployee | null>(null);
  const [language, setLanguage] = useState(m.language);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [create] = api.useCreateAdminReportMutation();
  const [save] = api.useSaveAdminReportVersionMutation();
  const [publish] = api.usePublishAdminReportMutation();
  const [status] = api.useSetAdminReportStatusMutation();
  const [getVersion] = api.useLazyGetAdminReportVersionQuery();
  const displayed = view ?? detail?.latest;
  const invalid = view ? view.config === null : !copied && detail?.latest.config === null;
  const readOnly = !manage || !!view || invalid;
  const shown = view ? draftOf(options, view) : draft;
  const live = detail?.versions.find((v) => v.id === detail.publishedVersionId);
  const target = action === "publish" || action === "rollback" ? displayed : undefined;
  const archived = detail?.status === "archived";
  useLeaveWarning(dirty, m.discard);
  useFocus(errors);
  useEffect(() => {
    if (conflict) document.getElementById("report-conflict")?.focus();
  }, [conflict]);
  function resetPreview() {
    setRevision((n) => n + 1);
    setErrors({});
  }
  function edit(patch: Partial<Draft>) {
    if (readOnly) return;
    setDraft({ ...draft, ...patch });
    setDirty(true);
    resetPreview();
  }
  function switchView(version?: Version) {
    setView(version);
    resetPreview();
    document.getElementById("report-heading")?.focus();
  }
  function load(data: Detail) {
    setDetail(data);
    setDraft(draftOf(options, data.latest));
    setDirty(false);
    setReason("");
    setCopied(false);
    setConflict(false);
    switchView();
  }
  function fail(found: Errors) {
    setErrors(Object.keys(found).length ? found : { $: "failed" });
  }
  async function once(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setErrors({});
    try {
      await work();
    } catch (error) {
      const issue = problem(error);
      if (issue.code === "VERSION_CONFLICT") {
        setAction(undefined);
        setConflict(true);
      } else if (action && Object.keys(issue.fieldErrors).length) throw error;
      else {
        setAction(undefined);
        fail(issue.fieldErrors);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function saveDraft() {
    if (readOnly) return;
    const found = reasonError(reason);
    const config = prepare(draft, options, found);
    for (const k of ["nameEn", "nameHi", "groupEn", "groupHi"] as const)
      if (!draft[k].trim()) found[k] = "FIELD_REQUIRED";
    const sort = Number(draft.sort);
    if (!draft.sort.trim() || !Number.isInteger(sort) || sort < 0 || sort > 9999)
      found.sort = "FIELD_OUT_OF_RANGE";
    if (Object.keys(found).length) return fail(found);
    const body = { ...draft, config, sort, reason: reason.trim() };
    void once(async () => {
      const data = detail
        ? await save({ id: detail.id, body: { ...body, expectedVersion: detail.version } }).unwrap()
        : await create({ body }).unwrap();
      load(data);
      toast.notify({ severity: "success", message: m.saved });
      if (!detail) navigate(reportsPath + "/" + data.id, { replace: true });
    });
  }
  function confirm(why: string) {
    return once(async () => {
      if (!detail || !manage) return;
      const { id, version: expectedVersion } = detail;
      const body = { expectedVersion, reason: why };
      const data = target
        ? await publish({ id, body: { ...body, versionId: target.id } }).unwrap()
        : await status({
            id,
            body: { ...body, status: archived ? "active" : "archived" },
          }).unwrap();
      setDetail(data);
      setAction(undefined);
      setConflict(false);
      resetPreview();
      toast.notify({ severity: "success", message: m.saved });
    });
  }
  const publishing =
    live && displayed && displayed.versionNo < live.versionNo ? "rollback" : "publish";
  const editable = manage && !invalid;
  return (
    <Issues.Provider value={errors}>
      <Stack
        spacing={2}
        data-testid="report-editor"
        sx={{
          minWidth: 0,
          overflowWrap: "anywhere",
          "& fieldset": { minWidth: 0, border: 0, p: 0, m: 0 },
          "& button": { minHeight: 44 },
        }}
      >
        <Actions>
          <Act
            name="back"
            click={() => {
              if (mayLeave()) navigate(reportsPath);
            }}
          >
            {m.backList}
          </Act>
          {view && (
            <Act name="return" click={() => switchView()}>
              {m.returnEditor}
            </Act>
          )}
        </Actions>
        <Typography id="report-heading" tabIndex={-1} component="h1" variant="h1">
          {displayed
            ? (m.language === "hi" ? displayed.nameHi : displayed.nameEn) +
              " · v" +
              displayed.versionNo
            : m.create}
        </Typography>
        {dirty && <Typography data-testid="report-dirty">{m.unsaved}</Typography>}
        {readOnly && <Typography data-testid="report-read-only">{m.readOnly}</Typography>}
        {conflict && detail && (
          <Alert
            severity="warning"
            id="report-conflict"
            tabIndex={-1}
            data-testid="report-conflict"
            action={
              <Act
                name="reload"
                disabled={busy}
                click={() => {
                  if (mayLeave()) void once(async () => load(await reload()));
                }}
              >
                {m.reload}
              </Act>
            }
          >
            {m.conflict}
          </Alert>
        )}
        <Issue path="$" />
        <Issue path="expectedVersion" />
        {detail && (
          <Panel title={m.versions} testId="report-versions">
            <Stack spacing={1}>
              {archived && <Typography data-testid="report-archived">{m.archived}</Typography>}
              {detail.versions.map((v) => (
                <Actions key={v.id}>
                  <Act
                    name={"version-" + v.versionNo}
                    disabled={busy || v.id === view?.id}
                    click={() =>
                      void once(async () =>
                        switchView(
                          v.id === detail.latest.id
                            ? detail.latest
                            : await getVersion({ id: detail.id, versionId: v.id }).unwrap(),
                        ),
                      )
                    }
                  >
                    {m.openVersion} v{v.versionNo}
                  </Act>
                  <Typography data-testid={"report-version-info-" + v.versionNo}>
                    {v.createdByName ?? "—"} · {formatDateTime(v.createdAt)}
                    {v.id === live?.id ? " · " + m.published : ""}
                  </Typography>
                </Actions>
              ))}
              <Actions>
                {editable && view && (
                  <Act
                    name="copy"
                    disabled={busy}
                    click={() => {
                      if (mayLeave()) {
                        setDraft(draftOf(options, view));
                        setReason("");
                        setCopied(true);
                        setDirty(true);
                        switchView();
                      }
                    }}
                  >
                    {m.copyVersion}
                  </Act>
                )}
                {editable && !archived && displayed?.id !== live?.id && (view || !dirty) && (
                  <Act
                    name={publishing}
                    primary
                    disabled={busy}
                    click={() => setAction(publishing)}
                  >
                    {m[publishing]} v{displayed?.versionNo}
                  </Act>
                )}
                {manage && (
                  <Act
                    name={archived ? "restore" : "archive"}
                    disabled={busy}
                    click={() => setAction(archived ? "restore" : "archive")}
                  >
                    {archived ? m.restore : m.archive}
                  </Act>
                )}
              </Actions>
            </Stack>
          </Panel>
        )}
        {invalid ? (
          <Alert severity="warning" data-testid="report-invalid">
            {m.FIELD_REPORT_OUTDATED_VERSION}
          </Alert>
        ) : (
          <>
            {editable && (
              <Panel title={m.preview} testId="report-employee-panel">
                <Stack spacing={2}>
                  <Typography>{m.privacy}</Typography>
                  <Grid>
                    <EmployeePicker
                      testId="report-employee"
                      label={m.employee}
                      value={employee}
                      onChange={(item) => {
                        setEmployee(item);
                        resetPreview();
                      }}
                      field={{
                        name: "employeeId",
                        error: !!errors.employeeId,
                        helperText: errors.employeeId ? m.errorText(errors.employeeId) : undefined,
                      }}
                    />
                    <Input
                      name="language"
                      label={m.languageLabel}
                      value={language}
                      choices={[
                        { value: "en", label: m.english },
                        { value: "hi", label: m.hindi },
                      ]}
                      set={(v) => {
                        setLanguage(v as typeof language);
                        resetPreview();
                      }}
                    />
                  </Grid>
                </Stack>
              </Panel>
            )}
            <fieldset disabled={readOnly || busy} data-testid="report-form">
              <Stack spacing={2}>
                <Setup
                  key={view?.id ?? detail?.latest.id ?? "edit"}
                  draft={shown}
                  options={options}
                  edit={edit}
                  readOnly={readOnly}
                  employeeId={editable ? employee?.id : undefined}
                  fail={fail}
                />
                {!readOnly && (
                  <>
                    <Typography>{m.saveHint}</Typography>
                    <Input
                      name="reason"
                      label={m.reason}
                      hint={m.reasonHint}
                      value={reason}
                      limit={500}
                      required
                      set={(v) => {
                        setReason(v);
                        if (errors.reason) setErrors(({ reason: _reason, ...rest }) => rest);
                        setDirty(true);
                      }}
                    />
                    <Actions>
                      <Act primary name="save" disabled={busy} click={saveDraft}>
                        {m.saveVersion}
                      </Act>
                    </Actions>
                  </>
                )}
              </Stack>
            </fieldset>
            {editable && (
              <Preview
                key={revision}
                draft={shown}
                options={options}
                employeeId={employee?.id}
                language={language}
                clear={() => setErrors({})}
                fail={fail}
              />
            )}
          </>
        )}
        {action && (
          <Confirmation
            action={action}
            options={options}
            version={target}
            close={() => setAction(undefined)}
            submit={confirm}
          />
        )}
      </Stack>
    </Issues.Provider>
  );
}
