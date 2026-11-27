import { useState, type FormEvent } from "react";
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
  PageHeader,
  Paper,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import {
  useGetV1SupportTicketsByIdQuery,
  useGetV1SupportTicketsQuery,
  usePostV1SupportTicketsByIdStatusMutation,
  type GetV1SupportTicketsApiArg,
} from "./api/generated-api";
import { AdminTable, StatusFilters } from "./AdminTable";
import { peopleFieldProps, peopleIdFont } from "./agents";
import { field, QueryError, useSubmission } from "./forms";
import { messages as m } from "./messages";

type Status = "open" | "in_review" | "resolved";
const badges = {
  open: { status: "info", label: "Open" },
  in_review: { status: "pending", label: "In review" },
  resolved: { status: "success", label: "Resolved" },
} as const;
const statusOptions = (Object.keys(badges) as Status[]).map((value) => ({
  value,
  label: badges[value].label,
}));
const next: Record<Status, ("in_review" | "resolved")[]> = {
  open: ["in_review", "resolved"],
  in_review: ["resolved"],
  resolved: [],
};
const dateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
const format = (value: string) => dateTime.format(new Date(value));

function TicketDialog({
  id,
  canAct,
  close,
  saved,
}: {
  id: string;
  canAct: boolean;
  close: () => void;
  saved: () => void;
}) {
  const query = useGetV1SupportTicketsByIdQuery({ id });
  const [update] = usePostV1SupportTicketsByIdStatusMutation();
  const { busy, error, run } = useSubmission();
  const ticket = query.data;
  const options = ticket ? next[ticket.status] : [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const reply = field(data, "reply").trim();
    void run(async () => {
      await update({
        id,
        body: {
          status: field(data, "status") as "in_review" | "resolved",
          ...(reply && { reply }),
        },
      }).unwrap();
      saved();
    });
  }

  return (
    <Dialog
      open
      onClose={busy ? undefined : close}
      fullWidth
      maxWidth="sm"
      aria-labelledby="ticket-title"
    >
      <form autoComplete="off" onSubmit={submit}>
        <DialogTitle id="ticket-title">Complaint</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {query.isError && <QueryError error={query.error} retry={() => void query.refetch()} />}
            {error && <Alert severity="error">{error.text}</Alert>}
            {!ticket && !query.isError && (
              <Stack role="status" aria-label={m.loading} spacing={2}>
                <Skeleton variant="rounded" animation={false} height={112} />
                <Skeleton variant="rounded" animation={false} height={76} />
              </Stack>
            )}
            {ticket && (
              <>
                <Paper variant="outlined" sx={{ p: 2 }}>
                  <KeyValueList
                    rows={[
                      {
                        label: m.agent,
                        value: `${ticket.agent.name} (${ticket.agent.mobileMasked})`,
                      },
                      { label: "Subject", value: ticket.subject },
                      {
                        label: m.complaintId,
                        value: (
                          <Box component="code" sx={{ fontFamily: peopleIdFont }}>
                            {ticket.id}
                          </Box>
                        ),
                        copyText: ticket.id,
                      },
                      { label: m.status, value: <StatusBadge {...badges[ticket.status]} /> },
                      { label: "Submitted", value: format(ticket.createdAt) },
                    ]}
                  />
                </Paper>
                <Paper variant="outlined" sx={{ p: 2 }}>
                  <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                    {ticket.description}
                  </Typography>
                </Paper>
                {ticket.reply && (
                  <Paper variant="outlined" sx={{ p: 2 }}>
                    <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                      Reply from support
                      {ticket.repliedAt ? ` (${format(ticket.repliedAt)})` : ""}
                    </Typography>
                    <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                      {ticket.reply}
                    </Typography>
                  </Paper>
                )}
                {canAct && options.length > 0 && (
                  <>
                    <TextField
                      {...peopleFieldProps}
                      select
                      SelectProps={{ native: true }}
                      name="status"
                      label="Move to"
                      defaultValue={options[0]}
                    >
                      {options.map((value) => (
                        <option key={value} value={value}>
                          {badges[value].label}
                        </option>
                      ))}
                    </TextField>
                    <TextField
                      {...peopleFieldProps}
                      name="reply"
                      label="Reply to agent"
                      multiline
                      minRows={3}
                      inputProps={{ maxLength: 2000 }}
                      helperText="Shown to the agent on their support page. Optional."
                    />
                  </>
                )}
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap", gap: 1 }} disableSpacing>
          <Button variant="outlined" onClick={close} disabled={busy}>
            {m.close}
          </Button>
          {canAct && options.length > 0 && (
            <Button type="submit" variant="contained" disabled={busy}>
              {m.save}
            </Button>
          )}
        </DialogActions>
      </form>
    </Dialog>
  );
}

export function SupportTickets({ role }: { role: string }) {
  const [filters, setFilters] = useState<Omit<GetV1SupportTicketsApiArg, "page">>({});
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string>();
  const query = useGetV1SupportTicketsQuery(
    { ...filters, page },
    { refetchOnMountOrArgChange: true },
  );
  const data = query.currentData;

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPage(1);
    setFilters({
      status: filters.status,
      agent: field(form, "agent").trim() || undefined,
      from: field(form, "from") || undefined,
      to: field(form, "to") || undefined,
    });
  }

  return (
    <Stack spacing={2}>
      <PageHeader title="Complaints" />
      <AdminTable
        title="Complaints"
        columns={["Agent", "Subject", m.status, "Reply", "Submitted", m.actions]}
        query={query}
        loading={query.isFetching && !data}
        empty={data?.items.length === 0 ? "No complaints found." : undefined}
        toolbar={
          <>
            <Stack
              component="form"
              autoComplete="off"
              onSubmit={search}
              direction={{ xs: "column", sm: "row" }}
              flexWrap="wrap"
              gap={1}
              alignItems={{ sm: "end" }}
            >
              <TextField
                {...peopleFieldProps}
                name="agent"
                size="small"
                label={m.agentSearch}
                inputProps={{ maxLength: 120 }}
              />
              <TextField
                {...peopleFieldProps}
                name="from"
                size="small"
                type="date"
                label={m.dateFrom}
              />
              <TextField
                {...peopleFieldProps}
                name="to"
                size="small"
                type="date"
                label={m.dateTo}
              />
              <Button type="submit" variant="contained" sx={{ minHeight: 44 }}>
                {m.search}
              </Button>
            </Stack>
            <StatusFilters
              options={statusOptions}
              value={filters.status ?? ""}
              onChange={(status) => {
                setPage(1);
                setFilters({ ...filters, status: status || undefined });
              }}
            />
          </>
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
          <TableRow key={row.id} hover>
            <TableCell component="th" scope="row">
              {row.agent.name} ({row.agent.mobileMasked})
            </TableCell>
            <TableCell>{row.subject}</TableCell>
            <TableCell>
              <StatusBadge {...badges[row.status]} />
            </TableCell>
            <TableCell>
              {row.hasReply ? <StatusBadge status="info" label="Replied" /> : "—"}
            </TableCell>
            <TableCell>{format(row.createdAt)}</TableCell>
            <TableCell>
              <Button
                size="small"
                aria-label={`Open complaint ${row.subject}`}
                onClick={() => setSelected(row.id)}
              >
                Open
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </AdminTable>
      {selected && (
        <TicketDialog
          id={selected}
          canAct={role === "manager" || role === "support"}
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
