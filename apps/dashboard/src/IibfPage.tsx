import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useDispatch } from "react-redux";
import { Link } from "react-router-dom";
import { DialogActions, DialogContent, DialogTitle } from "@mui/material";
import {
  downloadIibfCertificate,
  useGetIibfCertificateQuery,
  useUploadIibfCertificateMutation,
  type createApiStore,
  type GetIibfCertificateApiResponse,
} from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  Dialog,
  ErrorState,
  KeyValueList,
  PageHeader,
  Panel,
  Skeleton,
  Stack,
  StatusBadge,
  createPdfPreviewBlob,
  pdfPreviewUrl,
  type StatusBadgeProps,
} from "@rd/ui";
import { formatDateTime } from "./ist";

const maxBytes = 1_048_576;
const signatures: Record<string, number[]> = {
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "image/jpeg": [0xff, 0xd8, 0xff],
  "application/pdf": [0x25, 0x50, 0x44, 0x46, 0x2d],
};
const statusLabels: Record<GetIibfCertificateApiResponse["status"], string> = {
  not_uploaded: "Not uploaded",
  pending_review: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
};
const statusTones: Record<GetIibfCertificateApiResponse["status"], StatusBadgeProps["status"]> = {
  not_uploaded: "neutral",
  pending_review: "pending",
  approved: "success",
  rejected: "failed",
};

// Type, size and magic-byte checks mirror what the server enforces.
async function checkCertificate(file: File) {
  const signature = signatures[file.type];
  if (!signature) return "Upload a PNG, JPEG or PDF file.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > maxBytes) return "The file must be 1 MiB or smaller.";
  const head = new Uint8Array(await file.slice(0, signature.length).arrayBuffer());
  return signature.every((byte, index) => head[index] === byte)
    ? undefined
    : "The file contents do not match its type.";
}

type CertificateFile = {
  blob: Blob;
  contentType: string;
  canPreview: boolean;
};

function Preview({ file, onClose }: { file: CertificateFile; onClose: () => void }) {
  const { blob, contentType, canPreview } = file;
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  const image = contentType.startsWith("image/");
  return (
    <Dialog
      testId="profile-iibf-preview"
      open
      onClose={onClose}
      fullWidth
      maxWidth="md"
      aria-labelledby="iibf-preview-title"
    >
      <DialogTitle id="iibf-preview-title">IIBF certificate</DialogTitle>
      <DialogContent>
        {!canPreview && <Alert severity="warning">This certificate cannot be previewed.</Alert>}
        {url &&
          canPreview &&
          (image ? (
            <Box
              component="img"
              src={url}
              alt="Uploaded IIBF certificate"
              sx={{ maxWidth: "100%" }}
            />
          ) : (
            <Box
              component="iframe"
              src={pdfPreviewUrl(url)}
              title="Uploaded IIBF certificate"
              sx={{ width: "100%", height: "70vh", border: 0 }}
            />
          ))}
      </DialogContent>
      <DialogActions>
        {url && (
          <Button
            data-testid="profile-iibf-download"
            component="a"
            href={url}
            download={`iibf-certificate.${contentType === "application/pdf" ? "pdf" : contentType === "image/png" ? "png" : "jpg"}`}
          >
            Download
          </Button>
        )}
        <Button testId="profile-iibf-close" onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function Certificate({ view }: { view: GetIibfCertificateApiResponse }) {
  const dispatch = useDispatch<ReturnType<typeof createApiStore>["dispatch"]>();
  const [upload, { isLoading }] = useUploadIibfCertificateMutation();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController>();
  const [file, setFile] = useState<File>();
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  const [preview, setPreview] = useState<CertificateFile>();
  const [viewing, setViewing] = useState(false);
  useEffect(() => () => request.current?.abort(), []);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0];
    setDone(false);
    setFile(undefined);
    if (!next) return setError(undefined);
    const problem = await checkCertificate(next);
    setError(problem);
    if (!problem) setFile(next);
  }

  async function submit() {
    if (!file || isLoading) return;
    setError(undefined);
    try {
      await upload({ body: file }).unwrap();
      setDone(true);
      setFile(undefined);
      if (input.current) input.current.value = "";
    } catch (failure) {
      setError(describeApiError(failure).message);
    }
  }

  async function open() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setViewing(true);
    setError(undefined);
    try {
      const blob = await dispatch(
        downloadIibfCertificate(controller, view.contentType ?? undefined),
      );
      const contentType = view.contentType ?? blob.type;
      const prepared = contentType === "application/pdf" ? await createPdfPreviewBlob(blob) : blob;
      if (!controller.signal.aborted) {
        setPreview({
          blob: prepared ?? blob.slice(0, blob.size, "application/octet-stream"),
          contentType,
          canPreview: Boolean(prepared),
        });
      }
    } catch {
      if (!controller.signal.aborted) setError("Unable to open the certificate. Try again.");
    } finally {
      request.current = undefined;
      if (!controller.signal.aborted) setViewing(false);
    }
  }

  const approved = view.status === "approved";
  return (
    <Stack spacing={2}>
      <Panel title="Certificate status">
        <KeyValueList
          rows={[
            {
              label: "Status",
              value: (
                <StatusBadge status={statusTones[view.status]} label={statusLabels[view.status]} />
              ),
            },
            {
              label: "Uploaded",
              value: view.uploadedAt ? formatDateTime(view.uploadedAt) : "—",
            },
          ]}
        />
        {view.status === "rejected" && (
          <Alert severity="error" sx={{ mt: 2 }}>
            Rejected{view.reviewReason ? `: ${view.reviewReason}` : ""}. Upload a new certificate.
          </Alert>
        )}
        {view.status !== "not_uploaded" && (
          <Box sx={{ mt: 2 }}>
            <Button
              variant="outlined"
              testId="profile-iibf-view"
              onClick={() => void open()}
              disabled={viewing}
            >
              View certificate
            </Button>
          </Box>
        )}
      </Panel>
      <Panel
        title={view.status === "not_uploaded" ? "Upload certificate" : "Replace certificate"}
        description="Upload your IIBF BC/BF certificate as a PNG, JPEG or PDF file up to 1 MiB."
      >
        <Stack spacing={2}>
          {done && <Alert severity="success">Certificate uploaded. It is pending review.</Alert>}
          {error && (
            <Alert severity="error" data-testid="profile-iibf-error">
              {error}
            </Alert>
          )}
          {approved ? (
            <Alert severity="info">Your certificate is approved, so it cannot be replaced.</Alert>
          ) : (
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems="flex-start">
              <input
                ref={input}
                type="file"
                aria-label="IIBF certificate file"
                data-testid="profile-iibf-file"
                accept="image/png,image/jpeg,application/pdf"
                onChange={(event) => void choose(event)}
                disabled={isLoading}
              />
              <Button
                variant="contained"
                testId="profile-iibf-upload"
                onClick={() => void submit()}
                disabled={!file || isLoading}
              >
                Upload certificate
              </Button>
            </Stack>
          )}
        </Stack>
      </Panel>
      {preview && <Preview file={preview} onClose={() => setPreview(undefined)} />}
    </Stack>
  );
}

export function Component() {
  const { data, isError, refetch } = useGetIibfCertificateQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  return (
    <Stack spacing={3}>
      <PageHeader
        title="IIBF certificate"
        description="Your Indian Institute of Banking & Finance BC/BF certification."
        actions={
          // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
          <Button component={Link} to="/profile" variant="outlined">
            Back to profile
          </Button>
        }
      />
      {isError ? (
        <ErrorState title="Certificate status could not load" onRetry={refetch} />
      ) : data ? (
        <Certificate view={data} />
      ) : (
        <Box role="status" aria-label="Loading certificate">
          <Skeleton sx={{ height: 160 }} />
        </Box>
      )}
    </Stack>
  );
}
