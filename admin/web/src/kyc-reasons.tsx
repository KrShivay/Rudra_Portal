import { useRef, useState } from "react";
import { MenuItem, TextField } from "@mui/material";
import { Alert, Box, Button, Panel, Stack, StatusBadge, Typography, usePackMessages } from "@rd/ui";
import {
  useCreateKycReviewReasonMutation,
  useGetKycCasesV1ReasonsQuery,
  useRestoreKycReviewReasonMutation,
  useRetireKycReviewReasonMutation,
  useUpdateKycReviewReasonMutation,
  type GetKycCasesV1ReasonsApiResponse,
} from "./api/generated-api";
import { ActionDialog, field, QueryError, type FieldHelp } from "./forms";
import { messages as bundledMessages } from "./messages";

type Reason = GetKycCasesV1ReasonsApiResponse["items"][number];
type Scope = Reason["scope"];
type Action = { kind: "add" } | { kind: "edit" | "retire" | "restore"; reason: Reason };

const scopes: Scope[] = ["both", "document", "case"];

const errorCode = (error: unknown) =>
  (error as { data?: { code?: unknown } } | undefined)?.data?.code;

export default function KycReasonsPage() {
  const m = usePackMessages("admin.messages", bundledMessages);
  const reasons = useGetKycCasesV1ReasonsQuery(
    { includeRetired: "true" },
    { refetchOnMountOrArgChange: true },
  );
  const [action, setAction] = useState<Action>();
  const [notice, setNotice] = useState<"saved" | "stale">();
  const scopeName = { both: m.kycScopeBoth, document: m.kycScopeDocument, case: m.kycScopeCase };

  function open(next: Action) {
    setNotice(undefined);
    setAction(next);
  }

  async function done(result: "saved" | "stale") {
    await reasons.refetch();
    setAction(undefined);
    setNotice(result);
  }

  return (
    <Stack spacing={2} data-testid="admin-kyc-reasons">
      <Typography component="h1" variant="h1">
        {m.kycReasons}
      </Typography>
      <Typography color="text.secondary">{m.kycReasonsHint}</Typography>
      {notice && (
        <Alert
          severity={notice === "saved" ? "success" : "warning"}
          data-testid={`admin-kyc-reasons-${notice}`}
        >
          {notice === "saved" ? m.kycReasonSaved : m.kycReasonStale}
        </Alert>
      )}
      {reasons.isError ? (
        <QueryError
          error={reasons.error}
          retry={reasons.refetch}
          testId="admin-kyc-reasons-load-error"
        />
      ) : !reasons.data ? (
        <Typography role="status" data-testid="admin-kyc-reasons-loading">
          {m.loading}
        </Typography>
      ) : (
        <Box sx={{ maxWidth: 760 }}>
          <Stack spacing={2} alignItems="flex-start">
            <Button
              variant="contained"
              testId="admin-kyc-reason-add"
              onClick={() => open({ kind: "add" })}
            >
              {m.kycReasonAdd}
            </Button>
            <Box sx={{ width: "100%" }}>
              <Panel title={m.kycReasons} testId="admin-kyc-reasons-list">
                <Stack spacing={2}>
                  {reasons.data.items.length === 0 && (
                    <Typography data-testid="admin-kyc-reasons-empty">{m.kycNoReasons}</Typography>
                  )}
                  {reasons.data.items.map((reason) => (
                    <Stack
                      key={reason.code}
                      direction="row"
                      flexWrap="wrap"
                      alignItems="center"
                      gap={1.5}
                      data-testid={`admin-kyc-reason-row-${reason.code}`}
                    >
                      <Box sx={{ flex: "1 1 240px", minWidth: 0, overflowWrap: "anywhere" }}>
                        <Typography fontWeight={600}>{reason.labelEn}</Typography>
                        <Typography lang="hi">{reason.labelHi}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {reason.code} · {scopeName[reason.scope]}
                        </Typography>
                      </Box>
                      <StatusBadge
                        status={reason.status === "active" ? "success" : "failed"}
                        label={reason.status === "active" ? m.kycActive : m.kycRetired}
                      />
                      <Button
                        size="small"
                        variant="outlined"
                        testId={`admin-kyc-reason-edit-${reason.code}`}
                        aria-label={`${m.kycReasonEdit}: ${reason.code}`}
                        onClick={() => open({ kind: "edit", reason })}
                      >
                        {m.kycReasonEdit}
                      </Button>
                      {/* The server keeps OTHER active: officers always need one general reason. */}
                      {reason.code === "OTHER" &&
                      reason.status === "active" ? null : reason.status === "active" ? (
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          testId={`admin-kyc-reason-retire-${reason.code}`}
                          aria-label={`${m.kycReasonRetire}: ${reason.code}`}
                          onClick={() => open({ kind: "retire", reason })}
                        >
                          {m.kycReasonRetire}
                        </Button>
                      ) : (
                        <Button
                          size="small"
                          variant="outlined"
                          testId={`admin-kyc-reason-restore-${reason.code}`}
                          aria-label={`${m.kycReasonRestore}: ${reason.code}`}
                          onClick={() => open({ kind: "restore", reason })}
                        >
                          {m.kycReasonRestore}
                        </Button>
                      )}
                    </Stack>
                  ))}
                </Stack>
              </Panel>
            </Box>
          </Stack>
        </Box>
      )}
      {action && <ReasonDialog action={action} close={() => setAction(undefined)} done={done} />}
    </Stack>
  );
}

function ReasonDialog({
  action,
  close,
  done,
}: {
  action: Action;
  close: () => void;
  done: (result: "saved" | "stale") => Promise<void>;
}) {
  const m = usePackMessages("admin.messages", bundledMessages);
  const [create] = useCreateKycReviewReasonMutation();
  const [update] = useUpdateKycReviewReasonMutation();
  const [retire] = useRetireKycReviewReasonMutation();
  const [restore] = useRestoreKycReviewReasonMutation();
  const [takenCode, setTakenCode] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);
  // One reference per attempt, kept while the same attempt has no known result.
  const attempt = useRef<{ payload: string; clientRef: string }>();
  const current = action.kind === "add" ? undefined : action.reason;
  const title = {
    add: m.kycReasonAdd,
    edit: m.kycReasonEdit,
    retire: m.kycReasonRetire,
    restore: m.kycReasonRestore,
  }[action.kind];
  const explain = {
    add: m.kycReasonAddBody,
    edit: m.kycReasonEditBody,
    retire: m.kycReasonRetireBody,
    restore: m.kycReasonRestoreBody,
  }[action.kind];

  function send(data: FormData, clientRef: string) {
    const reason = field(data, "reason").trim();
    if (!current)
      return create({
        body: {
          clientRef,
          code: field(data, "code").trim(),
          labelEn: field(data, "labelEn").trim(),
          labelHi: field(data, "labelHi").trim(),
          scope: field(data, "scope") as Scope,
          reason,
        },
      }).unwrap();
    const { code, version: expectedVersion } = current;
    if (action.kind === "edit")
      return update({
        code,
        body: {
          clientRef,
          expectedVersion,
          labelEn: field(data, "labelEn").trim(),
          labelHi: field(data, "labelHi").trim(),
          scope: field(data, "scope") as Scope,
          reason,
        },
      }).unwrap();
    const change = action.kind === "retire" ? retire : restore;
    return change({ code, body: { clientRef, expectedVersion, reason } }).unwrap();
  }

  async function submit(data: FormData) {
    const payload = JSON.stringify([...data.entries()]);
    if (attempt.current?.payload !== payload)
      attempt.current = { payload, clientRef: crypto.randomUUID() };
    setTakenCode(false);
    try {
      await send(data, attempt.current.clientRef);
    } catch (error) {
      const status = (error as { status?: unknown }).status;
      // A refusal is a known result; only a lost or failed response keeps the reference.
      if (typeof status === "number" && status < 500) attempt.current = undefined;
      if (errorCode(error) === "KYC_REASON_VERSION_MISMATCH") return done("stale");
      if (errorCode(error) !== "KYC_REASON_CODE_EXISTS") throw error;
      setTakenCode(true);
      codeInput.current?.focus();
      return;
    }
    await done("saved");
  }

  return (
    <ActionDialog
      testId="admin-kyc-reason-dialog"
      title={current ? `${title}: ${current.code}` : title}
      label={m.confirm}
      destructive={action.kind === "retire"}
      close={close}
      submit={submit}
    >
      {(_, help) => (
        <>
          <Typography data-testid="admin-kyc-reason-explain">{explain}</Typography>
          {action.kind === "add" && (
            <TextField
              data-testid="admin-kyc-reason-code-field"
              name="code"
              label={m.kycReasonCode}
              required
              autoFocus
              autoComplete="off"
              inputRef={codeInput}
              onChange={() => setTakenCode(false)}
              inputProps={{
                maxLength: 64,
                pattern: "[A-Z][A-Z0-9_]+",
                "data-testid": "admin-kyc-reason-code",
              }}
              {...help("code")}
              error={takenCode || help("code").error}
              helperText={
                takenCode ? m.kycReasonCodeExists : (help("code").helperText ?? m.kycReasonCodeHint)
              }
            />
          )}
          {(action.kind === "add" || action.kind === "edit") && (
            <LabelFields reason={current} help={help} />
          )}
          <TextField
            data-testid="admin-kyc-reason-note-field"
            name="reason"
            label={m.reason}
            required
            multiline
            autoComplete="off"
            inputProps={{ minLength: 3, maxLength: 500, "data-testid": "admin-kyc-reason-note" }}
            {...help("reason")}
            helperText={help("reason").helperText ?? m.reasonHint}
          />
        </>
      )}
    </ActionDialog>
  );
}

function LabelFields({ reason, help }: { reason?: Reason; help: FieldHelp }) {
  const m = usePackMessages("admin.messages", bundledMessages);
  return (
    <>
      {(["labelEn", "labelHi"] as const).map((name) => {
        const testId = `admin-kyc-reason-${name === "labelEn" ? "label-en" : "label-hi"}`;
        return (
          <TextField
            key={name}
            data-testid={`${testId}-field`}
            name={name}
            label={name === "labelEn" ? m.kycReasonLabelEn : m.kycReasonLabelHi}
            defaultValue={reason?.[name] ?? ""}
            required
            autoComplete="off"
            inputProps={{ maxLength: 200, "data-testid": testId }}
            {...help(name)}
          />
        );
      })}
      <TextField
        select
        data-testid="admin-kyc-reason-scope-field"
        name="scope"
        label={m.kycReasonScope}
        defaultValue={reason?.scope ?? "both"}
        SelectProps={{
          SelectDisplayProps: { "data-testid": "admin-kyc-reason-scope" } as object,
        }}
        {...help("scope")}
      >
        {scopes.map((scope) => (
          <MenuItem key={scope} value={scope} data-testid={`admin-kyc-reason-scope-${scope}`}>
            {{ both: m.kycScopeBoth, document: m.kycScopeDocument, case: m.kycScopeCase }[scope]}
          </MenuItem>
        ))}
      </TextField>
    </>
  );
}
