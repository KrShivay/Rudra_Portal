import { useEffect, useRef, useState } from "react";
import { Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import {
  Alert,
  Box,
  Button,
  Stack,
  Typography,
  MediaViewerDialog,
  createPdfPreviewBlob,
  pdfPreviewUrl,
} from "@rd/ui";
import type { CaseDocument, KycApi } from "./api";
import { messages as m } from "./messages";

export function DocumentViewer({
  api,
  caseId,
  file,
  close,
  profile,
  onLoaded,
  inline = false,
}: {
  api: KycApi;
  caseId: string;
  file: CaseDocument;
  close: () => void;
  profile?: boolean;
  onLoaded?: () => void;
  inline?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const pdf = file.contentType === "application/pdf";
  const [preview, setPreview] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;
  useEffect(() => {
    setPreview(undefined);
    setFailed(false);
    const controller = new AbortController();
    let objectUrl: string | undefined;
    async function load() {
      try {
        if (
          !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.contentType)
        )
          throw new Error(m.badDocument);
        const blob = await api.document(caseId, file, controller.signal, profile);
        const prepared = pdf ? await createPdfPreviewBlob(blob) : blob;
        if (!prepared) throw new Error(m.badDocument);
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(prepared);
        setPreview(objectUrl);
        loaded.current?.();
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [api, caseId, file, pdf, profile, attempt]);

  const retry = () => {
    setFailed(false);
    setPreview(undefined);
    setAttempt((count) => count + 1);
  };
  if (inline && !expanded)
    return (
      <Stack component="section" aria-label={`${file.label} preview`} gap={1} sx={{ minWidth: 0 }}>
        <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
          <Typography component="h3" variant="subtitle1">
            {file.label} preview
          </Typography>
          <Button onClick={() => setExpanded(true)}>Expand preview</Button>
          <Button onClick={close}>Close preview</Button>
        </Stack>
        {failed ? (
          <Stack gap={1}>
            <Alert severity="error">{m.badDocument}</Alert>
            <Button onClick={retry}>{m.retry}</Button>
          </Stack>
        ) : !preview ? (
          <Typography role="status">Loading document…</Typography>
        ) : pdf ? (
          <Box
            component="iframe"
            title={file.label}
            src={pdfPreviewUrl(preview)}
            sx={{ width: "100%", height: "65vh", border: 0 }}
          />
        ) : (
          <Box
            role="region"
            aria-label="Document image"
            tabIndex={0}
            sx={{ overflow: "auto", bgcolor: "var(--rd-fx-surface-raised)", maxHeight: "65vh" }}
          >
            <Box
              component="img"
              alt={file.label}
              src={preview}
              onError={() => setFailed(true)}
              sx={{ display: "block", width: "100%", objectFit: "contain" }}
            />
          </Box>
        )}
      </Stack>
    );

  if (failed)
    return (
      <Dialog
        open
        onClose={inline ? () => setExpanded(false) : close}
        aria-label={file.label}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>{file.label}</DialogTitle>
        <DialogContent>
          <Alert severity="error">{m.badDocument}</Alert>
        </DialogContent>
        <DialogActions>
          <Button onClick={inline ? () => setExpanded(false) : close}>Close</Button>
          <Button variant="contained" onClick={retry}>
            {m.retry}
          </Button>
        </DialogActions>
      </Dialog>
    );

  return (
    <MediaViewerDialog
      open
      title={file.label}
      kind={pdf ? "pdf" : "image"}
      src={preview}
      loading={!preview && !failed}
      onClose={inline ? () => setExpanded(false) : close}
      imageRegionLabel="Document image"
      onImageError={() => setFailed(true)}
    />
  );
}
