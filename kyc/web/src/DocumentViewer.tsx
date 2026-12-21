import { useEffect, useRef, useState } from "react";
import OpenInFullOutlined from "@mui/icons-material/OpenInFullOutlined";
import RotateRightOutlined from "@mui/icons-material/RotateRightOutlined";
import ZoomInOutlined from "@mui/icons-material/ZoomInOutlined";
import ZoomOutOutlined from "@mui/icons-material/ZoomOutOutlined";
import { DialogActions, DialogContent, DialogTitle, IconButton, Tooltip } from "@mui/material";
import {
  Dialog,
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
  close?: () => void;
  profile?: boolean;
  onLoaded?: (previewUrl?: string) => void;
  inline?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const pdf = file.contentType === "application/pdf";
  const [preview, setPreview] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;
  useEffect(() => {
    setPreview(undefined);
    setFailed(false);
    setScale(1);
    setRotation(0);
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
        loaded.current?.(pdf ? undefined : objectUrl);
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
        <Stack
          direction="row"
          gap={0.5}
          alignItems="center"
          justifyContent="space-between"
          flexWrap="wrap"
        >
          <Typography component="h3" variant="subtitle1" noWrap>
            {file.label} preview
          </Typography>
          <Stack direction="row" gap={0.5} alignItems="center" flexWrap="wrap">
            {!pdf && (
              <>
                <Tooltip title="Zoom out">
                  <span>
                    <IconButton
                      data-testid="kyc-doc-zoom-out"
                      size="small"
                      aria-label="Zoom out"
                      disabled={!preview || scale <= 0.5}
                      onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.25).toFixed(2))))}
                    >
                      <ZoomOutOutlined fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  aria-label="Zoom level"
                  sx={{ minWidth: 38, textAlign: "center", fontVariantNumeric: "tabular-nums" }}
                >
                  {Math.round(scale * 100)}%
                </Typography>
                <Tooltip title="Zoom in">
                  <span>
                    <IconButton
                      data-testid="kyc-doc-zoom-in"
                      size="small"
                      aria-label="Zoom in"
                      disabled={!preview || scale >= 3}
                      onClick={() => setScale((s) => Math.min(3, Number((s + 0.25).toFixed(2))))}
                    >
                      <ZoomInOutlined fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                <Tooltip title="Rotate 90°">
                  <span>
                    <IconButton
                      data-testid="kyc-doc-rotate"
                      size="small"
                      aria-label="Rotate right"
                      disabled={!preview}
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                    >
                      <RotateRightOutlined fontSize="small" />
                    </IconButton>
                  </span>
                </Tooltip>
                {(scale !== 1 || rotation !== 0) && (
                  <Button
                    data-testid="kyc-doc-reset"
                    size="small"
                    onClick={() => {
                      setScale(1);
                      setRotation(0);
                    }}
                  >
                    Reset
                  </Button>
                )}
              </>
            )}
            <Button
              data-testid="kyc-doc-expand"
              size="small"
              startIcon={<OpenInFullOutlined fontSize="small" />}
              onClick={() => setExpanded(true)}
            >
              Expand preview
            </Button>
            {close && (
              <Button data-testid="kyc-doc-close" size="small" onClick={close}>
                Close preview
              </Button>
            )}
          </Stack>
        </Stack>
        {failed ? (
          <Stack gap={1}>
            <Alert severity="error">{m.badDocument}</Alert>
            <Button data-testid="kyc-doc-retry" onClick={retry}>
              {m.retry}
            </Button>
          </Stack>
        ) : !preview ? (
          <Box
            sx={{
              height: { xs: "45vh", lg: "calc(100dvh - 300px)" },
              minHeight: 240,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              bgcolor: "var(--rd-fx-surface-raised)",
              border: "1px solid var(--rd-p-border)",
              borderRadius: 1,
            }}
          >
            <Typography role="status" color="text.secondary">
              Loading document…
            </Typography>
          </Box>
        ) : pdf ? (
          <Box
            component="iframe"
            title={file.label}
            src={pdfPreviewUrl(preview)}
            sx={{
              width: "100%",
              height: { xs: "50vh", lg: "calc(100dvh - 300px)" },
              minHeight: 280,
              border: "1px solid var(--rd-p-border)",
              borderRadius: 1,
            }}
          />
        ) : (
          <Box
            role="region"
            aria-label="Document image"
            tabIndex={0}
            sx={{
              overflow: "auto",
              bgcolor: "var(--rd-fx-surface-raised)",
              border: "1px solid var(--rd-p-border)",
              borderRadius: 1,
              height: { xs: "50vh", lg: "calc(100dvh - 300px)" },
              minHeight: 280,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              p: 1,
              "&:focus-visible": {
                outline: "2px solid var(--rd-p-primary)",
                outlineOffset: 2,
              },
            }}
          >
            <Box
              component="img"
              alt={file.label}
              src={preview}
              onError={() => setFailed(true)}
              sx={{
                display: "block",
                maxWidth: scale === 1 && rotation % 180 === 0 ? "100%" : "none",
                maxHeight: scale === 1 && rotation % 180 === 0 ? "100%" : "none",
                objectFit: "contain",
                transform: `scale(${scale}) rotate(${rotation}deg)`,
                transformOrigin: "center center",
                transition: "transform 150ms ease",
              }}
            />
          </Box>
        )}
      </Stack>
    );

  const dismiss = inline ? () => setExpanded(false) : (close ?? (() => {}));

  if (failed)
    return (
      <Dialog open onClose={dismiss} aria-label={file.label} fullWidth maxWidth="xs">
        <DialogTitle>{file.label}</DialogTitle>
        <DialogContent>
          <Alert severity="error">{m.badDocument}</Alert>
        </DialogContent>
        <DialogActions>
          <Button data-testid="kyc-doc-dialog-close" onClick={dismiss}>
            Close
          </Button>
          <Button data-testid="kyc-doc-dialog-retry" variant="contained" onClick={retry}>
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
      onClose={dismiss}
      imageRegionLabel="Document image"
      onImageError={() => setFailed(true)}
    />
  );
}
