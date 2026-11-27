import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, Typography } from "@mui/material";
import { ImageThumbnailButton, MediaViewerDialog } from "./MediaViewerDialog";
import { KeyValueList } from "./KeyValueList";
import { Panel } from "./Panel";
import { formatIst } from "./ReceiptCard";
import { StatusBadge } from "./StatusBadge";
import { createPdfPreviewBlob, pdfPreviewUrl } from "./pdf-preview";

// Everything shown here comes from Core: section titles, field labels, document types and
// labels. Nothing is keyed on a known type, so a new Core section or document type renders
// without a portal release.
export type KycRecordData = {
  captured: readonly {
    key: string;
    title: string;
    fields: readonly { key: string; label: string; value: string; masked: boolean }[];
  }[];
  documents: readonly KycDocumentItem[];
};
export type KycDocumentItem = {
  documentId: string;
  type: string;
  label: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
  status: "accepted" | "pending" | "rejected";
  reason: string | null;
};
export type KycRecordViewProps = {
  record: KycRecordData;
  mediaViewer?: boolean;
  /** Fetch one document file. The portal decides the URL and credentials. */
  loadDocument: (documentId: string, signal: AbortSignal) => Promise<Blob>;
};

const badge = {
  accepted: ["success", "Accepted"],
  pending: ["pending", "Pending review"],
  rejected: ["failed", "Rejected"],
} as const;
const extensions: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`;
const isImage = (type: string) => /^image\/(png|jpeg|webp)$/.test(type);
const isPdf = (type: string) => type === "application/pdf";

type DocumentFile = { blob: Blob; canPreview: boolean };

function useDocumentFile(
  document: KycDocumentItem,
  loadDocument: KycRecordViewProps["loadDocument"],
) {
  const [state, setState] = useState<{ file?: DocumentFile; error?: boolean; loading: boolean }>({
    loading: false,
  });
  const load = useRef(loadDocument);
  load.current = loadDocument;
  const file = useRef<DocumentFile>();
  const pending = useRef<Promise<DocumentFile | undefined>>();
  const controller = useRef(new AbortController());
  useEffect(() => {
    const abort = new AbortController();
    controller.current = abort;
    return () => {
      abort.abort();
      file.current = undefined;
      pending.current = undefined;
    };
  }, [document.documentId]);
  const fetchFile = useCallback(() => {
    if (file.current) return Promise.resolve(file.current);
    const { signal } = controller.current;
    pending.current ??= (async () => {
      setState({ loading: true });
      try {
        const blob = await load.current(document.documentId, signal);
        const prepared = isPdf(document.contentType)
          ? await createPdfPreviewBlob(blob)
          : new Blob([blob], { type: document.contentType });
        if (signal.aborted) return undefined;
        const next = {
          blob: prepared ?? blob.slice(0, blob.size, "application/octet-stream"),
          canPreview: Boolean(prepared),
        };
        file.current = next;
        setState({ file: next, loading: false });
        return next;
      } catch {
        if (!signal.aborted) setState({ error: true, loading: false });
        return undefined;
      } finally {
        if (!signal.aborted) pending.current = undefined;
      }
    })();
    return pending.current;
  }, [document.documentId, document.contentType]);
  return { ...state, fetchFile };
}

function DocumentCard({
  document,
  loadDocument,
  mediaViewer,
}: {
  mediaViewer?: boolean;
  document: KycDocumentItem;
  loadDocument: KycRecordViewProps["loadDocument"];
}) {
  const image = isImage(document.contentType);
  const pdf = isPdf(document.contentType);
  const { file, error, loading, fetchFile } = useDocumentFile(document, loadDocument);
  const [viewing, setViewing] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [url, setUrl] = useState<string>();
  const [tone, statusLabel] = badge[document.status];
  useEffect(() => {
    if (image) void fetchFile();
  }, [image, fetchFile]);
  const previewBlob = (image || (pdf && viewing)) && file?.canPreview ? file.blob : undefined;
  useEffect(() => {
    if (!previewBlob) {
      setUrl(undefined);
      return;
    }
    const next = URL.createObjectURL(previewBlob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [previewBlob]);

  async function download() {
    const downloaded = await fetchFile();
    if (!downloaded) return;
    const href = URL.createObjectURL(downloaded.blob);
    const link = window.document.createElement("a");
    link.href = href;
    link.download = `${document.label}.${extensions[document.contentType] ?? "bin"}`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 0);
  }

  return (
    <Box
      component="li"
      sx={{
        listStyle: "none",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        p: 1.5,
        display: "flex",
        flexDirection: "column",
        gap: 1,
        minWidth: 0,
      }}
    >
      <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}>
        <Typography component="h4" variant="subtitle2" sx={{ overflowWrap: "anywhere" }}>
          {document.label}
        </Typography>
        <StatusBadge status={tone} label={statusLabel} />
      </Box>
      <Typography variant="caption" color="text.secondary">
        {isPdf(document.contentType) ? "PDF" : isImage(document.contentType) ? "Image" : "File"} ·{" "}
        {size(document.sizeBytes)} · Uploaded {formatIst(document.uploadedAt)}
      </Typography>
      {document.reason && (
        <Typography variant="caption" color="error">
          {document.reason}
        </Typography>
      )}
      {image &&
        url &&
        (mediaViewer ? (
          <ImageThumbnailButton title={document.label} onClick={() => setViewerOpen(true)}>
            <Box
              component="img"
              src={url}
              alt={document.label}
              sx={{ maxWidth: "100%", maxHeight: 180, objectFit: "contain" }}
            />
          </ImageThumbnailButton>
        ) : (
          <Box
            component="img"
            src={url}
            alt={document.label}
            sx={{ maxWidth: "100%", maxHeight: 180, objectFit: "contain", alignSelf: "start" }}
          />
        ))}
      {mediaViewer && (
        <MediaViewerDialog
          open={viewerOpen}
          title={document.label}
          kind={pdf ? "pdf" : "image"}
          src={url}
          loading={loading || !file}
          error={
            error || file?.canPreview === false ? "This document cannot be previewed." : undefined
          }
          onClose={() => setViewerOpen(false)}
        />
      )}
      {pdf && !mediaViewer && viewing && previewBlob && url && (
        <Box
          component="iframe"
          src={pdfPreviewUrl(url)}
          title={`${document.label} (PDF)`}
          sx={{ width: "100%", height: 320, border: 0 }}
        />
      )}
      {pdf && !mediaViewer && viewing && file?.canPreview === false && (
        <Typography role="alert" variant="caption" color="error">
          This document cannot be previewed.
        </Typography>
      )}
      {error && (
        <Typography role="alert" variant="caption" color="error">
          This document could not be loaded.
        </Typography>
      )}
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
        {pdf && (
          <Button
            size="small"
            disabled={loading}
            aria-label={`${!mediaViewer && viewing ? "Hide" : "View"} ${document.label}`}
            onClick={() => {
              if (mediaViewer) {
                setViewerOpen(true);
                setViewing(true);
                void fetchFile();
                return;
              }
              if (viewing) return setViewing(false);
              setViewing(true);
              void fetchFile();
            }}
          >
            {!mediaViewer && viewing ? "Hide" : "View"}
          </Button>
        )}
        <Button
          size="small"
          disabled={loading}
          aria-label={`Download ${document.label}`}
          onClick={() => void download()}
        >
          Download
        </Button>
      </Box>
    </Box>
  );
}

/** Show the data captured at onboarding and the uploaded documents, as supplied by Core. */
export function KycRecordView({ record, loadDocument, mediaViewer }: KycRecordViewProps) {
  return (
    <Box sx={{ display: "grid", gap: 2 }}>
      {record.captured.map((section) => (
        <Panel key={section.key} title={section.title} dense>
          <KeyValueList
            rows={section.fields.map(({ label, value }) => ({ label, value: value || "—" }))}
          />
        </Panel>
      ))}
      <Panel title="Documents" dense>
        {record.documents.length === 0 ? (
          <Typography color="text.secondary">No documents were uploaded.</Typography>
        ) : (
          <Box
            component="ul"
            sx={{
              m: 0,
              p: 0,
              display: "grid",
              gap: 1.5,
              gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
            }}
          >
            {record.documents.map((document) => (
              <DocumentCard
                key={`${document.documentId}:${document.contentType}`}
                document={document}
                loadDocument={loadDocument}
                mediaViewer={mediaViewer}
              />
            ))}
          </Box>
        )}
      </Panel>
    </Box>
  );
}
