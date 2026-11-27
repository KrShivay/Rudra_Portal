import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Skeleton,
  TableCell,
  TableRow,
  TextField,
} from "@mui/material";
import {
  Alert,
  Box,
  Button,
  KeyValueList,
  ImageThumbnailButton,
  MediaViewerDialog,
  PageHeader,
  Paper,
  Stack,
  StatusBadge,
  Typography,
  createPdfPreviewBlob,
  pdfPreviewUrl,
} from "@rd/ui";
import {
  useGetV1IibfCertificatesByAgentIdQuery,
  useGetV1IibfCertificatesQuery,
  usePostV1IibfCertificatesByAgentIdDecisionMutation,
} from "./api/generated-api";
import { AdminTable, StatusFilters } from "./AdminTable";
import { peopleFieldProps, peopleIdFont } from "./agents";
import { field, QueryError, useSubmission } from "./forms";
import { messages as m } from "./messages";

type Status = "pending_review" | "approved" | "rejected";
const badges = {
  pending_review: { status: "pending", label: "Pending review" },
  approved: { status: "success", label: "Approved" },
  rejected: { status: "failed", label: "Rejected" },
} as const;
const statusOptions = (Object.keys(badges) as Status[]).map((value) => ({
  value,
  label: badges[value].label,
}));
const extensions = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg" } as const;
const dateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const format = (value: string) => dateTime.format(new Date(value));

function useCertificateUrl(contentType?: keyof typeof extensions, data?: string) {
  const [preview, setPreview] = useState<{ url?: string; canPreview: boolean }>();
  useEffect(() => {
    setPreview(undefined);
    if (!contentType || data === undefined) return;
    let closed = false;
    let url: string | undefined;
    async function prepare(type: keyof typeof extensions, encoded: string) {
      const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
      const blob = new Blob([bytes], {
        type: type === "application/pdf" ? "application/octet-stream" : type,
      });
      const prepared = type === "application/pdf" ? await createPdfPreviewBlob(blob) : blob;
      if (closed) return;
      url = URL.createObjectURL(prepared ?? blob);
      setPreview({ url, canPreview: Boolean(prepared) });
    }
    void prepare(contentType, data).catch(() => {
      if (!closed) setPreview({ canPreview: false });
    });
    return () => {
      closed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [contentType, data]);
  return preview;
}

function CertificateDialog({
  agentId,
  canReview,
  close,
  saved,
}: {
  agentId: string;
  canReview: boolean;
  close: () => void;
  saved: () => void;
}) {
  const query = useGetV1IibfCertificatesByAgentIdQuery({ agentId });
  const [decide] = usePostV1IibfCertificatesByAgentIdDecisionMutation();
  const { busy, error, run } = useSubmission();
  const [viewerOpen, setViewerOpen] = useState(false);
  const [missingReason, setMissingReason] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    decision: "approve" | "reject";
    reason: string;
  }>();
  const submitting = useRef(false);
  const certificate = query.data;
  const { url, canPreview } = useCertificateUrl(certificate?.contentType, certificate?.data) ?? {};

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const decision = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const reason = field(form, "reason").trim();
    if (decision === "reject" && reason.length < 3) return setMissingReason(true);
    if (decision !== "approve" && decision !== "reject") return;
    setMissingReason(false);
    setConfirmation({ decision, reason });
  }

  function confirm() {
    if (!confirmation || submitting.current) return;
    submitting.current = true;
    void run(async () => {
      try {
        await decide({
          agentId,
          body:
            confirmation.decision === "reject"
              ? { decision: "reject", reason: confirmation.reason }
              : { decision: "approve" },
        }).unwrap();
        saved();
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <Dialog
      open
      onClose={busy ? undefined : close}
      fullWidth
      maxWidth="md"
      aria-labelledby="iibf-title"
    >
      <form autoComplete="off" onSubmit={submit} noValidate>
        <DialogTitle id="iibf-title">IIBF certificate</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {query.isError && <QueryError error={query.error} retry={() => void query.refetch()} />}
            {error && <Alert severity="error">{error.text}</Alert>}
            {!certificate && !query.isError && (
              <Stack role="status" aria-label={m.loading} spacing={2}>
                <Skeleton variant="rounded" animation={false} height={112} />
                <Skeleton variant="rounded" animation={false} height={240} />
              </Stack>
            )}
            {certificate && (
              <>
                <Paper variant="outlined" sx={{ p: 2 }}>
                  <KeyValueList
                    rows={[
                      {
                        label: m.agent,
                        value: `${certificate.agent.name} (${certificate.agent.mobileMasked})`,
                      },
                      {
                        label: m.agentId,
                        value: (
                          <Box component="code" sx={{ fontFamily: peopleIdFont }}>
                            {agentId}
                          </Box>
                        ),
                        copyText: agentId,
                      },
                      { label: m.status, value: <StatusBadge {...badges[certificate.status]} /> },
                      { label: "Uploaded", value: format(certificate.uploadedAt) },
                      ...(certificate.reviewReason
                        ? [{ label: "Reason", value: certificate.reviewReason }]
                        : []),
                    ]}
                  />
                </Paper>
                {canPreview === undefined && (
                  <Stack role="status" aria-label={m.certificatePreviewLoading}>
                    <Skeleton variant="rounded" animation={false} height={240} />
                  </Stack>
                )}
                {canPreview === false && (
                  <Alert severity="warning">This certificate cannot be previewed.</Alert>
                )}
                {url &&
                  canPreview &&
                  (certificate.contentType === "application/pdf" ? (
                    <Stack gap={1}>
                      <Button onClick={() => setViewerOpen(true)}>{m.openFullView}</Button>
                      <Box
                        component="iframe"
                        src={pdfPreviewUrl(url)}
                        title="IIBF certificate file"
                        sx={{
                          display: "block",
                          width: "100%",
                          height: "55vh",
                          border: "1px solid var(--rd-fx-border)",
                          borderRadius: "var(--rd-fx-radius-input)",
                        }}
                      />
                    </Stack>
                  ) : (
                    <ImageThumbnailButton
                      title={m.certificateFile}
                      onClick={() => setViewerOpen(true)}
                    >
                      <Box
                        component="img"
                        src={url}
                        alt="IIBF certificate file"
                        sx={{
                          display: "block",
                          maxWidth: "100%",
                          alignSelf: "start",
                          border: "1px solid var(--rd-fx-border)",
                          borderRadius: "var(--rd-fx-radius-input)",
                        }}
                      />
                    </ImageThumbnailButton>
                  ))}
                {canReview && certificate.status === "pending_review" && (
                  <TextField
                    {...peopleFieldProps}
                    name="reason"
                    label="Rejection reason"
                    multiline
                    minRows={2}
                    inputProps={{ maxLength: 300 }}
                    error={missingReason}
                    helperText={
                      missingReason
                        ? "Enter a reason of at least 3 characters to reject."
                        : "Shown to the agent. Required to reject."
                    }
                  />
                )}
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap", gap: 1 }} disableSpacing>
          {url && certificate && (
            <Button
              component="a"
              href={url}
              download={`iibf-certificate.${extensions[certificate.contentType]}`}
            >
              Download
            </Button>
          )}
          <Button variant="outlined" onClick={close} disabled={busy}>
            {m.close}
          </Button>
          {canReview && certificate?.status === "pending_review" && (
            <>
              <Button type="submit" value="reject" color="error" variant="outlined" disabled={busy}>
                Reject
              </Button>
              <Button type="submit" value="approve" variant="contained" disabled={busy}>
                Approve
              </Button>
            </>
          )}
        </DialogActions>
      </form>
      {confirmation && certificate && (
        <Dialog
          open
          onClose={busy ? undefined : () => setConfirmation(undefined)}
          aria-labelledby="iibf-confirm-title"
        >
          <DialogTitle id="iibf-confirm-title">Confirm IIBF decision</DialogTitle>
          <DialogContent>
            <Stack gap={1}>
              <Typography>
                Agent: {certificate.agent.name} ({certificate.agent.mobileMasked})
              </Typography>
              <Typography>
                Outcome: {confirmation.decision === "approve" ? "Approve" : "Reject"}
              </Typography>
              {confirmation.decision === "reject" && (
                <Typography>Reason: {confirmation.reason}</Typography>
              )}
              {error && <Alert severity="error">{error.text}</Alert>}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setConfirmation(undefined)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="contained" onClick={confirm} disabled={busy}>
              Confirm decision
            </Button>
          </DialogActions>
        </Dialog>
      )}
      {certificate && (
        <MediaViewerDialog
          open={viewerOpen}
          title={m.certificateFile}
          kind={certificate.contentType === "application/pdf" ? "pdf" : "image"}
          src={url}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </Dialog>
  );
}

export function IibfCertificates({ role }: { role: string }) {
  const [status, setStatus] = useState<Status>("pending_review");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string>();
  const query = useGetV1IibfCertificatesQuery(
    { status, page },
    { refetchOnMountOrArgChange: true },
  );
  const data = query.currentData;

  return (
    <Stack spacing={2}>
      <PageHeader title="IIBF certificates" />
      <AdminTable
        title="IIBF certificates"
        columns={[m.agent, m.status, "Uploaded", "Reason", m.actions]}
        query={query}
        loading={query.isFetching && !data}
        empty={data?.items.length === 0 ? "No certificates found." : undefined}
        toolbar={
          <StatusFilters
            options={statusOptions}
            value={status}
            all="Pending review"
            onChange={(next) => {
              setPage(1);
              setStatus(next || "pending_review");
            }}
          />
        }
        pagination={
          (page > 1 || data?.hasMore) && (
            <Stack direction="row" alignItems="center" gap={1} sx={{ p: 1.5 }}>
              <Button size="small" disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Typography variant="body2">Page {page}</Typography>
              <Button size="small" disabled={!data?.hasMore} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </Stack>
          )
        }
      >
        {data?.items.map((row) => (
          <TableRow key={row.agent.id} hover>
            <TableCell component="th" scope="row">
              {row.agent.name} ({row.agent.mobileMasked})
            </TableCell>
            <TableCell>
              <StatusBadge {...badges[row.status]} />
            </TableCell>
            <TableCell>{format(row.uploadedAt)}</TableCell>
            <TableCell>{row.reviewReason ?? "—"}</TableCell>
            <TableCell>
              <Button
                size="small"
                aria-label={`Open certificate for ${row.agent.name}`}
                onClick={() => setSelected(row.agent.id)}
              >
                Open
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </AdminTable>
      {selected && (
        <CertificateDialog
          agentId={selected}
          canReview={role === "manager" || role === "officer"}
          close={() => setSelected(undefined)}
          saved={() => {
            setSelected(undefined);
            void query.refetch();
          }}
        />
      )}
    </Stack>
  );
}
