import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Stack,
  Typography,
  ImageThumbnailButton,
  MediaViewerDialog,
  createPdfPreviewBlob,
} from "@rd/ui";
import { api, type PostAdminCreditV1RequestsByIdSlipUrlApiResponse } from "./api/generated-api";
import { useSubmission } from "./forms";
import { messages as m } from "./messages";
import { useAdminDispatch } from "./store";

async function fetchSlip(adminApiUrl: string, grant: string, signal?: AbortSignal) {
  const response = await fetch(new URL("/admin/credit/v1/slips/view", adminApiUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Requested-With": "admin" },
    body: JSON.stringify({ grant }),
    credentials: "include",
    referrerPolicy: "no-referrer",
    redirect: "error",
    signal,
  });
  if (!response.ok) throw new Error(m.slipError);
  return response;
}

export function SlipPreview({
  id,
  pdf,
  adminApiUrl,
}: {
  id: string;
  pdf: boolean;
  adminApiUrl: string;
}) {
  const [issued, setIssued] = useState<PostAdminCreditV1RequestsByIdSlipUrlApiResponse>();
  const dispatch = useAdminDispatch();
  const { busy, error, run } = useSubmission();

  useEffect(() => {
    if (!issued) return;
    const timeout = window.setTimeout(
      () => setIssued(undefined),
      Math.max(0, Date.parse(issued.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [issued]);

  async function issueGrant() {
    const result = await dispatch(
      api.endpoints.postAdminCreditV1RequestsByIdSlipUrl.initiate({ id }, { track: false }),
    ).unwrap();
    setIssued(result);
  }

  return (
    <Stack gap={1.5}>
      <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
        <Button
          testId="admin-credit-slip-view"
          variant={issued ? "text" : "outlined"}
          disabled={busy}
          sx={{ borderRadius: "var(--rd-fx-radius-pill)" }}
          onClick={() => void run(issueGrant)}
        >
          {issued ? m.retrySlip : m.viewSlip}
        </Button>
      </Stack>
      {busy && (
        <Typography role="status" data-testid="admin-credit-slip-loading">
          {m.loading}
        </Typography>
      )}
      {error && (
        <Alert severity="error" data-testid="admin-credit-slip-error">
          {error.text}
        </Alert>
      )}
      {issued && (
        <SlipImage key={issued.grant} adminApiUrl={adminApiUrl} grant={issued.grant} pdf={pdf} />
      )}
    </Stack>
  );
}

function SlipImage({
  adminApiUrl,
  grant,
  pdf,
}: {
  adminApiUrl: string;
  grant: string;
  pdf: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState<string>();
  const [viewerOpen, setViewerOpen] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const abort = new AbortController();
    let objectUrl: string | undefined;
    async function draw() {
      try {
        const response = await fetchSlip(adminApiUrl, grant, abort.signal);
        const type = response.headers.get("Content-Type");
        if (pdf ? type !== "application/pdf" : type !== "image/png" && type !== "image/jpeg")
          throw new Error(m.slipError);
        const blob = await response.blob();
        const prepared = pdf ? await createPdfPreviewBlob(blob) : blob;
        if (!prepared) throw new Error(m.slipError);
        if (abort.signal.aborted) return;
        objectUrl = URL.createObjectURL(prepared);
        setUrl(objectUrl);
        if (pdf) {
          setStatus("ready");
          return;
        }
        const image = await createImageBitmap(blob);
        try {
          const element = canvas.current;
          if (!element || abort.signal.aborted) return;
          const context = element.getContext("2d");
          if (!context) throw new Error(m.slipError);
          element.width = image.width;
          element.height = image.height;
          context.drawImage(image, 0, 0);
          setStatus("ready");
        } finally {
          image.close();
        }
      } catch {
        if (!abort.signal.aborted) setStatus("error");
      }
    }
    void draw();
    return () => {
      abort.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [adminApiUrl, grant, pdf]);

  return (
    <>
      {!pdf && (
        <ImageThumbnailButton title={m.slip} onClick={() => setViewerOpen(true)}>
          <Box
            component="canvas"
            ref={canvas}
            data-testid="admin-credit-slip-preview"
            role="img"
            aria-label={m.slip}
            hidden={status !== "ready"}
            sx={{
              boxSizing: "border-box",
              maxWidth: "100%",
              height: "auto",
              alignSelf: "center",
              border: "1px solid var(--rd-fx-border)",
              borderRadius: "var(--rd-fx-radius-tile)",
            }}
          />
        </ImageThumbnailButton>
      )}
      {pdf && url && status === "ready" && (
        <Stack direction="row" gap={1}>
          <Button data-testid="admin-credit-slip-open" onClick={() => setViewerOpen(true)}>
            {m.viewSlip}
          </Button>
          <Button
            data-testid="admin-credit-slip-download"
            component="a"
            href={url}
            download="slip.pdf"
          >
            {m.downloadPdf}
          </Button>
        </Stack>
      )}
      <MediaViewerDialog
        open={viewerOpen}
        title={m.slip}
        kind={pdf ? "pdf" : "image"}
        src={url}
        onClose={() => setViewerOpen(false)}
      />
      {status === "loading" && <Typography role="status">{m.loading}</Typography>}
      {status === "error" && <Alert severity="error">{m.slipError}</Alert>}
    </>
  );
}
