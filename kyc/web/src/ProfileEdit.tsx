import { useRef, useState, type FormEvent } from "react";
import { Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { Alert, Button, Paper, Stack, Typography } from "@rd/ui";
import { ApiError, type CaseDocument, type Correction, type KycApi, type Profile } from "./api";
import { DocumentViewer } from "./DocumentViewer";
import { messages as m } from "./messages";
import { RequestError, useSubmission } from "./forms";

const fields = [
  ["name", "Full name", "text", 100],
  ["email", "Email", "email", 254],
  ["dob", "Date of birth", "date", 10],
  ["shopName", "Shop name", "text", 100],
  ["shopAddress", "Shop address", "text", 500],
  ["poaAddress", "Proof-of-address address", "text", 500],
] as const;
const maxFileBytes = 5 * 1024 * 1024;
const signatures = {
  "application/pdf": [37, 80, 68, 70, 45],
  "image/jpeg": [255, 216],
  "image/png": [137, 80, 78, 71, 13, 10, 26, 10],
  "image/webp": [82, 73, 70, 70],
};
type Replacement = NonNullable<Correction["replacements"]>[number];

async function replacement(doc: CaseDocument, file: File): Promise<Replacement> {
  const contentType = file.type as Replacement["contentType"];
  const signature = signatures[contentType];
  if (!signature || file.size < 1 || file.size > maxFileBytes)
    throw new Error("Choose a PDF, JPEG, PNG or WebP file up to 5 MiB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (
    !signature.every((byte, index) => bytes[index] === byte) ||
    (contentType === "image/webp" && String.fromCharCode(...bytes.subarray(8, 12)) !== "WEBP")
  )
    throw new Error("The file content does not match its reported format.");
  let data = "";
  for (let index = 0; index < bytes.length; index += 8192)
    data += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return {
    documentId: doc.documentId,
    filename: file.name.slice(0, 100) || "document",
    contentType,
    sizeBytes: file.size,
    contentBase64: btoa(data),
  };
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
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, maxWidth: 800 }}>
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
              fullWidth
              size="small"
              label={label}
              type={type}
              InputLabelProps={type === "date" ? { shrink: true } : undefined}
              InputProps={{ readOnly: !unlocked[field] }}
              inputProps={{
                maxLength,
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
                    <Button onClick={() => setView(doc)}>View {doc.label}</Button>
                    {closed && (
                      <Button component="label" disabled={busy}>
                        Replace {doc.label}
                        <input
                          hidden
                          type="file"
                          aria-label={`Replace ${doc.label}`}
                          accept={Object.keys(signatures).join(",")}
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
              select
              SelectProps={{ native: true, inputProps: { "aria-label": "Reason code" } }}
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
              label="Correction reason"
              required
              multiline
              minRows={2}
              inputProps={{ maxLength: 500 }}
              value={reason}
              onChange={(event) => {
                changed();
                setReason(event.target.value);
              }}
            />
            <Button
              type="submit"
              variant="contained"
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
          <Button disabled={save.busy} onClick={() => setConfirmation(undefined)}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={save.busy}
            onClick={() => {
              if (!confirmation) return;
              void save.run(async () => {
                try {
                  setReviewId((await api.correctProfile(confirmation)).reviewId);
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
  const [loaded, setLoaded] = useState<{ profile: Profile; sequence: number }>();
  const lookup = useSubmission();
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const mobile = String(new FormData(event.currentTarget).get("mobile")).trim();
    void lookup.run(async () => {
      const profile = await api.profile(mobile);
      setLoaded((previous) => ({ profile, sequence: (previous?.sequence ?? 0) + 1 }));
    });
  }

  return (
    <Stack gap={2}>
      <Typography component="h1" variant="h1">
        Agent profile edit
      </Typography>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack component="form" onSubmit={search} gap={2} sx={{ maxWidth: 360 }}>
          <TextField
            name="mobile"
            label="Agent mobile"
            required
            size="small"
            autoComplete="off"
            inputProps={{ inputMode: "numeric", pattern: "[6-9][0-9]{9}", maxLength: 10 }}
          />
          <Button
            type="submit"
            variant="contained"
            disabled={lookup.busy}
            sx={{ alignSelf: "start" }}
          >
            Search
          </Button>
        </Stack>
      </Paper>
      {!!lookup.error && <RequestError error={lookup.error} />}
      {loaded && <CorrectionForm key={loaded.sequence} api={api} profile={loaded.profile} />}
    </Stack>
  );
}
