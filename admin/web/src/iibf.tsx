import { useEffect, useRef, useState } from "react";
import {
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
  DataTable,
  DetailDrawer,
  Dialog,
  ImageThumbnailButton,
  KeyValueList,
  MediaViewerDialog,
  PageHeader,
  PagePagination,
  Paper,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
  createPdfPreviewBlob,
  monoSx,
  pdfPreviewUrl,
} from "@rd/ui";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  useGetAdminIibfV1CertificatesByAgentIdQuery,
  useGetAdminIibfV1CertificatesQuery,
  usePostAdminIibfV1CertificatesByAgentIdDecisionMutation,
} from "./api/generated-api";
import { decodeBase64Blob, formatIstDateTime, QueryError, useSubmission } from "./forms";
import { describeError, messages as m } from "./messages";
import { showOutcome } from "./outcome";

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
const format = formatIstDateTime;

function useCertificateUrl(contentType?: keyof typeof extensions, data?: string) {
  const [preview, setPreview] = useState<{ url?: string; canPreview: boolean }>();
  useEffect(() => {
    setPreview(undefined);
    if (!contentType || data === undefined) return;
    let closed = false;
    let url: string | undefined;
    async function prepare(type: keyof typeof extensions, encoded: string) {
      const blob = decodeBase64Blob(
        encoded,
        type === "application/pdf" ? "application/octet-stream" : type,
      );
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

function CertificateDrawer({
  agentId,
  canReview,
  close,
  saved,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
}: {
  agentId?: string;
  canReview: boolean;
  close: () => void;
  saved: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev: boolean;
  hasNext: boolean;
}) {
  const query = useGetAdminIibfV1CertificatesByAgentIdQuery(
    { agentId: agentId ?? "" },
    { skip: !agentId },
  );
  const [decide] = usePostAdminIibfV1CertificatesByAgentIdDecisionMutation();
  const { busy, error, run } = useSubmission();
  const [viewerOpen, setViewerOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [missingReason, setMissingReason] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    decision: "approve" | "reject";
    reason: string;
  }>();
  const submitting = useRef(false);
  const certificate = agentId ? query.data : undefined;
  const { url, canPreview } = useCertificateUrl(certificate?.contentType, certificate?.data) ?? {};

  useEffect(() => {
    setReason("");
    setMissingReason(false);
    setConfirmation(undefined);
    setViewerOpen(false);
  }, [agentId]);

  function requestDecision(decision: "approve" | "reject") {
    const trimmed = reason.trim();
    if (decision === "reject" && trimmed.length < 3) {
      setMissingReason(true);
      return;
    }
    setMissingReason(false);
    setConfirmation({ decision, reason: trimmed });
  }

  function confirm() {
    if (!confirmation || !agentId || submitting.current) return;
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
        showOutcome({
          severity: "success",
          title:
            confirmation.decision === "approve" ? "Certificate approved" : "Certificate rejected",
          message:
            confirmation.decision === "approve"
              ? "The IIBF certificate was approved."
              : "The IIBF certificate was rejected.",
        });
        saved();
      } finally {
        submitting.current = false;
      }
    });
  }

  const deepLink = agentId
    ? `${window.location.origin}/iibf?agentId=${encodeURIComponent(agentId)}`
    : undefined;

  return (
    <>
      <DetailDrawer
        open={Boolean(agentId)}
        onClose={busy ? () => undefined : close}
        title="IIBF certificate"
        subtitle={
          certificate ? `${certificate.agent.name} · ${certificate.agent.mobileMasked}` : undefined
        }
        status={certificate ? <StatusBadge {...badges[certificate.status]} /> : undefined}
        loading={Boolean(agentId) && query.isFetching && !certificate}
        width={680}
        onPrev={onPrev}
        onNext={onNext}
        hasPrev={hasPrev}
        hasNext={hasNext}
        prevLabel="Previous certificate"
        nextLabel="Next certificate"
        deepLinkHref={deepLink}
        deepLinkLabel="Open certificate link"
        copyLinkText={deepLink}
        copyLinkLabel="Copy certificate link"
        footer={
          <Stack
            direction="row"
            flexWrap="wrap"
            alignItems="center"
            justifyContent="space-between"
            gap={1}
          >
            <Stack direction="row" flexWrap="wrap" gap={1}>
              <Button
                variant="outlined"
                testId="admin-iibf-detail-close"
                onClick={close}
                disabled={busy}
              >
                {m.close}
              </Button>
              {url && certificate && (
                <Button
                  component="a"
                  testId="admin-iibf-detail-download"
                  href={url}
                  download={`iibf-certificate.${extensions[certificate.contentType]}`}
                >
                  Download
                </Button>
              )}
            </Stack>
            {canReview && certificate?.status === "pending_review" && (
              <Stack direction="row" flexWrap="wrap" gap={1}>
                <Button
                  color="error"
                  variant="outlined"
                  testId="admin-iibf-detail-reject"
                  disabled={busy}
                  onClick={() => requestDecision("reject")}
                >
                  Reject
                </Button>
                <Button
                  variant="contained"
                  testId="admin-iibf-detail-approve"
                  disabled={busy}
                  onClick={() => requestDecision("approve")}
                >
                  Approve
                </Button>
              </Stack>
            )}
          </Stack>
        }
      >
        <Stack spacing={2}>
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
                  layout="grid"
                  rows={[
                    {
                      label: m.agent,
                      value: `${certificate.agent.name} (${certificate.agent.mobileMasked})`,
                    },
                    {
                      label: m.agentId,
                      value: (
                        <Box component="span" sx={monoSx}>
                          {agentId}
                        </Box>
                      ),
                      copyText: agentId,
                    },
                    { label: m.status, value: <StatusBadge {...badges[certificate.status]} /> },
                    { label: "Uploaded (IST)", value: format(certificate.uploadedAt) },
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
                    <Button
                      data-testid="admin-iibf-preview-full"
                      variant="outlined"
                      size="small"
                      sx={{ alignSelf: "flex-start" }}
                      onClick={() => setViewerOpen(true)}
                    >
                      {m.openFullView}
                    </Button>
                    <Box
                      component="iframe"
                      src={pdfPreviewUrl(url)}
                      title="IIBF certificate file"
                      sx={{
                        display: "block",
                        width: "100%",
                        height: "48vh",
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
                  data-testid="admin-iibf-reject-reason"
                  name="reason"
                  label="Rejection reason"
                  multiline
                  minRows={2}
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    if (missingReason) setMissingReason(false);
                  }}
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
      </DetailDrawer>

      {confirmation && certificate && (
        <Dialog
          open
          testId="admin-iibf-confirm-dialog"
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
            <Button
              testId="admin-iibf-confirm-cancel"
              onClick={() => setConfirmation(undefined)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              testId="admin-iibf-confirm-submit"
              variant="contained"
              onClick={confirm}
              disabled={busy}
            >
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
    </>
  );
}

export function IibfCertificates({ canReview }: { canReview: boolean }) {
  const [status, setStatus] = useState<Status>("pending_review");
  const [page, setPage] = useState(1);
  const [localSelected, setLocalSelected] = useState<string>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const queryAgentId = searchParams.get("agentId") ?? undefined;
  const selected = localSelected ?? queryAgentId;

  const query = useGetAdminIibfV1CertificatesQuery(
    { status, page },
    { refetchOnMountOrArgChange: true },
  );
  const data = query.currentData;
  const items = data?.items ?? [];

  function openDrawer(agentId: string) {
    setLocalSelected(agentId);
  }

  function closeDrawer() {
    setLocalSelected(undefined);
    if (queryAgentId) {
      navigate(location.pathname, { replace: true });
    }
  }

  const selectedIndex = selected ? items.findIndex((item) => item.agent.id === selected) : -1;
  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex >= 0 && selectedIndex < items.length - 1;

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title="IIBF certificates"
        subtitle="Verify uploaded IIBF certificates and record approval or rejection reasons."
      />
      <DataTable
        testId="admin-iibf-certificates"
        title="IIBF certificates"
        columns={[m.agent, m.status, "Uploaded (IST)", "Reason", m.actions]}
        mobileCards
        showCompactToggle
        loading={query.isFetching && !data}
        error={query.isError ? describeError(query.error).text : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={m.retry}
        empty={data?.items.length === 0 ? "No certificates found." : undefined}
        emptyDescription="Try switching the status filter to see other certificates."
        emptyAction={
          status !== "pending_review" ? (
            <Button
              data-testid="admin-iibf-pending"
              size="small"
              variant="outlined"
              onClick={() => {
                setPage(1);
                setStatus("pending_review");
              }}
            >
              Show pending review
            </Button>
          ) : undefined
        }
        filters={{
          label: "Filter IIBF certificates",
          testId: "iibf-filters",
          children: (
            <StatusFilters
              options={statusOptions}
              value={status}
              all="Pending review"
              onChange={(next) => {
                setPage(1);
                setStatus(next || "pending_review");
              }}
            />
          ),
        }}
        pagination={
          <PagePagination
            testId="admin-iibf-pagination"
            page={page}
            hasMore={data?.hasMore}
            onPageChange={setPage}
          />
        }
      >
        {items.map((row) => (
          <TableRow
            key={row.agent.id}
            hover
            selected={row.agent.id === selected}
            onClick={(event) => {
              if (!(event.target instanceof Element && event.target.closest("button"))) {
                openDrawer(row.agent.id);
              }
            }}
            sx={{ cursor: "pointer" }}
          >
            <TableCell component="th" scope="row">
              <Stack spacing={0.25}>
                <Typography variant="body2" fontWeight={500} noWrap>
                  {row.agent.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap>
                  {row.agent.mobileMasked}
                </Typography>
              </Stack>
            </TableCell>
            <TableCell>
              <StatusBadge {...badges[row.status]} />
            </TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{format(row.uploadedAt)}</TableCell>
            <TableCell>{row.reviewReason ?? "—"}</TableCell>
            <TableCell>
              <Button
                data-testid="admin-iibf-open"
                size="small"
                aria-label={`Open certificate for ${row.agent.name}`}
                onClick={() => openDrawer(row.agent.id)}
                sx={{ whiteSpace: "nowrap" }}
              >
                Open
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </DataTable>

      <CertificateDrawer
        agentId={selected}
        canReview={canReview}
        close={closeDrawer}
        saved={() => {
          closeDrawer();
          void query.refetch();
        }}
        onPrev={hasPrev ? () => openDrawer(items[selectedIndex - 1].agent.id) : undefined}
        onNext={hasNext ? () => openDrawer(items[selectedIndex + 1].agent.id) : undefined}
        hasPrev={hasPrev}
        hasNext={hasNext}
      />
    </Stack>
  );
}
