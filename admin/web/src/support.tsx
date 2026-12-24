import { useId, useState, type FormEvent } from "react";
import { Skeleton, TableCell, TableRow, TextField } from "@mui/material";
import {
  Alert,
  Amount,
  Box,
  Button,
  DataTable,
  DetailDrawer,
  KeyValueList,
  PageHeader,
  PagePagination,
  Paper,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
  useLanguage,
} from "@rd/ui";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  useGetAdminSupportV1TicketsByIdQuery,
  useGetAdminSupportV1TicketsQuery,
  usePostAdminSupportV1TicketsByIdStatusMutation,
  usePostAdminSupportV1TicketsByIdRemarksMutation,
  type GetAdminSupportV1TicketsApiArg,
} from "./api/generated-api";
import { field, formatIstDateTime, QueryError, useSubmission } from "./forms";
import { complaintMessages, describeError, messages as m } from "./messages";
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
  const query = useGetAdminSupportV1TicketsByIdQuery({ id: id ?? "" }, { skip: !id });
  const [update] = usePostAdminSupportV1TicketsByIdStatusMutation();
  const [addRemark] = usePostAdminSupportV1TicketsByIdRemarksMutation();
  const { language } = useLanguage();
  const msg = complaintMessages[language];
  const [invalidId, setInvalidId] = useState<string>();
  const remarkError = id && invalidId === id ? msg.remarkLength : undefined;
  const { busy, error, run } = useSubmission();
  const ticket = query.currentData;
  const options = ticket ? next[ticket.status] : [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!id || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const remark = field(data, "remark").trim();
    const status = field(data, "status") as "" | "in_review" | "resolved";
    if ((!status || remark) && remark.length < 2) {
      setInvalidId(id);
      form.querySelector("textarea")?.focus();
      return;
    }
    setInvalidId(undefined);
    void run(async () => {
      if (status) {
        await update({ id, body: { status, ...(remark && { remark }) } }).unwrap();
        showOutcome({
          severity: "success",
          title: "Ticket updated",
          message: `Support ticket marked ${badges[status].label.toLowerCase()}.`,
        });
        saved();
      } else {
        await addRemark({ id, body: { text: remark } }).unwrap();
        form.reset();
        void query.refetch();
        showOutcome({ severity: "success", title: msg.remarkSaved, message: msg.remarkSaved });
      }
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
          <Button
            variant="outlined"
            onClick={close}
            disabled={busy}
            data-testid="complaints-detail-close"
          >
            {m.close}
          </Button>
          {canAct && ticket && (
            <Button
              type="submit"
              form={formId}
              variant="contained"
              disabled={busy}
              data-testid="complaints-detail-save"
            >
              {m.save}
            </Button>
          )}
        </Stack>
      }
    >
      <Stack spacing={2} data-testid="complaints-detail">
        {query.isError && <QueryError error={query.error} retry={() => void query.refetch()} />}
        {error && (
          <Alert severity="error" data-testid="complaints-detail-error">
            {error.text}
          </Alert>
        )}
        {!ticket && !query.isError && (
          <Stack
            role="status"
            aria-label={m.loading}
            spacing={2}
            data-testid="complaints-detail-loading"
          >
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
                    value: ticket.id,
                    copyText: ticket.id,
                  },
                  { label: m.status, value: <StatusBadge {...badges[ticket.status]} /> },
                  { label: "Submitted (IST)", value: format(ticket.createdAt) },
                  ...(ticket.serviceCode
                    ? [
                        {
                          label: msg.service,
                          value: msg.services[ticket.serviceCode] ?? ticket.serviceCode,
                        },
                        { label: msg.transactionId, value: ticket.transactionRef },
                      ]
                    : []),
                  ...(ticket.transaction
                    ? [
                        {
                          label: msg.amount,
                          value: <Amount value={ticket.transaction.amount / 100} />,
                        },
                        {
                          label: msg.status,
                          value: <StatusBadge status={ticket.transaction.status} />,
                        },
                        { label: msg.date, value: format(ticket.transaction.createdAt) },
                      ]
                    : []),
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
            <Stack spacing={1} data-testid="complaints-remarks-thread">
              <Typography variant="subtitle2">{msg.remarks}</Typography>
              {ticket.remarks.map((remark) => (
                <Box key={remark.id} data-testid={`complaints-remark-${remark.id}`}>
                  <Typography variant="caption" fontWeight={700}>
                    {remark.authorKind === "agent" ? msg.agent : (remark.staffName ?? msg.staff)}
                    {" · "}
                    {format(remark.createdAt)}
                  </Typography>
                  <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                    {remark.text}
                  </Typography>
                </Box>
              ))}
            </Stack>
            {canAct && (
              <Stack
                key={id}
                id={formId}
                component="form"
                autoComplete="off"
                onSubmit={submit}
                spacing={2}
                data-testid="complaints-remark-form"
              >
                {options.length > 0 && (
                  <TextField
                    data-testid="complaints-status-field"
                    select
                    SelectProps={{
                      native: true,
                      inputProps: { "data-testid": "complaints-status-select" },
                    }}
                    name="status"
                    label="Move to"
                    size="small"
                    defaultValue=""
                  >
                    <option value="">{msg.keepStatus}</option>
                    {options.map((value) => (
                      <option key={value} value={value}>
                        {badges[value].label}
                      </option>
                    ))}
                  </TextField>
                )}
                <TextField
                  data-testid="complaints-remark-field"
                  name="remark"
                  label={msg.remark}
                  multiline
                  minRows={3}
                  inputProps={{ maxLength: 2000, "data-testid": "complaints-remark-input" }}
                  error={Boolean(remarkError)}
                  helperText={remarkError}
                  onChange={() => setInvalidId(undefined)}
                />
              </Stack>
            )}
          </>
        )}
      </Stack>
    </DetailDrawer>
  );
}

export function SupportTickets({ canAct }: { canAct: boolean }) {
  const { language } = useLanguage();
  const msg = complaintMessages[language];
  const [filters, setFilters] = useState<Omit<GetAdminSupportV1TicketsApiArg, "page">>({});
  const [page, setPage] = useState(1);
  const [formKey, setFormKey] = useState(0);
  const [localSelected, setLocalSelected] = useState<string>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const queryTicketId = searchParams.get("ticketId") ?? undefined;
  const selected = localSelected ?? queryTicketId;

  const query = useGetAdminSupportV1TicketsQuery(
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
    <Stack spacing={2.5} data-testid="complaints-page">
      <PageHeader
        title="Complaints"
        subtitle="Track agent support tickets, respond to inquiries, and resolve open issues."
      />
      <DataTable
        title="Complaints"
        testId="admin-complaints-table"
        columns={[m.agent, "Subject", m.status, "Submitted (IST)", m.actions]}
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
            <Button
              data-testid="complaints-clear-filters"
              size="small"
              variant="outlined"
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          ) : undefined
        }
        filters={{
          label: "Filter complaints",
          testId: "complaints-filters",
          hasActiveFilters,
          onClear: clearFilters,
          form: { onSubmit: search, label: m.search, key: formKey },
          children: (
            <>
              <TextField
                data-testid="complaints-agent-search"
                name="agent"
                size="small"
                label={m.agentSearch}
                defaultValue={filters.agent ?? ""}
                inputProps={{ maxLength: 120 }}
                sx={{ minWidth: { sm: 200 } }}
              />
              <TextField
                data-testid="complaints-from"
                name="from"
                size="small"
                type="date"
                label={m.dateFrom}
                defaultValue={filters.from ?? ""}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                data-testid="complaints-to"
                name="to"
                size="small"
                type="date"
                label={m.dateTo}
                defaultValue={filters.to ?? ""}
                InputLabelProps={{ shrink: true }}
              />

              <StatusFilters
                options={statusOptions}
                value={filters.status ?? ""}
                onChange={(status) => {
                  setPage(1);
                  setFilters({ ...filters, status: status || undefined });
                }}
              />
            </>
          ),
        }}
        pagination={
          <PagePagination
            testId="admin-complaints-pagination"
            page={page}
            hasMore={data?.hasMore}
            onPageChange={setPage}
          />
        }
      >
        {items.map((row) => (
          <TableRow
            key={row.id}
            data-testid={`complaints-row-${row.id}`}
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
            <TableCell>
              {row.subject}
              {row.serviceCode && (
                <Typography variant="caption" display="block" sx={{ overflowWrap: "anywhere" }}>
                  {msg.services[row.serviceCode] ?? row.serviceCode} · {row.transactionRef}
                </Typography>
              )}
            </TableCell>
            <TableCell>
              <StatusBadge {...badges[row.status]} />
            </TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{format(row.createdAt)}</TableCell>
            <TableCell>
              <Button
                size="small"
                aria-label={`Open complaint ${row.subject}`}
                data-testid={`complaints-open-${row.id}`}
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
        canAct={canAct}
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
