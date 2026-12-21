import { useState, type PropsWithChildren, type ReactNode } from "react";
import {
  useListActiveSessionsQuery,
  useListLoginHistoryQuery,
  type ListLoginHistoryApiResponse,
  type RevokeSessionsApiArg,
} from "@rd/api-client";
import { useSessionActions } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  PaginationBar,
  Panel,
  Skeleton,
  Stack,
  StatusBadge,
  TpinDialog,
  formatDateTime,
  type StatusBadgeProps,
} from "@rd/ui";
import { useCredentialTask } from "./credential-change";
import { revokeSessions } from "./SecurityPageRevoke";

const outcomes = {
  success: { label: "Successful sign-in", status: "success" },
  wrong_password: { label: "Wrong password", status: "failed" },
  locked: { label: "Account locked", status: "failed" },
  two_factor_failed: { label: "Second factor failed", status: "failed" },
  signed_out: { label: "Signed out", status: "neutral" },
  other_sessions_revoked: { label: "Other devices signed out", status: "neutral" },
  all_sessions_revoked: { label: "All devices signed out", status: "neutral" },
} satisfies Record<ListLoginHistoryApiResponse["items"][number]["result"], StatusBadgeProps>;

const actions = {
  others: { title: "Log out all other devices", description: "Stay signed in on this device." },
  all: { title: "Log out everywhere", description: "Sign out on this device too." },
};

function ActivityTable({
  testId,
  label,
  columns,
  children,
}: PropsWithChildren<{ testId: string; label: string; columns: string[] }>) {
  return (
    <Box role="region" aria-label={label} tabIndex={0} sx={{ overflowX: "auto" }}>
      <Box
        component="table"
        data-testid={testId}
        aria-label={label}
        sx={{
          width: "100%",
          borderCollapse: "collapse",
          textAlign: "left",
          fontVariantNumeric: "tabular-nums",
          "& th, & td": { p: 1, borderBottom: "1px solid var(--rd-fx-border)" },
          "& th": { color: "text.secondary", whiteSpace: "nowrap" },
          "& tbody tr:last-child td": { borderBottom: 0 },
        }}
      >
        <thead>
          <tr data-testid={`${testId}-header`}>
            {columns.map((column) => (
              <th scope="col" key={column}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </Box>
    </Box>
  );
}

function Device({ name, current }: { name: string; current: boolean }) {
  return (
    <Stack alignItems="flex-start" spacing={0.5}>
      <span>{name}</span>
      {current && <StatusBadge label="This device" status="info" />}
    </Stack>
  );
}

function ActivityPanel({
  label,
  failed,
  loading,
  retry,
  children,
}: {
  label: string;
  failed: boolean;
  loading: boolean;
  retry(): void;
  children: ReactNode;
}) {
  return failed ? (
    <ErrorState title={`${label} could not load`} onRetry={retry} />
  ) : loading ? (
    <Box role="status" aria-label={`Loading ${label.toLowerCase()}`}>
      <Skeleton sx={{ height: 112 }} />
    </Box>
  ) : (
    children
  );
}

export function Component() {
  const history = useListLoginHistoryQuery(undefined, { refetchOnMountOrArgChange: true });
  const sessions = useListActiveSessionsQuery(undefined, { refetchOnMountOrArgChange: true });
  const { refresh } = useSessionActions();
  const task = useCredentialTask();
  const [scope, setScope] = useState<RevokeSessionsApiArg["body"]["scope"]>();
  const [revokedOthers, setRevokedOthers] = useState(false);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyRowsPerPage, setHistoryRowsPerPage] = useState(10);

  function confirm(tpin: string) {
    if (!scope) return;
    void task.run(async () => {
      await task.dispatch(revokeSessions({ scope, tpin }));
      setScope(undefined);
      if (scope === "all") {
        await refresh("logged_out");
      } else {
        setRevokedOthers(true);
        void sessions.refetch();
        void history.refetch();
      }
    });
  }

  return (
    <Stack spacing={3} data-testid="profile-security-screen">
      <PageHeader title="Security" />
      <Panel title="Active sessions">
        <Stack spacing={2}>
          <ActivityPanel
            label="Active sessions"
            failed={sessions.isError}
            loading={sessions.isLoading}
            retry={sessions.refetch}
          >
            {sessions.data?.items.length ? (
              <ActivityTable
                testId="profile-security-sessions"
                label="Active sessions"
                columns={["Device", "Signed in", "Last seen"]}
              >
                {sessions.data.items.map((session, index) => (
                  <tr
                    key={`${session.createdAt}/${index}`}
                    data-testid="profile-security-session-row"
                  >
                    <td>
                      <Device name={session.device} current={session.current} />
                    </td>
                    <td>{formatDateTime(session.createdAt)}</td>
                    <td>{formatDateTime(session.lastSeen)}</td>
                  </tr>
                ))}
              </ActivityTable>
            ) : (
              <EmptyState title="No active sessions" testId="profile-security-sessions-empty" />
            )}
          </ActivityPanel>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={2}
            justifyContent="space-between"
            alignItems={{ xs: "stretch", sm: "center" }}
          >
            {(["others", "all"] as const).map((choice) => (
              <Button
                key={choice}
                testId={`profile-security-revoke-${choice}`}
                variant="outlined"
                color={choice === "all" ? "error" : "primary"}
                onClick={() => {
                  if (!task.remaining) task.clearFeedback();
                  setRevokedOthers(false);
                  setScope(choice);
                }}
              >
                {actions[choice].title}
              </Button>
            ))}
          </Stack>
          {revokedOthers && (
            <Alert severity="success" role="status" data-testid="profile-security-revoked">
              Other devices signed out.
            </Alert>
          )}
        </Stack>
      </Panel>
      <Panel
        title="Recent sign-in activity"
        description="Up to 25 recent events. Times are shown in IST."
      >
        <ActivityPanel
          label="Sign-in activity"
          failed={history.isError}
          loading={history.isLoading}
          retry={history.refetch}
        >
          {history.data?.items.length ? (
            <>
              <ActivityTable
                label="Recent sign-in activity"
                testId="profile-security-history"
                columns={["Time", "Device", "IP address", "Result"]}
              >
                {history.data.items
                  .slice(historyPage * historyRowsPerPage, (historyPage + 1) * historyRowsPerPage)
                  .map((entry) => (
                    <tr key={entry.id} data-testid={`profile-security-history-row-${entry.id}`}>
                      <td>{formatDateTime(entry.at)}</td>
                      <td>
                        <Device name={entry.device} current={entry.current} />
                      </td>
                      <td>{entry.ipMasked ?? "—"}</td>
                      <td>
                        <StatusBadge {...outcomes[entry.result]} />
                      </td>
                    </tr>
                  ))}
              </ActivityTable>
              <PaginationBar
                page={historyPage}
                rowsPerPage={historyRowsPerPage}
                total={history.data.items.length}
                rowsPerPageOptions={[10, 25]}
                onPageChange={setHistoryPage}
                onRowsPerPageChange={(next) => {
                  setHistoryRowsPerPage(next);
                  setHistoryPage(0);
                }}
                label="Sign-in activity pagination"
                testId="profile-security-pagination"
              />
            </>
          ) : (
            <EmptyState
              title="No recent sign-in activity"
              testId="profile-security-history-empty"
            />
          )}
        </ActivityPanel>
      </Panel>
      {scope && (
        <TpinDialog
          open
          title={actions[scope].title}
          testId={`profile-security-tpin-${scope}`}
          amountLabel={actions[scope].description}
          onCancel={() => setScope(undefined)}
          onSubmit={confirm}
          error={
            task.remaining ? `Try again in ${task.remaining} seconds.` : task.feedback?.message
          }
          attemptsLeft={task.feedback?.attempts}
          busy={task.busy}
        />
      )}
    </Stack>
  );
}
