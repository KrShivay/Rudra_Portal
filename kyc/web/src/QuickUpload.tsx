import { useRef, useState, type FormEvent } from "react";
import CloudUploadOutlined from "@mui/icons-material/CloudUploadOutlined";
import {
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormHelperText,
  InputLabel,
  MenuItem,
  Select,
  TextField,
} from "@mui/material";
import { Alert, Box, Button, Dialog, PageHeader, Paper, Stack, Typography } from "@rd/ui";
import { ApiError, type KycApi, type QuickUploadInput } from "./api";
import { RequestError, encodeDocumentFile, focusFirstError, useSubmission } from "./forms";
import { messages as m } from "./messages";
import { showOutcome } from "./outcome";

const maxBytes = 3 * 1024 * 1024;
const mobilePattern = /^[6-9][0-9]{9}$/;
const allowedImageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
const imageTypes: { value: QuickUploadInput["imageType"]; label: string }[] = [
  { value: "employee_photo_with_owner", label: "Employee photo with business owner" },
  { value: "bank_proof", label: "Bank photo for verification" },
  { value: "pan_card", label: "PAN Card Image" },
];

const encodeImage = (file: File) =>
  encodeDocumentFile(
    file,
    allowedImageTypes,
    maxBytes,
    "Choose a JPEG, PNG or WebP image up to 3 MiB.",
  );

type FieldKey = "agentMobile" | "imageType" | "file" | "remarks";

export function QuickUpload({ api }: { api: KycApi }) {
  const formRef = useRef<HTMLFormElement>(null);
  const clientRef = useRef<string>();
  const [agentMobile, setAgentMobile] = useState("");
  const [imageType, setImageType] = useState<QuickUploadInput["imageType"] | "">("");
  const [file, setFile] = useState<QuickUploadInput["file"]>();
  const [remarks, setRemarks] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [confirmation, setConfirmation] = useState<QuickUploadInput>();
  const [result, setResult] = useState<{
    reviewId: string;
    replacedDocumentId: string;
    imageType: string;
  }>();
  const submission = useSubmission();
  const reading = useSubmission();

  function clearField(field: FieldKey) {
    clientRef.current = undefined;
    submission.clear();
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: Partial<Record<FieldKey, string>> = {};
    const trimmedMobile = agentMobile.trim();
    if (!mobilePattern.test(trimmedMobile)) {
      nextErrors.agentMobile = "Enter a 10-digit mobile number starting with 6, 7, 8 or 9.";
    }
    if (!imageType) {
      nextErrors.imageType = "Select an image type.";
    }
    if (!file) {
      nextErrors.file = "Choose a JPEG, PNG or WebP image up to 3 MiB.";
    }
    if (!remarks.trim()) {
      nextErrors.remarks = "Enter remarks for replacing this image.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      requestAnimationFrame(() => focusFirstError(formRef.current));
      return;
    }
    clientRef.current ??= crypto.randomUUID();
    setConfirmation({
      agentMobile: trimmedMobile,
      imageType: imageType as QuickUploadInput["imageType"],
      remarks: remarks.trim(),
      clientRef: clientRef.current,
      file: file!,
    });
  }

  return (
    <Stack gap={2.5}>
      <PageHeader
        title="Update agent details"
        subtitle="Replace one agent KYC image with required remarks. The previous document is retained and marked replaced."
      />
      {result && (
        <Alert severity="success" sx={{ width: "100%", maxWidth: 640, mx: "auto" }}>
          {m.quickUploadSuccess} New pending review: {result.reviewId} (replaced document{" "}
          {result.replacedDocumentId}).
        </Alert>
      )}
      {!!submission.error &&
        !(submission.error instanceof ApiError && submission.error.fieldErrors) && (
          <Box sx={{ width: "100%", maxWidth: 640, mx: "auto" }}>
            <RequestError error={submission.error} />
          </Box>
        )}
      <Paper
        variant="outlined"
        sx={{ width: "100%", maxWidth: 640, mx: "auto", p: { xs: 2.5, sm: 3.5 } }}
      >
        <Stack
          ref={formRef}
          component="form"
          onSubmit={submit}
          noValidate
          autoComplete="off"
          gap={2}
        >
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
              <CloudUploadOutlined fontSize="small" />
            </Box>
            <Box>
              <Typography component="h2" variant="subtitle1" fontWeight={600}>
                Quick image replacement
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Replaces Employee photo with business owner, Bank proof, or PAN card image.
              </Typography>
            </Box>
          </Stack>

          <TextField
            data-testid="kyc-upload-mobile"
            name="agentMobile"
            label="Contact Number"
            type="tel"
            size="small"
            required
            value={agentMobile}
            onChange={(event) => {
              clearField("agentMobile");
              setAgentMobile(event.target.value);
            }}
            error={!!fieldErrors.agentMobile}
            helperText={fieldErrors.agentMobile ?? "10-digit agent mobile number"}
            inputProps={{ maxLength: 10, inputMode: "numeric" }}
          />

          <FormControl size="small" required error={!!fieldErrors.imageType}>
            <InputLabel id="quick-upload-image-type-label">Image Type</InputLabel>
            <Select
              data-testid="kyc-upload-image-type"
              labelId="quick-upload-image-type-label"
              label="Image Type"
              name="imageType"
              value={imageType}
              onChange={(event) => {
                clearField("imageType");
                setImageType(event.target.value as QuickUploadInput["imageType"]);
              }}
              inputProps={{ "aria-invalid": !!fieldErrors.imageType }}
            >
              {imageTypes.map((option) => (
                <MenuItem
                  data-testid={`kyc-upload-image-type-option-${option.value.replaceAll("_", "-")}`}
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </MenuItem>
              ))}
            </Select>
            {fieldErrors.imageType && <FormHelperText>{fieldErrors.imageType}</FormHelperText>}
          </FormControl>

          <Stack gap={0.5}>
            <Button
              data-testid="kyc-upload-image-choose"
              component="label"
              variant="outlined"
              disabled={submission.busy || reading.busy}
              sx={{ alignSelf: "start" }}
            >
              Choose image (max 3 MiB)
              <input
                data-testid="kyc-upload-image-input"
                hidden
                name="file"
                type="file"
                aria-label="Image"
                aria-invalid={!!fieldErrors.file}
                accept=".jpeg,.jpg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  event.target.value = "";
                  if (!chosen) return;
                  clearField("file");
                  void reading.run(async () => {
                    try {
                      const encoded = await encodeImage(chosen);
                      setFile(encoded);
                    } catch (err) {
                      setFile(undefined);
                      setFieldErrors((prev) => ({
                        ...prev,
                        file: (err as Error).message,
                      }));
                    }
                  });
                }}
              />
            </Button>
            {file && (
              <Typography variant="body2" color="text.secondary">
                Selected: {file.filename} ({Math.ceil(file.sizeBytes / 1024)} KiB)
              </Typography>
            )}
            {fieldErrors.file && <FormHelperText error>{fieldErrors.file}</FormHelperText>}
          </Stack>

          <TextField
            data-testid="kyc-upload-remarks"
            name="remarks"
            label="Remarks"
            required
            multiline
            minRows={3}
            maxRows={5}
            value={remarks}
            onChange={(event) => {
              clearField("remarks");
              setRemarks(event.target.value);
            }}
            error={!!fieldErrors.remarks}
            helperText={fieldErrors.remarks}
            inputProps={{ maxLength: 500 }}
          />

          <Button
            data-testid="kyc-upload-submit"
            type="submit"
            variant="contained"
            disabled={submission.busy || reading.busy}
            sx={{ alignSelf: "start" }}
          >
            Submit
          </Button>
        </Stack>
      </Paper>

      <Dialog
        open={!!confirmation}
        onClose={() => {
          if (!submission.busy) setConfirmation(undefined);
        }}
        aria-labelledby="quick-upload-confirm-title"
      >
        <DialogTitle id="quick-upload-confirm-title">Update agent image?</DialogTitle>
        <DialogContent>
          This will keep the existing document marked as replaced and open a new pending KYC review
          for {confirmation?.agentMobile}.
        </DialogContent>
        <DialogActions>
          <Button
            data-testid="kyc-upload-confirm-cancel"
            disabled={submission.busy}
            onClick={() => setConfirmation(undefined)}
          >
            {m.cancel}
          </Button>
          <Button
            data-testid="kyc-upload-confirm-submit"
            variant="contained"
            disabled={submission.busy}
            onClick={() => {
              if (!confirmation) return;
              void submission.run(async () => {
                try {
                  const res = await api.quickUpload(confirmation);
                  setResult({
                    reviewId: res.reviewId,
                    replacedDocumentId: res.replacedDocumentId,
                    imageType: res.imageType,
                  });
                  setAgentMobile("");
                  setImageType("");
                  setFile(undefined);
                  setRemarks("");
                  clientRef.current = undefined;
                  showOutcome({
                    severity: "pending",
                    title: "Pending review created",
                    message: `${m.quickUploadSuccess} Reference ${res.reviewId}`,
                  });
                } catch (err) {
                  if (err instanceof ApiError && err.fieldErrors) {
                    setFieldErrors(err.fieldErrors as Partial<Record<FieldKey, string>>);
                    requestAnimationFrame(() => focusFirstError(formRef.current));
                  }
                  throw err;
                } finally {
                  setConfirmation(undefined);
                }
              });
            }}
          >
            Confirm upload
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
