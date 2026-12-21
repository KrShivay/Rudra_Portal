import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MenuItem, TextField } from "@mui/material";
import { useListSubAgentsQuery, type ListSubAgentsApiResponse } from "@rd/api-client";
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  PageHeader,
  PaginationBar,
  Paper,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
  formatDateTime,
  statusLabel,
  useToast,
} from "@rd/ui";
import { useLanguage } from "@rd/platform";
import { serviceLabel } from "./service-labels";
import { SubagentCreate } from "./SubagentCreate";

type Item = ListSubAgentsApiResponse["items"][number];
export const subAgentStatus = {
  active: ["success", "Active"],
  inactive: ["neutral", "Inactive"],
  pending: ["pending", "Pending"],
} as const;
const pageSize = 10;
const errorCode = (error: unknown) => (error as { data?: { code?: string } })?.data?.code;

function Row({ item }: { item: Item }) {
  const { language } = useLanguage();
  const [tone, label] = subAgentStatus[item.status];
  return (
    <Paper variant="outlined" sx={{ p: 2 }} component="li" data-testid={`subagents-row-${item.id}`}>
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="flex-start"
        gap={2}
        flexWrap="wrap"
      >
        <div>
          <Typography component="h3" variant="h6">
            {item.name}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {item.mobileMasked} · Added {formatDateTime(item.createdAt)}
          </Typography>
          <Stack direction="row" gap={0.5} flexWrap="wrap" sx={{ mt: 1 }}>
            {item.enabledServices.length ? (
              item.enabledServices.map((code) => (
                <Chip key={code} size="small" label={serviceLabel(code, undefined, language)} />
              ))
            ) : (
              <Typography variant="caption" color="text.secondary">
                No services enabled
              </Typography>
            )}
          </Stack>
        </div>
        <Stack direction="row" alignItems="center" gap={1}>
          <StatusBadge status={tone} label={statusLabel(label)} />
          <Button
            component={Link}
            to={`/subagents/${item.id}`}
            testId={`subagents-view-${item.id}`}
            size="small"
            aria-label={`View ${item.name}`}
          >
            View
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}

export function Component() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | Item["status"]>("");
  // Cursors of the pages already visited; the last one is the page on screen.
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const [creating, setCreating] = useState(false);
  const list = useListSubAgentsQuery(
    {
      limit: pageSize,
      ...(search && { search }),
      ...(status && { status }),
      ...(cursors.at(-1) && { cursor: cursors.at(-1) }),
    },
    { refetchOnMountOrArgChange: true },
  );
  const page = list.currentData;

  function filter(next: { search?: string; status?: "" | Item["status"] }) {
    if (next.search !== undefined) setSearch(next.search);
    if (next.status !== undefined) setStatus(next.status);
    setCursors([undefined]);
  }

  return (
    <Stack spacing={3} data-testid="subagents-screen">
      <PageHeader
        title="Sub-agents"
        description="Add and manage the field officers who work under you."
        actions={
          <Button variant="contained" testId="subagents-add" onClick={() => setCreating(true)}>
            Add sub-agent
          </Button>
        }
      />
      <Stack
        component="form"
        role="search"
        direction={{ xs: "column", sm: "row" }}
        gap={1}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          filter({ search: draft.trim() });
        }}
      >
        {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
        <TextField
          size="small"
          label="Search by name or mobile"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          inputProps={{ maxLength: 50, "data-testid": "subagents-search-input" }}
          sx={{ flex: 1 }}
        />
        {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
        <TextField
          select
          size="small"
          label="Status"
          SelectProps={{
            SelectDisplayProps: {
              "data-testid": "subagents-status",
            } as import("react").HTMLAttributes<HTMLDivElement>,
          }}
          value={status}
          onChange={(event) => filter({ status: event.target.value as "" | Item["status"] })}
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="" data-testid="subagents-status-all">
            All
          </MenuItem>
          {Object.entries(subAgentStatus).map(([value, [, label]]) => (
            <MenuItem key={value} value={value} data-testid={`subagents-status-${value}`}>
              {label}
            </MenuItem>
          ))}
        </TextField>
        <Button testId="subagents-search-submit" type="submit" variant="outlined">
          Search
        </Button>
      </Stack>
      {list.isError ? (
        errorCode(list.error) === "SUBAGENT_NOT_MANAGER" ? (
          <EmptyState testId="subagents-forbidden" title="Sub-agents are not available">
            Your account does not manage sub-agents.
          </EmptyState>
        ) : (
          <ErrorState title="Sub-agents unavailable" onRetry={list.refetch} />
        )
      ) : !page ? (
        <div role="status" aria-label="Loading sub-agents" data-testid="subagents-loading">
          <Skeleton sx={{ height: 160 }} />
        </div>
      ) : page.items.length ? (
        <Stack spacing={1.5}>
          <Stack
            component="ul"
            spacing={1.5}
            aria-label="Sub-agents"
            data-testid="subagents-list"
            sx={{ listStyle: "none", m: 0, p: 0 }}
          >
            {page.items.map((item) => (
              <Row key={item.id} item={item} />
            ))}
          </Stack>
          <PaginationBar
            testId="subagents-pagination"
            page={cursors.length - 1}
            rowsPerPage={pageSize}
            rangeLabel={`Page ${cursors.length}`}
            hasNext={Boolean(page.nextCursor)}
            onPageChange={(next) => {
              if (next < cursors.length - 1) setCursors((all) => all.slice(0, next + 1));
              else if (next > cursors.length - 1 && page.nextCursor)
                setCursors((all) => [...all, page.nextCursor ?? undefined]);
            }}
            label="Sub-agents pagination"
          />
        </Stack>
      ) : (
        <EmptyState
          testId="subagents-empty"
          title={search || status ? "No sub-agents match" : "No sub-agents yet"}
          description={
            search || status
              ? "Try a different search or status."
              : "Add your first sub-agent to get started."
          }
          actionLabel={search || status ? "Clear filters" : "Add sub-agent"}
          onAction={() => {
            if (search || status) {
              setDraft("");
              filter({ search: "", status: "" });
            } else {
              setCreating(true);
            }
          }}
        />
      )}
      {creating && (
        <SubagentCreate
          onClose={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false);
            notify({ severity: "success", message: created.message ?? `Added ${created.name}` });
            void navigate(`/subagents/${created.id}`);
          }}
        />
      )}
    </Stack>
  );
}
