import { useRef, useState, type FormEvent } from "react";
import {
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import {
  useListBbpsComplaintReasonsQuery,
  useListBbpsComplaintsQuery,
  useRaiseBbpsComplaintMutation,
  type ListBbpsComplaintsApiArg,
} from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import {
  Alert,
  Button,
  Dialog,
  EmptyState,
  fieldWidth,
  focusFirstError,
  formatDateTime,
  Panel,
  Paper,
  Stack,
  StatusBadge,
  Typography,
  useToast,
} from "@rd/ui";

type ComplaintStatus = NonNullable<ListBbpsComplaintsApiArg["status"]>;

const statusMeta: Record<
  ComplaintStatus,
  { label: string; tone: "pending" | "success" | "failed" }
> = {
  open: { label: "Open", tone: "pending" },
  in_progress: { label: "In progress", tone: "pending" },
  resolved: { label: "Resolved", tone: "success" },
  rejected: { label: "Rejected", tone: "failed" },
};

export function RaiseComplaintDialog({
  transactionId,
  onClose,
  onRaised,
}: {
  transactionId: string;
  onClose: () => void;
  onRaised: () => void;
}) {
  const { notify } = useToast();
  const reasons = useListBbpsComplaintReasonsQuery();
  const [raiseComplaint, state] = useRaiseBbpsComplaintMutation();
  const [disposition, setDisposition] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<{ disposition?: string; description?: string }>({});
  const formRef = useRef<HTMLDivElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: { disposition?: string; description?: string } = {};
    if (!disposition) nextErrors.disposition = "Select a complaint type.";
    const trimmed = description.trim();
    if (!trimmed) nextErrors.description = "Enter complaint details.";
    else if (trimmed.length < 5)
      nextErrors.description = "Enter at least 5 characters describing the issue.";
    if (nextErrors.disposition || nextErrors.description) {
      setErrors(nextErrors);
      setTimeout(() => focusFirstError(formRef.current), 0);
      return;
    }
    setErrors({});
    try {
      const created = await raiseComplaint({
        body: { transactionId, disposition, description: trimmed },
      }).unwrap();
      notify({ message: `Complaint ${created.complaintRef} raised.` });
      onRaised();
      onClose();
    } catch {
      // Shown via Alert below.
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      aria-labelledby="bbps-raise-complaint-title"
      testId="bbps-complaint-dialog"
    >
      <DialogTitle id="bbps-raise-complaint-title">Raise BBPS complaint</DialogTitle>
      <form onSubmit={(event) => void submit(event)} noValidate data-testid="bbps-complaint-form">
        <DialogContent dividers>
          <Stack spacing={2} ref={formRef}>
            {reasons.isError ? (
              <EmptyState
                testId="bbps-complaint-reasons-error"
                title="Complaint types unavailable"
                description="Could not load complaint reasons."
                actionLabel="Retry"
                onAction={() => void reasons.refetch()}
              />
            ) : (
              <>
                <TextField
                  data-testid="bbps-complaint-type-field"
                  id="bbps-complaint-disposition"
                  select
                  label="Complaint type"
                  required
                  fullWidth
                  size="small"
                  value={disposition}
                  disabled={reasons.isLoading}
                  error={Boolean(errors.disposition)}
                  helperText={errors.disposition}
                  SelectProps={{
                    SelectDisplayProps: { "data-testid": "bbps-complaint-type-select" } as object,
                  }}
                  onChange={(event) => {
                    setDisposition(event.target.value);
                    setErrors((prev) => ({ ...prev, disposition: undefined }));
                  }}
                >
                  {(reasons.currentData?.items ?? []).map((item) => (
                    <MenuItem
                      key={item.code}
                      value={item.code}
                      data-testid={`bbps-complaint-type-${item.code}`}
                    >
                      {item.label}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  data-testid="bbps-complaint-description-field"
                  id="bbps-complaint-description"
                  label="Description"
                  required
                  fullWidth
                  multiline
                  minRows={3}
                  autoComplete="off"
                  inputProps={{ maxLength: 500, "data-testid": "bbps-complaint-description-input" }}
                  value={description}
                  error={Boolean(errors.description)}
                  helperText={errors.description ?? "Describe the issue (5–500 characters)."}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    setErrors((prev) => ({ ...prev, description: undefined }));
                  }}
                />
              </>
            )}
            {state.isError && (
              <Alert severity="error" data-testid="bbps-complaint-error">
                {describeApiError(state.error).message}
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} testId="bbps-complaint-cancel-button">
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            testId="bbps-complaint-submit-button"
            disabled={state.isLoading || reasons.isLoading || reasons.isError}
          >
            {state.isLoading ? "Submitting…" : "Submit complaint"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export function ComplaintsPanel() {
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ComplaintStatus>();
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useListBbpsComplaintsQuery(
    {
      search: search || undefined,
      status,
      cursor: cursors.at(-1),
      limit: 25,
    },
    { refetchOnMountOrArgChange: true },
  );
  const data = query.currentData;
  const next = data?.nextCursor;

  function apply(event: FormEvent) {
    event.preventDefault();
    setSearch(draft.trim());
    setCursors([]);
  }

  return (
    <Panel
      testId="bbps-complaints"
      title="BBPS complaints"
      dense
      actions={
        <Button
          size="small"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          testId="bbps-complaints-refresh-button"
        >
          {query.isFetching ? "Refreshing…" : "Refresh"}
        </Button>
      }
    >
      <Stack spacing={2}>
        <Stack
          component="form"
          onSubmit={apply}
          direction={{ xs: "column", sm: "row" }}
          gap={1}
          data-testid="bbps-complaints-filter"
        >
          <TextField
            data-testid="bbps-complaints-search-field"
            label="Search complaints"
            size="small"
            value={draft}
            autoComplete="off"
            sx={{ maxWidth: fieldWidth.search, width: "100%" }}
            inputProps={{ maxLength: 100, "data-testid": "bbps-complaints-search-input" }}
            onChange={(event) => setDraft(event.target.value)}
          />
          <TextField
            data-testid="bbps-complaints-status-field"
            select
            label="Status"
            size="small"
            value={status ?? ""}
            SelectProps={{
              SelectDisplayProps: { "data-testid": "bbps-complaints-status-select" } as object,
            }}
            sx={{ minWidth: 160, maxWidth: fieldWidth.ifsc }}
            onChange={(event) => {
              setStatus((event.target.value || undefined) as ComplaintStatus | undefined);
              setCursors([]);
            }}
          >
            <MenuItem value="" data-testid="bbps-complaints-status-all">
              All statuses
            </MenuItem>
            {Object.entries(statusMeta).map(([key, { label }]) => (
              <MenuItem key={key} value={key} data-testid={`bbps-complaints-status-${key}`}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <Button type="submit" testId="bbps-complaints-search-button">
            Search
          </Button>
        </Stack>
        {query.isError ? (
          <EmptyState
            testId="bbps-complaints-error"
            title="Complaints unavailable"
            description="Could not load BBPS complaints."
            actionLabel="Retry"
            onAction={() => void query.refetch()}
          />
        ) : !data ? (
          <Typography role="status" data-testid="bbps-complaints-loading">
            Loading complaints…
          </Typography>
        ) : data.items.length === 0 ? (
          <EmptyState
            testId="bbps-complaints-empty"
            title="No complaints found"
            description="Raise a complaint from a completed payment in Today."
            actionLabel={search || status ? "Clear filters" : undefined}
            onAction={
              search || status
                ? () => {
                    setDraft("");
                    setSearch("");
                    setStatus(undefined);
                    setCursors([]);
                  }
                : undefined
            }
          />
        ) : mobile ? (
          <Stack
            component="ul"
            spacing={1.5}
            sx={{ listStyle: "none", m: 0, p: 0 }}
            data-testid="bbps-complaints-list"
          >
            {data.items.map((item) => (
              <Paper
                component="li"
                key={item.id}
                variant="outlined"
                sx={{ p: 1.5 }}
                data-testid={`bbps-complaint-row-${item.id}`}
              >
                <Stack spacing={0.5}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
                    <Typography variant="subtitle2">{item.complaintRef}</Typography>
                    <StatusBadge
                      status={statusMeta[item.status].tone}
                      label={statusMeta[item.status].label}
                    />
                  </Stack>
                  <Typography variant="body2" fontWeight={600}>
                    {item.dispositionLabel}
                  </Typography>
                  <Typography variant="body2">{item.description}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formatDateTime(item.createdAt)}
                  </Typography>
                </Stack>
              </Paper>
            ))}
          </Stack>
        ) : (
          <TableContainer>
            <Table size="small" aria-label="BBPS complaints" data-testid="bbps-complaints-table">
              <TableHead>
                <TableRow>
                  <TableCell>Reference</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell>Created</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.items.map((item) => (
                  <TableRow key={item.id} data-testid={`bbps-complaint-row-${item.id}`}>
                    <TableCell>{item.complaintRef}</TableCell>
                    <TableCell>{item.dispositionLabel}</TableCell>
                    <TableCell>{item.description}</TableCell>
                    <TableCell>{formatDateTime(item.createdAt)}</TableCell>
                    <TableCell>
                      <StatusBadge
                        status={statusMeta[item.status].tone}
                        label={statusMeta[item.status].label}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {(cursors.length > 0 || next) && (
          <Stack
            direction="row"
            justifyContent="flex-end"
            gap={1}
            data-testid="bbps-complaints-pagination"
          >
            <Button
              disabled={!cursors.length}
              onClick={() => setCursors(cursors.slice(0, -1))}
              testId="bbps-complaints-previous-button"
            >
              Previous
            </Button>
            <Button
              disabled={!next}
              onClick={() => next && setCursors([...cursors, next])}
              testId="bbps-complaints-next-button"
            >
              Next
            </Button>
          </Stack>
        )}
      </Stack>
    </Panel>
  );
}
