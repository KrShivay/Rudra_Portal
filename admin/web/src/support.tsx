import { useId, useState, type FormEvent } from "react";
import { Skeleton, TableCell, TableRow, TextField } from "@mui/material";
import {
  Alert,
  Box,
  Button,
  DataTable,
  DetailDrawer,
  FilterBar,
  KeyValueList,
  PageHeader,
  PagePagination,
  Paper,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
  monoSx,
} from "@rd/ui";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  useGetV1SupportTicketsByIdQuery,
  useGetV1SupportTicketsQuery,
  usePostV1SupportTicketsByIdStatusMutation,
  type GetV1SupportTicketsApiArg,
} from "./api/generated-api";
import { field, formatIstDateTime, QueryError, useSubmission } from "./forms";
import { describeError, messages as m } from "./messages";
import { showOutcome } from "./outcome";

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
const format = formatIstDateTime;

function TicketDrawer({
  id,
  canAct,
  close,
  saved,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
}: {
  id?: string;
  canAct: boolean;
  close: () => void;
  saved: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev: boolean;
  hasNext: boolean;
}) {
  const formId = useId();
  const query = useGetV1SupportTicketsByIdQuery({ id: id ?? "" }, { skip: !id });
  const [update] = usePostV1SupportTicketsByIdStatusMutation();
  const { busy, error, run } = useSubmission();
  const ticket = id ? query.data : undefined;
  const options = ticket ? next[ticket.status] : [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!id) return;
    const data = new FormData(event.currentTarget);
    const reply = field(data, "reply").trim();
    const nextStatus = field(data, "status") as "in_review" | "resolved";
    void run(async () => {
      await update({
        id,
        body: {
          status: nextStatus,
          ...(reply && { reply }),
        },
      }).unwrap();
      showOutcome({
        severity: "success",
        title: "Ticket updated",
        message: `Support ticket marked ${badges[nextStatus].label.toLowerCase()}.`,
      });
      saved();
    });
  }

  const deepLink = id
    ? `${window.location.origin}/support?ticketId=${encodeURIComponent(id)}`
    : undefined;

  return (
    <DetailDrawer
      open={Boolean(id)}
      onClose={busy ? () => undefined : close}
      title="Complaint"
      subtitle={ticket ? `${ticket.agent.name} · ${ticket.agent.mobileMasked}` : undefined}
      status={ticket ? <StatusBadge {...badges[ticket.status]} /> : undefined}
      loading={Boolean(id) && query.isFetching && !ticket}
      onPrev={onPrev}
      onNext={onNext}
      hasPrev={hasPrev}
      hasNext={hasNext}
      prevLabel="Previous complaint"
      nextLabel="Next complaint"
      deepLinkHref={deepLink}
      deepLinkLabel="Open complaint link"
      copyLinkText={deepLink}
      copyLinkLabel="Copy complaint link"
      footer={
        <Stack direction="row" flexWrap="wrap" justifyContent="space-between" gap={1}>
          <Button variant="outlined" onClick={close} disabled={busy}>
            {m.close}
          </Button>
          {canAct && options.length > 0 && (
            <Button type="submit" form={formId} variant="contained" disabled={busy}>
              {m.save}
            </Button>
          )}
        </Stack>
      }
    >
      <Stack spacing={2}>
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
                layout="grid"
                rows={[
                  {
                    label: m.agent,
                    value: `${ticket.agent.name} (${ticket.agent.mobileMasked})`,
                  },
                  { label: "Subject", value: ticket.subject },
                  {
                    label: m.complaintId,
                    value: (
                      <Box component="span" sx={monoSx}>
                        {ticket.id}
                      </Box>
                    ),
                    copyText: ticket.id,
                  },
                  { label: m.status, value: <StatusBadge {...badges[ticket.status]} /> },
                  { label: "Submitted (IST)", value: format(ticket.createdAt) },
                ]}
              />
            </Paper>
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.5 }}>
                Description
              </Typography>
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
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Stack
                  key={id}
                  id={formId}
                  component="form"
                  autoComplete="off"
                  onSubmit={submit}
                  spacing={2}
                >
                  <TextField
                    select
                    SelectProps={{ native: true }}
                    name="status"
                    label="Move to"
                    size="small"
                    defaultValue={options[0]}
                  >
                    {options.map((value) => (
                      <option key={value} value={value}>
                        {badges[value].label}
                      </option>
                    ))}
                  </TextField>
                  <TextField
                    name="reply"
                    label="Reply to agent"
                    multiline
                    minRows={3}
                    inputProps={{ maxLength: 2000 }}
                    helperText="Shown to the agent on their support page. Optional."
                  />
                </Stack>
              </Paper>
            )}
          </>
        )}
      </Stack>
    </DetailDrawer>
  );
}

export function SupportTickets({ role }: { role: string }) {
  const [filters, setFilters] = useState<Omit<GetV1SupportTicketsApiArg, "page">>({});
  const [page, setPage] = useState(1);
  const [formKey, setFormKey] = useState(0);
  const [localSelected, setLocalSelected] = useState<string>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const queryTicketId = searchParams.get("ticketId") ?? undefined;
  const selected = localSelected ?? queryTicketId;

  const query = useGetV1SupportTicketsQuery(
    { ...filters, page },
    { refetchOnMountOrArgChange: true },
  );
  const data = query.currentData;
  const items = data?.items ?? [];

  function openDrawer(id: string) {
    setLocalSelected(id);
  }

  function closeDrawer() {
    setLocalSelected(undefined);
    if (queryTicketId) {
      navigate(location.pathname, { replace: true });
    }
  }

  function clearFilters() {
    setPage(1);
    setFilters({});
    setFormKey((k) => k + 1);
  }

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

  const hasActiveFilters = Boolean(filters.agent || filters.from || filters.to || filters.status);
  const selectedIndex = selected ? items.findIndex((item) => item.id === selected) : -1;
  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex >= 0 && selectedIndex < items.length - 1;

  return (
    <Stack spacing={2.5}>
      <PageHeader
        title="Complaints"
        subtitle="Track agent support tickets, respond to inquiries, and resolve open issues."
      />
      <DataTable
        title="Complaints"
        columns={["Agent", "Subject", m.status, "Reply", "Submitted (IST)", m.actions]}
        mobileCards
        showCompactToggle
        loading={query.isFetching && !data}
        error={query.isError ? describeError(query.error).text : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={m.retry}
        empty={data?.items.length === 0 ? "No complaints found." : undefined}
        emptyDescription="Try another agent, status or date range."
        emptyAction={
          hasActiveFilters ? (
            <Button size="small" variant="outlined" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : undefined
        }
        toolbar={
          <FilterBar
            key={formKey}
            label="Filter complaints"
            hasActiveFilters={hasActiveFilters}
            onClear={clearFilters}
          >
            <Stack
              component="form"
              autoComplete="off"
              onSubmit={search}
              direction={{ xs: "column", sm: "row" }}
              flexWrap="wrap"
              gap={1}
              alignItems={{ sm: "center" }}
            >
              <TextField
                name="agent"
                size="small"
                label={m.agentSearch}
                defaultValue={filters.agent ?? ""}
                inputProps={{ maxLength: 120 }}
                sx={{ minWidth: { sm: 200 } }}
              />
              <TextField
                name="from"
                size="small"
                type="date"
                label={m.dateFrom}
                defaultValue={filters.from ?? ""}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                name="to"
                size="small"
                type="date"
                label={m.dateTo}
                defaultValue={filters.to ?? ""}
                InputLabelProps={{ shrink: true }}
              />
              <Button type="submit" variant="outlined" size="small">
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
          </FilterBar>
        }
        pagination={<PagePagination page={page} hasMore={data?.hasMore} onPageChange={setPage} />}
      >
        {items.map((row) => (
          <TableRow
            key={row.id}
            hover
            selected={row.id === selected}
            onClick={(event) => {
              if (!(event.target instanceof Element && event.target.closest("button"))) {
                openDrawer(row.id);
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
            <TableCell>{row.subject}</TableCell>
            <TableCell>
              <StatusBadge {...badges[row.status]} />
            </TableCell>
            <TableCell>
              {row.hasReply ? <StatusBadge status="info" label="Replied" /> : "—"}
            </TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{format(row.createdAt)}</TableCell>
            <TableCell>
              <Button
                size="small"
                aria-label={`Open complaint ${row.subject}`}
                onClick={() => openDrawer(row.id)}
                sx={{ whiteSpace: "nowrap" }}
              >
                Open
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </DataTable>

      <TicketDrawer
        id={selected}
        canAct={role === "manager" || role === "support"}
        close={closeDrawer}
        saved={() => {
          closeDrawer();
          void query.refetch();
        }}
        onPrev={hasPrev ? () => openDrawer(items[selectedIndex - 1].id) : undefined}
        onNext={hasNext ? () => openDrawer(items[selectedIndex + 1].id) : undefined}
        hasPrev={hasPrev}
        hasNext={hasNext}
      />
    </Stack>
  );
}
