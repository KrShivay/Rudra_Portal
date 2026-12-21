import { useEffect, useRef, useState, type FormEvent } from "react";
import EditNoteOutlined from "@mui/icons-material/EditNoteOutlined";
import { DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { Alert, Box, Button, Dialog, PageHeader, Paper, Stack, Typography } from "@rd/ui";
import { useLocation } from "react-router-dom";
import {
  ApiError,
  agentIdentifierError,
  agentIdentifierHint,
  agentIdentifierInputPattern,
  isAgentIdentifier,
  normalizeAgentIdentifier,
  type CaseDocument,
  type Correction,
  type KycApi,
  type Profile,
} from "./api";
import { DocumentViewer } from "./DocumentViewer";
import { messages as m } from "./messages";
import { RequestError, encodeDocumentFile, focusFirstError, useSubmission } from "./forms";
import { showOutcome } from "./outcome";

const fields = [
  ["name", "Full name", "text", 100],
  ["email", "Email", "email", 254],
  ["dob", "Date of birth", "date", 10],
  ["shopName", "Shop name", "text", 100],
  ["shopAddress", "Shop address", "text", 500],
  ["poaAddress", "Proof-of-address address", "text", 500],
] as const;
const maxFileBytes = 5 * 1024 * 1024;
const allowedTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
type Replacement = NonNullable<Correction["replacements"]>[number];

async function replacement(doc: CaseDocument, file: File): Promise<Replacement> {
  const encoded = await encodeDocumentFile(
    file,
    allowedTypes,
    maxFileBytes,
    "Choose a PDF, JPEG, PNG or WebP file up to 5 MiB.",
  );
  return { documentId: doc.documentId, ...encoded };
}

function CorrectionForm({ api, profile }: { api: KycApi; profile: Profile }) {
  const [values, setValues] = useState(profile.fields);
  const [unlocked, setUnlocked] = useState<Partial<Record<keyof Profile["fields"], boolean>>>({});
  const [files, setFiles] = useState<Replacement[]>([]);
  const [view, setView] = useState<CaseDocument>();
  const [reasonCode, setReasonCode] = useState("");
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState<Correction>();
  const [reviewId, setReviewId] = useState<string>();
  const key = useRef<string>();
  const save = useSubmission();
  const upload = useSubmission();
  const closed = profile.status !== "pending";
  const busy = save.busy || upload.busy;
  const changes = Object.fromEntries(
    fields
      .filter(([field]) => unlocked[field] && values[field].trim() !== profile.fields[field])
      .map(([field]) => [field, values[field].trim()]),
  );
  const canSubmit =
    (Object.keys(changes).length > 0 || files.length > 0) && reasonCode && reason.trim();
  const today = new Date().toISOString().slice(0, 10);
  const adultDate = String(Number(today.slice(0, 4)) - 18).padStart(4, "0") + today.slice(4);

  function changed() {
    key.current = undefined;
    save.clear();
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || busy) return;
    key.current ??= crypto.randomUUID();
    setConfirmation({
      agentMobile: profile.agentMobile,
      reviewId: profile.reviewId,
      expectedVersion: profile.version,
      clientRef: key.current,
      reasonCode,
      reason: reason.trim(),
      fields: changes,
      replacements: files,
    });
  }

  if (reviewId)
    return <Alert severity="success">New pending review created. Reference {reviewId}</Alert>;

  return (
    <Paper
      variant="outlined"
      sx={{ p: { xs: 2, sm: 3 }, width: "100%", maxWidth: 800, mx: "auto" }}
    >
      <Stack component="form" onSubmit={confirm} autoComplete="off" gap={2}>
        <Typography component="h2" variant="h3">
          {profile.agentName} ({profile.agentMobile})
        </Typography>
        {!closed && <Alert severity="info">This agent already has a pending KYC review.</Alert>}
        {!!save.error && (
          <RequestError
            error={save.error}
            message={
              save.error instanceof ApiError
                ? save.error.code === "KYC_REVIEW_OPEN"
                  ? "This agent already has a pending KYC review."
                  : save.error.status === 422
                    ? m.invalidCorrection
                    : undefined
                : undefined
            }
          />
        )}
        {fields.map(([field, label, type, maxLength]) => (
          <Stack key={field} direction="row" gap={1} alignItems="center">
            <TextField
              data-testid={`kyc-profile-edit-field-${field.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`}
              fullWidth
              size="small"
              label={label}
              type={type}
              InputLabelProps={type === "date" ? { shrink: true } : undefined}
              InputProps={{ readOnly: !unlocked[field] }}
              inputProps={{
                maxLength,
                "data-testid": `kyc-profile-field-${field}`,
                ...(type === "date" && unlocked[field] ? { max: adultDate } : {}),
              }}
              required={unlocked[field] && field !== "shopName"}
              value={values[field]}
              onChange={(event) => {
                changed();
                setValues({ ...values, [field]: event.target.value });
              }}
            />
            {closed && (
              <Button
                type="button"
                testId={`kyc-profile-edit-${field}`}
                disabled={busy}
                aria-label={unlocked[field] ? `Reset ${label}` : `Edit ${label}`}
                onClick={() => {
                  changed();
                  if (unlocked[field]) setValues({ ...values, [field]: profile.fields[field] });
                  setUnlocked({ ...unlocked, [field]: !unlocked[field] });
                }}
              >
                {unlocked[field] ? "Reset" : "Edit"}
              </Button>
            )}
          </Stack>
        ))}
        {!!profile.documents.length && (
          <Stack gap={1}>
            <Typography component="h3" variant="h3">
              Documents
            </Typography>
            {!!upload.error && <Alert severity="error">{(upload.error as Error).message}</Alert>}
            {profile.documents.map((doc) => {
              const selected = files.find(({ documentId }) => documentId === doc.documentId);
              return (
                <Stack key={doc.documentId} gap={0.5}>
                  <Typography>{doc.label}</Typography>
                  <Stack direction="row" gap={1} flexWrap="wrap">
                    <Button data-testid="kyc-profile-document-view" onClick={() => setView(doc)}>
                      View {doc.label}
                    </Button>
                    {closed && (
                      <Button
                        data-testid="kyc-profile-document-replace"
                        component="label"
                        disabled={busy}
                      >
                        Replace {doc.label}
                        <input
                          data-testid="kyc-profile-document-file"
                          hidden
                          type="file"
                          aria-label={`Replace ${doc.label}`}
                          accept={allowedTypes.join(",")}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (!file) return;
                            void upload.run(async () => {
                              const next = [
                                ...files.filter(({ documentId }) => documentId !== doc.documentId),
                                await replacement(doc, file),
                              ];
                              if (
                                next.reduce((total, item) => total + item.sizeBytes, 0) >
                                2 * maxFileBytes
                              )
                                throw new Error("Replacement documents can total up to 10 MiB.");
                              changed();
                              setFiles(next);
                            });
                          }}
                        />
                      </Button>
                    )}
                    {selected && (
                      <Button
                        data-testid="kyc-profile-document-remove"
                        disabled={busy}
                        onClick={() => {
                          changed();
                          setFiles(files.filter(({ documentId }) => documentId !== doc.documentId));
                        }}
                      >
                        Remove replacement
                      </Button>
                    )}
                  </Stack>
                  {selected && <Typography>{selected.filename}</Typography>}
                </Stack>
              );
            })}
          </Stack>
        )}
        {closed && (
          <>
            <TextField
              data-testid="kyc-profile-reason-code-field"
              select
              SelectProps={{
                native: true,
                inputProps: {
                  "aria-label": "Reason code",
                  "data-testid": "kyc-profile-reason-code",
                },
              }}
              InputLabelProps={{ shrink: true }}
              label="Reason code"
              required
              value={reasonCode}
              onChange={(event) => {
                changed();
                setReasonCode(event.target.value);
              }}
            >
              <option value="">Select a reason</option>
              {profile.reasons.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </TextField>
            <TextField
              data-testid="kyc-profile-reason-field"
              label="Correction reason"
              required
              multiline
              minRows={2}
              inputProps={{ maxLength: 500, "data-testid": "kyc-profile-reason" }}
              value={reason}
              onChange={(event) => {
                changed();
                setReason(event.target.value);
              }}
            />
            <Button
              type="submit"
              variant="contained"
              testId="kyc-profile-submit"
              disabled={busy || !canSubmit}
              sx={{ alignSelf: "start" }}
            >
              Submit correction
            </Button>
          </>
        )}
      </Stack>
      {view && (
        <DocumentViewer
          api={api}
          caseId={profile.reviewId}
          file={view}
          profile
          close={() => setView(undefined)}
        />
      )}
      <Dialog
        open={!!confirmation}
        onClose={() => {
          if (!save.busy) setConfirmation(undefined);
        }}
        aria-labelledby="confirm-profile-title"
      >
        <DialogTitle id="confirm-profile-title">Submit profile correction?</DialogTitle>
        <DialogContent>This will open a new KYC review for {profile.agentName}.</DialogContent>
        <DialogActions>
          <Button
            data-testid="kyc-profile-confirm-cancel"
            disabled={save.busy}
            onClick={() => setConfirmation(undefined)}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            testId="kyc-profile-confirm-submit"
            disabled={save.busy}
            onClick={() => {
              if (!confirmation) return;
              void save.run(async () => {
                try {
                  const result = await api.correctProfile(confirmation);
                  setReviewId(result.reviewId);
                  showOutcome({
                    severity: "pending",
                    title: "Pending review created",
                    message: `New pending review created. Reference ${result.reviewId}`,
                  });
                } finally {
                  setConfirmation(undefined);
                }
              });
            }}
          >
            Confirm correction
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}

export function ProfileEdit({ api }: { api: KycApi }) {
  const { state } = useLocation();
  const initialLookup =
    typeof state?.lookup === "string" && isAgentIdentifier(state.lookup) ? state.lookup : "";
  const formRef = useRef<HTMLFormElement>(null);
  const [loaded, setLoaded] = useState<{ profile: Profile; sequence: number }>();
  const [searchValue, setSearchValue] = useState(initialLookup);
  const [submittedEmpty, setSubmittedEmpty] = useState(false);
  const lookup = useSubmission();
  const searchInvalid =
    (searchValue.trim() !== "" || submittedEmpty) && !isAgentIdentifier(searchValue);

  useEffect(() => {
    if (!initialLookup) return;
    const normalized = normalizeAgentIdentifier(initialLookup);
    void lookup.run(async () => {
      const profile = await api.profile(normalized);
      setLoaded((previous) => ({ profile, sequence: (previous?.sequence ?? 0) + 1 }));
    });
    // Only run when navigated with an initial lookup from Agent CRM.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLookup]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = String(new FormData(event.currentTarget).get("mobile")).trim();
    if (!isAgentIdentifier(raw)) {
      setSubmittedEmpty(true);
      requestAnimationFrame(() => focusFirstError(formRef.current));
      return;
    }
    setSubmittedEmpty(false);
    const normalized = normalizeAgentIdentifier(raw);
    void lookup.run(async () => {
      const profile = await api.profile(normalized);
      setLoaded((previous) => ({ profile, sequence: (previous?.sequence ?? 0) + 1 }));
    });
  }

  return (
    <Stack gap={2.5}>
      <PageHeader
        title="Agent profile edit"
        subtitle="Look up an agent to submit corrected KYC fields or replacement documents."
      />
      <Paper
        variant="outlined"
        sx={{ width: "100%", maxWidth: 640, mx: "auto", p: { xs: 2.5, sm: 3.5 } }}
      >
        <Stack gap={2.5}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              aria-hidden="true"
              sx={{
                width: 40,
                height: 40,
                borderRadius: "50%",
                display: "grid",
                placeItems: "center",
                bgcolor: "var(--rd-fx-surface-subtle)",
                color: "var(--rd-fx-brand-text)",
                flexShrink: 0,
              }}
            >
              <EditNoteOutlined fontSize="small" />
            </Box>
            <Box>
              <Typography component="h2" variant="subtitle1" fontWeight={600}>
                Find an agent profile
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Enter a 10-digit mobile number, 8-digit agent code, or 10-character PAN.
              </Typography>
            </Box>
          </Stack>
          <Stack
            ref={formRef}
            component="form"
            onSubmit={search}
            noValidate
            direction={{ xs: "column", sm: "row" }}
            alignItems={{ sm: "start" }}
            gap={1.5}
          >
            <TextField
              data-testid="kyc-profile-search-field"
              name="mobile"
              label="Mobile, agent code, or PAN"
              type="search"
              required
              size="small"
              autoComplete="off"
              value={searchValue}
              onChange={(event) => {
                setSubmittedEmpty(false);
                setSearchValue(event.target.value);
              }}
              error={searchInvalid}
              helperText={searchInvalid ? agentIdentifierError : agentIdentifierHint}
              inputProps={{
                pattern: agentIdentifierInputPattern,
                maxLength: 10,
                "data-testid": "kyc-profile-search-input",
              }}
              sx={{ width: "100%", maxWidth: 360 }}
            />
            <Button
              type="submit"
              variant="contained"
              testId="kyc-profile-search-submit"
              disabled={lookup.busy}
              sx={{ alignSelf: "start", whiteSpace: "nowrap" }}
            >
              Search
            </Button>
          </Stack>
        </Stack>
      </Paper>
      {!!lookup.error && (
        <Box sx={{ width: "100%", maxWidth: 640, mx: "auto" }}>
          <RequestError error={lookup.error} />
        </Box>
      )}
      {loaded && <CorrectionForm key={loaded.sequence} api={api} profile={loaded.profile} />}
    </Stack>
  );
}
