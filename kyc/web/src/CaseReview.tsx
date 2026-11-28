import { useCallback, useId, useState, type FormEvent } from "react";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  MenuItem,
  TextField,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import ArrowBackOutlined from "@mui/icons-material/ArrowBackOutlined";
import { Alert, Box, Button, KeyValueList, Paper, Stack, Typography } from "@rd/ui";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ApiError,
  isOpen,
  type CaseDetail,
  type CaseDocument,
  type DocumentDecision,
  type KycApi,
  type Outcome,
  type Reason,
  type Staff,
} from "./api";
import { DocumentViewer } from "./DocumentViewer";
import { Loading, RequestError, useQuery, useSubmission } from "./forms";
import { messages as m, statuses } from "./messages";
import { CaseBadge, dateTime } from "./tables";

const panel = { p: { xs: 2, sm: 2.5 }, minWidth: 0, overflowWrap: "anywhere" } as const;
const reasonLabel = (reasons: Reason[], code: string) =>
  reasons.find((reason) => reason.code === code)?.label ?? code;

const sectionLabels: Record<string, string> = {
  personal: "Personal details",
  address: "Address",
  declarations: "Declarations",
  business: "Business details",
  pan: "PAN",
  aadhaar: "Aadhaar",
  bank: "Bank account",
};

const sectionFields: Record<string, readonly { key: string; label: string }[]> = {
  personal: [
    { key: "personal.name", label: "Full name" },
    { key: "personal.dob", label: "Date of birth" },
    { key: "personal.email", label: "Email" },
    { key: "personal.gender", label: "Gender" },
    { key: "personal.education", label: "Education" },
    { key: "personal.maritalStatus", label: "Marital status" },
    { key: "personal.religion", label: "Religion" },
    { key: "personal.referralCode", label: "Referral code" },
    { key: "personal.employeeCode", label: "Employee code" },
  ],
  address: [
    { key: "address.line1", label: "Address line 1" },
    { key: "address.line2", label: "Address line 2" },
    { key: "address.pincode", label: "PIN code" },
    { key: "address.state", label: "State" },
    { key: "address.district", label: "District" },
    { key: "address.tehsil", label: "Tehsil" },
  ],
  declarations: [
    { key: "declarations.politicallyExposed", label: "Politically exposed" },
    { key: "declarations.selfDeclared", label: "Self declaration" },
  ],
  business: [
    { key: "business.name", label: "Business name" },
    { key: "business.category", label: "Business category" },
    { key: "business.gstin", label: "GSTIN" },
  ],
  pan: [
    { key: "pan.name", label: "Name on PAN" },
    { key: "pan.pan", label: "PAN number" },
  ],
  aadhaar: [{ key: "aadhaar.aadhaar", label: "Aadhaar number" }],
  bank: [
    { key: "bank.accountNumber", label: "Account number" },
    { key: "bank.ifsc", label: "IFSC code" },
    { key: "bank.holderName", label: "Account holder name" },
  ],
};

const documentSection: Record<string, string> = {
  pan_card: "pan",
  aadhaar_front: "aadhaar",
  aadhaar_back: "aadhaar",
  bank_proof: "bank",
  business_proof: "business",
  shop_photo: "address",
  selfie_with_store: "address",
};

function readViewed(key: string) {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function ReasonSelect({
  label,
  reasons,
  value,
  change,
}: {
  label: string;
  reasons: Reason[];
  value: string;
  change: (code: string) => void;
}) {
  return (
    <TextField
      select
      size="small"
      label={label}
      value={value}
      required
      onChange={(event) => change(event.target.value)}
    >
      <MenuItem value="" disabled>
        Select a reason
      </MenuItem>
      {reasons.map(({ code, label }) => (
        <MenuItem key={code} value={code}>
          {label}
        </MenuItem>
      ))}
    </TextField>
  );
}

export function CaseReview({
  api,
  staff,
  mode,
}: {
  api: KycApi;
  staff: Staff;
  mode: "manager" | "queue" | "history";
}) {
  const { caseId = "" } = useParams();
  const load = useCallback(
    async (signal: AbortSignal) => {
      const detail = await api.detail(caseId, signal);
      const { items: reasons } = await api.reasons(signal);
      return { detail, reasons };
    },
    [api, caseId],
  );
  const query = useQuery(load);
  const { state } = useLocation();
  // Return to the queue or open-cases worklist with the filters and page the reviewer left.
  const queueSearch =
    typeof state?.queue === "string" && /^\?[\w=,&%-]*$/.test(state.queue) ? state.queue : "";
  const openSearch =
    mode === "manager" && typeof state?.open === "string" && /^\?[\w=,&%-]*$/.test(state.open)
      ? state.open
      : undefined;
  return (
    <Stack gap={2}>
      <Button
        component={Link}
        to={
          openSearch !== undefined
            ? "/manager/open" + openSearch
            : mode === "manager"
              ? "/manager/report"
              : mode === "queue"
                ? "/officer/queue" + queueSearch
                : "/officer/report"
        }
        startIcon={<ArrowBackOutlined />}
        sx={{ alignSelf: "start" }}
      >
        {openSearch !== undefined
          ? "Back to open cases"
          : mode === "queue"
            ? "Back to my queue"
            : "Back to report"}
      </Button>
      {query.error ? (
        <RequestError error={query.error} retry={query.reload} />
      ) : query.data ? (
        <Review
          key={`${query.data.detail.reviewId}:${query.data.detail.version}`}
          current={query.data.detail}
          reasons={query.data.reasons}
          staff={staff}
          api={api}
          mode={mode}
          reload={query.reload}
        />
      ) : (
        <Loading />
      )}
    </Stack>
  );
}

function Review({
  current,
  reasons,
  staff,
  api,
  mode,
  reload,
}: {
  current: CaseDetail;
  reasons: Reason[];
  staff: Staff;
  api: KycApi;
  mode: "manager" | "queue" | "history";
  reload: () => void;
}) {
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up("md"));
  const [draft, setDraft] = useState<
    Partial<Record<string, { outcome: Outcome; reasonCode?: Reason["code"]; field?: string }>>
  >({});
  const [remark, setRemark] = useState("");
  const [reasonCode, setReason] = useState<Reason["code"] | "">("");
  const [caseSection, setCaseSection] = useState("");
  const [caseField, setCaseField] = useState("");
  const [confirmation, setConfirmation] = useState<{ outcome: Outcome; clientRef: string }>();
  const [reassign, setReassign] = useState(false);
  const [viewer, setViewer] = useState<CaseDocument>();
  const [classification, setClassification] = useState<CaseDocument>();
  const viewedKey = `rd-kyc-viewed:${staff.id}:${current.reviewId}`;
  const [viewed, setViewed] = useState<string[]>(() => readViewed(viewedKey));
  const decision = current.decisionHistory.at(-1);
  const confirmationTitle = useId();
  const submission = useSubmission();

  const editable =
    mode === "queue" && current.status === "ASSIGNED" && current.officer?.id === staff.id;
  const documents = current.documents.flatMap<DocumentDecision>(({ documentId }) => {
    const selected = draft[documentId];
    if (selected?.outcome === "approved") return [{ documentId, outcome: "approved" }];
    if (selected?.reasonCode)
      return [
        {
          documentId,
          outcome: "rejected",
          reasonCode: selected.reasonCode,
          ...(selected.field ? { field: selected.field } : {}),
        },
      ];
    return [];
  });
  const reviewed = documents.length === current.documents.length;
  const unviewed = current.documents.filter((file) => !viewed.includes(file.documentId));
  const reviewedCount = editable
    ? documents.length
    : current.documents.filter((file) => file.status !== "pending").length;
  const canClassify =
    isOpen(current.status) &&
    (editable || mode === "manager") &&
    staff.grants?.includes("kyc_document_verification");
  const allApproved = reviewed && documents.every((item) => item.outcome === "approved");
  const canApprove = editable && allApproved && !!remark.trim();
  const canReject = editable && reviewed && !!reasonCode && !!remark.trim();

  function markViewed(documentId: string) {
    setViewed((previous) => {
      if (previous.includes(documentId)) return previous;
      const next = [...previous, documentId];
      try {
        sessionStorage.setItem(viewedKey, JSON.stringify(next));
      } catch {
        // Viewed state is a convenience; keep it in memory when storage is unavailable.
      }
      return next;
    });
  }

  function mark(file: CaseDocument, outcome: Outcome, code?: Reason["code"], field?: string) {
    setDraft((previous) => ({
      ...previous,
      [file.documentId]: { outcome, reasonCode: code, field },
    }));
  }

  function decide() {
    if (!confirmation || !(confirmation.outcome === "approved" ? canApprove : canReject)) return;
    void submission.run(async () => {
      await api.decide(current.reviewId, {
        expectedVersion: current.version,
        clientRef: confirmation.clientRef,
        outcome: confirmation.outcome,
        reasonCode: confirmation.outcome === "rejected" && reasonCode ? reasonCode : undefined,
        field: confirmation.outcome === "rejected" && caseField ? caseField : undefined,
        remark: remark.trim(),
        documents,
      });
      reload();
    });
  }

  return (
    <Stack gap={2.5}>
      <Stack
        direction="row"
        gap={1}
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
      >
        <Stack direction="row" gap={1.5} alignItems="center" flexWrap="wrap">
          <Typography component="h1" variant="h1">
            {editable ? "Case review" : "Case details"}
          </Typography>
          <CaseBadge status={current.status} />
        </Stack>
        {mode === "manager" && isOpen(current.status) && (
          <Button variant="outlined" onClick={() => setReassign(true)}>
            Reassign
          </Button>
        )}
      </Stack>

      <Paper variant="outlined" sx={panel}>
        <KeyValueList
          rows={[
            { label: "Agent mobile", value: current.agentMobile },
            { label: "Submitted", value: dateTime(current.submittedAt) },
            { label: "Officer", value: current.officer?.name ?? "Unassigned" },
            ...(current.correction
              ? [
                  { label: "Source review", value: current.correction.sourceReviewId },
                  { label: "Correction reason", value: current.correction.reason },
                ]
              : []),
          ]}
        />
      </Paper>
      {current.captured.map((section) => (
        <Paper key={section.key} variant="outlined" sx={panel}>
          <Stack gap={1}>
            <Typography component="h2" variant="h3">
              {section.title}
            </Typography>
            <KeyValueList rows={section.fields} />
          </Stack>
        </Paper>
      ))}
      <Stack gap={1.5}>
        <Typography component="h2" variant="h3">
          Documents
        </Typography>
        {!!current.documents.length && (
          <Typography color="text.secondary" role="status">
            {reviewedCount} of {current.documents.length} documents reviewed
          </Typography>
        )}
        {!current.documents.length && (
          <Typography color="text.secondary">No documents are available.</Typography>
        )}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "minmax(0, 1fr)",
              sm: "minmax(0, 1fr)",
            },
            gap: 1.5,
          }}
        >
          {current.documents.map((file) => {
            const selected = draft[file.documentId];
            return (
              <Paper
                key={file.documentId}
                variant="outlined"
                sx={{
                  ...panel,
                  display: "grid",
                  gridTemplateColumns:
                    desktop && viewer?.documentId === file.documentId
                      ? "minmax(0, 1.5fr) minmax(240px, 1fr)"
                      : "minmax(0, 1fr)",
                  gap: 2,
                }}
              >
                {desktop && viewer?.documentId === file.documentId && (
                  <DocumentViewer
                    key={file.documentId}
                    inline
                    api={api}
                    caseId={current.reviewId}
                    file={file}
                    close={() => setViewer(undefined)}
                    onLoaded={() => markViewed(file.documentId)}
                  />
                )}
                <Stack gap={1.5}>
                  <Typography component="h3" variant="subtitle1">
                    {file.label}
                  </Typography>
                  <Button
                    aria-label={`View ${file.label}`}
                    variant="outlined"
                    onClick={() => setViewer(file)}
                    sx={{ alignSelf: "start" }}
                  >
                    View document
                  </Button>
                  <Typography variant="body2" color="text.secondary">
                    {viewed.includes(file.documentId) ? "Opened by you" : "Not opened by you yet"}
                  </Typography>
                  {editable && (
                    <>
                      <Stack
                        direction="row"
                        role="group"
                        aria-label={file.label + " decision"}
                        gap={1}
                        flexWrap="wrap"
                      >
                        <Button
                          aria-pressed={selected?.outcome === "approved"}
                          aria-label={`Approve ${file.label}`}
                          variant={selected?.outcome === "approved" ? "contained" : "outlined"}
                          onClick={() => mark(file, "approved")}
                        >
                          Approve
                        </Button>
                        <Button
                          aria-pressed={selected?.outcome === "rejected"}
                          aria-label={`Reject ${file.label}`}
                          variant={selected?.outcome === "rejected" ? "contained" : "outlined"}
                          onClick={() => mark(file, "rejected")}
                        >
                          Reject
                        </Button>
                      </Stack>
                      {selected?.outcome === "rejected" && (
                        <>
                          <ReasonSelect
                            label={`${file.label} rejection reason`}
                            reasons={reasons}
                            value={selected.reasonCode ?? ""}
                            change={(code) =>
                              mark(file, "rejected", code as Reason["code"], selected.field)
                            }
                          />
                          {selected.reasonCode && documentSection[file.type] && (
                            <TextField
                              select
                              size="small"
                              label={`${file.label} field to correct`}
                              value={selected.field ?? ""}
                              onChange={(event) =>
                                mark(
                                  file,
                                  "rejected",
                                  selected.reasonCode,
                                  event.target.value || undefined,
                                )
                              }
                            >
                              <MenuItem value="">Whole document / no specific field</MenuItem>
                              {(sectionFields[documentSection[file.type]] ?? []).map(
                                ({ key, label }) => (
                                  <MenuItem key={key} value={key}>
                                    {label}
                                  </MenuItem>
                                ),
                              )}
                            </TextField>
                          )}
                        </>
                      )}
                    </>
                  )}
                  {canClassify && <Typography variant="body2">Type: {file.type}</Typography>}
                  {canClassify && (
                    <Button onClick={() => setClassification(file)} sx={{ alignSelf: "start" }}>
                      Change document type
                    </Button>
                  )}
                  {file.status !== "pending" && (
                    <>
                      <CaseBadge status={file.status === "approved" ? "APPROVED" : "REJECTED"} />
                      {file.reasonCode && (
                        <Typography>{reasonLabel(reasons, file.reasonCode)}</Typography>
                      )}
                      {file.field && (
                        <Typography variant="body2" color="text.secondary">
                          Field: {file.field}
                        </Typography>
                      )}
                    </>
                  )}
                </Stack>
              </Paper>
            );
          })}
        </Box>
      </Stack>
      {editable && (
        <Paper variant="outlined" sx={panel}>
          <Stack gap={1.5}>
            <Typography component="h2" variant="h3">
              Final decision
            </Typography>
            <Typography color="text.secondary">
              Review each document and enter a remark. To reject the case, select a case rejection
              reason.
            </Typography>
            <TextField
              label="Final remark"
              value={remark}
              onChange={(event) => setRemark(event.target.value)}
              required
              multiline
              minRows={2}
              inputProps={{ maxLength: 500 }}
            />
            <TextField
              select
              label="Case rejection reason"
              size="small"
              value={reasonCode}
              onChange={(event) => {
                const next = event.target.value as Reason["code"] | "";
                setReason(next);
                if (!next) {
                  setCaseSection("");
                  setCaseField("");
                }
              }}
            >
              <MenuItem value="">Select a reason</MenuItem>
              {reasons.map((reason) => (
                <MenuItem key={reason.code} value={reason.code}>
                  {reason.label}
                </MenuItem>
              ))}
            </TextField>
            {reasonCode && (
              <TextField
                select
                label="Section to correct (optional)"
                size="small"
                value={caseSection}
                onChange={(event) => {
                  setCaseSection(event.target.value);
                  setCaseField("");
                }}
              >
                <MenuItem value="">No specific section</MenuItem>
                {Object.entries(sectionLabels).map(([key, label]) => (
                  <MenuItem key={key} value={key}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
            )}
            {reasonCode && caseSection && (
              <TextField
                select
                label="Field to correct (optional)"
                size="small"
                value={caseField}
                onChange={(event) => setCaseField(event.target.value)}
              >
                <MenuItem value="">Whole section / no specific field</MenuItem>
                {(sectionFields[caseSection] ?? []).map(({ key, label }) => (
                  <MenuItem key={key} value={key}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button
                variant="contained"
                disabled={!canApprove || submission.busy}
                onClick={() => {
                  submission.clear();
                  setConfirmation({ outcome: "approved", clientRef: crypto.randomUUID() });
                }}
              >
                Approve case
              </Button>
              <Button
                variant="outlined"
                disabled={!canReject || submission.busy}
                onClick={() => {
                  submission.clear();
                  setConfirmation({ outcome: "rejected", clientRef: crypto.randomUUID() });
                }}
              >
                Reject case
              </Button>
            </Stack>
          </Stack>
        </Paper>
      )}
      {decision && (
        <Paper variant="outlined" sx={panel}>
          <Stack gap={1}>
            <Typography component="h2" variant="h3">
              Final decision
            </Typography>
            <KeyValueList
              rows={[
                {
                  label: "Outcome",
                  value: statuses[decision.outcome === "approved" ? "APPROVED" : "REJECTED"],
                },
                { label: "Decided", value: dateTime(decision.decidedAt) },
                ...(decision.reasonCode
                  ? [
                      {
                        label: "Reason",
                        value: reasonLabel(reasons, decision.reasonCode),
                      },
                    ]
                  : []),
                ...(decision.field ? [{ label: "Field", value: decision.field }] : []),
                { label: "Final remark", value: decision.remark },
              ]}
            />
          </Stack>
        </Paper>
      )}
      {confirmation && (
        <Dialog
          open
          aria-labelledby={confirmationTitle}
          onClose={submission.busy ? undefined : () => setConfirmation(undefined)}
        >
          <DialogTitle id={confirmationTitle}>
            {confirmation.outcome === "approved" ? "Approve this case?" : "Reject this case?"}
          </DialogTitle>
          <DialogContent>
            <Stack gap={1}>
              <DialogContentText>
                The decision is final. The case and its document decisions will become read-only.
              </DialogContentText>
              {!!unviewed.length && (
                <Alert severity="warning">
                  You have not opened: {unviewed.map((file) => file.label).join(", ")}. Confirm to
                  decide without viewing, or cancel and open them first.
                </Alert>
              )}
              {!!submission.error && <MutationError error={submission.error} reload={reload} />}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setConfirmation(undefined)} disabled={submission.busy}>
              {m.cancel}
            </Button>
            <Button variant="contained" onClick={decide} disabled={submission.busy}>
              Confirm decision
            </Button>
          </DialogActions>
        </Dialog>
      )}
      {viewer && !desktop && (
        <DocumentViewer
          key={viewer.documentId}
          api={api}
          caseId={current.reviewId}
          file={viewer}
          close={() => setViewer(undefined)}
          onLoaded={() => markViewed(viewer.documentId)}
        />
      )}
      {classification && (
        <ClassificationDialog
          api={api}
          detail={current}
          file={classification}
          close={() => setClassification(undefined)}
          reload={reload}
        />
      )}
      {!!current.assignments.length && (
        <Paper variant="outlined" sx={panel}>
          <Typography component="h2" variant="h3">
            Assignment history
          </Typography>
          {current.assignments.map((assignment) => (
            <Typography key={`${assignment.at}:${assignment.officerId}`}>
              {dateTime(assignment.at)} · {assignment.reason}
            </Typography>
          ))}
        </Paper>
      )}
      {reassign && (
        <ReassignDialog
          detail={current}
          api={api}
          reload={reload}
          close={() => setReassign(false)}
          saved={reload}
        />
      )}
    </Stack>
  );
}

function MutationError({ error, reload }: { error: unknown; reload: () => void }) {
  return (
    <RequestError
      error={error}
      retry={error instanceof ApiError && error.status === 409 ? reload : undefined}
    />
  );
}

export function ReassignDialog({
  detail,
  api,
  reload,
  close,
  saved,
}: {
  detail: Pick<CaseDetail, "reviewId" | "officer">;
  api: KycApi;
  reload: () => void;
  close: () => void;
  saved: () => void;
}) {
  const title = useId();
  const query = useQuery(api.officers);
  const submission = useSubmission();
  const [officerId, setOfficerId] = useState("");
  const [reason, setReason] = useState("");
  const available = query.data?.filter((officer) => officer.id !== detail.officer?.id);
  const valid = !!reason.trim() && available?.some((officer) => officer.id === officerId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    void submission.run(async () => {
      await api.reassign(detail.reviewId, {
        officerId,
        reason: reason.trim(),
      });
      saved();
    });
  }

  return (
    <Dialog
      open
      onClose={submission.busy ? undefined : close}
      aria-labelledby={title}
      fullWidth
      maxWidth="xs"
    >
      <Box component="form" onSubmit={submit} autoComplete="off">
        <DialogTitle id={title}>Reassign case</DialogTitle>
        <DialogContent dividers>
          <Stack gap={2}>
            {!!submission.error && <MutationError error={submission.error} reload={reload} />}
            {query.error ? (
              <RequestError error={query.error} retry={query.reload} />
            ) : !available ? (
              <Loading />
            ) : !available.length ? (
              <Typography>No other active officers are available.</Typography>
            ) : (
              <TextField
                select
                label="Officer"
                value={officerId}
                onChange={(event) => setOfficerId(event.target.value)}
                required
              >
                <MenuItem value="" disabled>
                  Select an officer
                </MenuItem>
                {available.map((officer) => (
                  <MenuItem value={officer.id} key={officer.id}>
                    {officer.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              label="Reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required
              multiline
              minRows={2}
              inputProps={{ maxLength: 500 }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={close} disabled={submission.busy}>
            {m.cancel}
          </Button>
          <Button type="submit" variant="contained" disabled={!valid || submission.busy}>
            Confirm reassignment
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function ClassificationDialog({
  api,
  detail,
  file,
  close,
  reload,
}: {
  api: KycApi;
  detail: CaseDetail;
  file: CaseDocument;
  close: () => void;
  reload: () => void;
}) {
  const title = useId();
  const submission = useSubmission();
  const [type, setType] = useState(file.type);
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const valid = type !== file.type && /^[a-z][a-z0-9_]{0,63}$/.test(type);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    void submission.run(async () => {
      await api.classify({
        reviewId: detail.reviewId,
        documentId: file.documentId,
        body: { type, expectedVersion: detail.version, clientRef },
      });
      reload();
    });
  }

  return (
    <Dialog
      open
      onClose={submission.busy ? undefined : close}
      aria-labelledby={title}
      fullWidth
      maxWidth="xs"
    >
      <Box component="form" onSubmit={submit}>
        <DialogTitle id={title}>Change document type</DialogTitle>
        <DialogContent dividers>
          <Stack gap={2}>
            {!!submission.error && <MutationError error={submission.error} reload={reload} />}
            <TextField
              label="Document type"
              value={type}
              onChange={(event) => {
                setType(event.target.value);
                setClientRef(crypto.randomUUID());
                submission.clear();
              }}
              helperText="Use lowercase letters, numbers and underscores. Start with a letter."
              inputProps={{ maxLength: 64 }}
              disabled={submission.busy}
              required
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={close} disabled={submission.busy}>
            {m.cancel}
          </Button>
          <Button type="submit" variant="contained" disabled={!valid || submission.busy}>
            Save document type
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
