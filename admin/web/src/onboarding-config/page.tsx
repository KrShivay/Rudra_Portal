import { useId, useMemo, useState } from "react";
import { TableCell, TableRow, TextField, Tooltip } from "@mui/material";
import {
  Alert,
  Button,
  CopyableId,
  DataTable,
  PageHeader,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
} from "@rd/ui";
import {
  api,
  useGetAdminOnboardingConfigV1Query,
  useGetAdminOnboardingConfigV1ByIdQuery,
  useGetAdminOnboardingConfigV1DiffQuery,
  useGetAdminUsersV1Query,
  usePatchAdminOnboardingConfigV1ByIdMutation,
  usePostAdminOnboardingConfigV1Mutation,
  usePostAdminOnboardingConfigV1ByIdConvertMutation,
  usePostAdminOnboardingConfigV1ByIdPublishMutation,
  usePostAdminOnboardingConfigV1ByIdRollbackMutation,
  type GetAdminOnboardingConfigV1ApiResponse,
} from "../api/generated-api";
import { ActionDialog, formatIstDateTime, QueryError, useSubmission } from "../forms";
import { describeError } from "../messages";
import { showOutcome } from "../outcome";
import { useAdminDispatch } from "../store";
import { useLocalTable } from "../table-helpers";
import type { OnboardingConfig } from "@rd/server-kit/onboarding-config";
import { OnboardingEditor } from "./editor";
import { PublishDialog } from "./publish-dialog";

type Version = GetAdminOnboardingConfigV1ApiResponse[number];
type StaffInfo = { name: string; email: string };
type Action = { kind: "publish" | "rollback"; item: Version; current?: Version };
const status = { draft: "pending", published: "success", retired: "neutral" } as const;
const statusLabel = { draft: "Draft", published: "Published", retired: "Retired" } as const;
const statusOptions = (["draft", "published", "retired"] as const).map((value) => ({
  value,
  label: statusLabel[value],
}));
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ActorDate({
  by,
  at,
  staffMap,
}: {
  by: string | null;
  at: string | null;
  staffMap: ReadonlyMap<string, StaffInfo>;
}) {
  if (!at) return <>—</>;
  const staff = by ? staffMap.get(by) : undefined;
  return (
    <Stack spacing={0.25}>
      <Typography component="time" dateTime={at} variant="body2" sx={{ whiteSpace: "nowrap" }}>
        {formatIstDateTime(at)}
      </Typography>
      {staff ? (
        <Tooltip title={staff.email}>
          <Typography variant="caption" color="text.secondary" noWrap>
            {staff.name} · {staff.email}
          </Typography>
        </Tooltip>
      ) : by && (uuidPattern.test(by) || by.length > 16) ? (
        <CopyableId value={by} label="staff ID" displayValue={by.slice(0, 8)} maxWidth="10ch" />
      ) : by ? (
        <Typography variant="caption" color="text.secondary" noWrap>
          {by}
        </Typography>
      ) : null}
    </Stack>
  );
}

export default function OnboardingConfigPage({ canManage }: { canManage: boolean }) {
  const searchId = useId();
  const [selected, setSelected] = useState<string>();
  const [action, setAction] = useState<Action>();
  const [notice, setNotice] = useState("");
  const versions = useGetAdminOnboardingConfigV1Query();
  const usersQuery = useGetAdminUsersV1Query(undefined, { skip: !canManage });
  const staffMap = useMemo(() => {
    const map = new Map<string, StaffInfo>();
    for (const user of usersQuery.data ?? []) {
      map.set(user.id, { name: user.name, email: user.email });
    }
    return map;
  }, [usersQuery.data]);
  const table = useLocalTable<Version>({
    rows: versions.data,
    getStatus: (item) => item.status,
    getSearchText: (item) => {
      const createdStaff = staffMap.get(item.createdBy);
      const publishedStaff = item.publishedBy ? staffMap.get(item.publishedBy) : undefined;
      return [
        String(item.version),
        item.status,
        item.createdBy,
        createdStaff?.name,
        createdStaff?.email,
        item.publishedBy,
        publishedStaff?.name,
        publishedStaff?.email,
      ]
        .filter(Boolean)
        .join(" ");
    },
  });
  const detail = useGetAdminOnboardingConfigV1ByIdQuery(
    { id: selected ?? "" },
    {
      skip: !selected,
      refetchOnMountOrArgChange: true,
    },
  );
  const diff = useGetAdminOnboardingConfigV1DiffQuery(
    { toId: action?.item.id ?? "" },
    { skip: action?.kind !== "publish", refetchOnMountOrArgChange: true },
  );
  const [create] = usePostAdminOnboardingConfigV1Mutation();
  const [update] = usePatchAdminOnboardingConfigV1ByIdMutation();
  const [convertDraft] = usePostAdminOnboardingConfigV1ByIdConvertMutation();
  const [publish] = usePostAdminOnboardingConfigV1ByIdPublishMutation();
  const [rollback] = usePostAdminOnboardingConfigV1ByIdRollbackMutation();
  const dispatch = useAdminDispatch();
  const creation = useSubmission();
  const current = versions.data?.find((item) => item.status === "published");
  const opened = detail.currentData;

  function newDraft(sourceId?: string) {
    void creation.run(async () => {
      const draft = await create({ body: { sourceId } }).unwrap();
      setSelected(draft.id);
      setNotice("");
      void versions.refetch();
    });
  }

  // A refetch while an earlier list request is in flight returns that older request, so wait
  // for it to settle and fetch again to show the version the mutation just published.
  function reloadVersions() {
    void versions.refetch().then(() => versions.refetch());
  }

  function finish(message: string, title = "Configuration published") {
    setNotice(message);
    setAction(undefined);
    showOutcome({ severity: "success", title, message });
  }

  return (
    <Stack spacing={2} data-testid="admin-onboarding-config-screen">
      <PageHeader
        title={
          selected && opened ? `Onboarding config · Version ${opened.version}` : "Onboarding config"
        }
        actions={
          !selected &&
          canManage && (
            <Button
              variant="contained"
              testId="admin-onboarding-new-draft"
              onClick={() => newDraft()}
              disabled={creation.busy}
            >
              New draft
            </Button>
          )
        }
      />
      {notice && (
        <Alert severity="success" data-testid="admin-onboarding-notice">
          {notice}
        </Alert>
      )}
      {creation.error && (
        <Alert severity="error" data-testid="admin-onboarding-create-error">
          {creation.error.text}
        </Alert>
      )}
      {selected ? (
        detail.isError ? (
          <>
            <QueryError
              testId="admin-onboarding-detail-error"
              error={detail.error}
              retry={detail.refetch}
            />
            <Button testId="admin-onboarding-back" onClick={() => setSelected(undefined)}>
              Back to versions
            </Button>
          </>
        ) : !opened || detail.isFetching ? (
          <Typography role="status" data-testid="admin-onboarding-detail-loading">
            Loading version…
          </Typography>
        ) : (
          <OnboardingEditor
            key={opened.id}
            // formSteps is a plain object on the wire; the server validated it as a form step.
            initial={opened.body as OnboardingConfig}
            close={() => setSelected(undefined)}
            save={
              canManage && opened.status === "draft"
                ? async (body) => {
                    const saved = await update({
                      id: opened.id,
                      body: { body, expectedChecksum: opened.checksum },
                    }).unwrap();
                    dispatch(
                      api.util.updateQueryData(
                        "getAdminOnboardingConfigV1ById",
                        { id: opened.id },
                        (cached) => {
                          cached.body = body;
                          cached.checksum = saved.checksum;
                        },
                      ),
                    );
                    void versions.refetch();
                  }
                : undefined
            }
            convert={
              canManage && opened.status === "draft"
                ? async () => {
                    const result = await convertDraft({
                      id: opened.id,
                      body: { expectedChecksum: opened.checksum },
                    }).unwrap();
                    dispatch(
                      api.util.updateQueryData(
                        "getAdminOnboardingConfigV1ById",
                        { id: opened.id },
                        (cached) => {
                          cached.body = result.body;
                          cached.checksum = result.checksum;
                        },
                      ),
                    );
                    void versions.refetch();
                    return { ...result, body: result.body as OnboardingConfig };
                  }
                : undefined
            }
          />
        )
      ) : (
        <DataTable
          title="Onboarding config versions"
          testId="admin-onboarding-config-table"
          columns={["Version", "Status", "Created", "Published", "Actions"]}
          showCompactToggle
          loading={versions.isLoading}
          error={versions.isError ? describeError(versions.error).text : undefined}
          onRetry={() => void versions.refetch()}
          retryLabel="Retry"
          empty={
            table.matches.length === 0
              ? versions.data?.length
                ? "No versions match these filters."
                : versions.data
                  ? "No versions yet."
                  : undefined
              : undefined
          }
          emptyDescription={
            versions.data?.length
              ? "Change or clear the filters to see more results."
              : canManage
                ? "Create a draft to start configuring onboarding."
                : "Versions will appear after an administrator creates a draft."
          }
          emptyAction={
            versions.data?.length && table.hasActiveFilters ? (
              <Button
                data-testid="admin-onboarding-clear-filters"
                size="small"
                variant="outlined"
                onClick={table.clearFilters}
              >
                Clear filters
              </Button>
            ) : undefined
          }
          filters={{
            label: "Filter onboarding config versions",
            testId: "onboarding-config-filters",
            hasActiveFilters: table.hasActiveFilters,
            onClear: table.clearFilters,
            children: (
              <>
                <TextField
                  data-testid="admin-onboarding-search-field"
                  id={searchId}
                  label="Search"
                  type="search"
                  size="small"
                  autoComplete="off"
                  inputProps={{ "data-testid": "admin-onboarding-search-input" }}
                  value={table.term}
                  onChange={(event) => table.setTerm(event.target.value)}
                  sx={{ minWidth: { sm: 240 }, width: { xs: "100%", sm: 280 } }}
                />
                <StatusFilters
                  options={statusOptions}
                  value={table.status}
                  onChange={table.setStatus}
                />
              </>
            ),
          }}
          pagination={table.pagination}
        >
          {table.pagedRows.map((item) => (
            <TableRow key={item.id} hover>
              <TableCell component="th" scope="row">
                {item.version}
              </TableCell>
              <TableCell>
                <StatusBadge status={status[item.status]} label={statusLabel[item.status]} />
              </TableCell>
              <TableCell>
                <ActorDate at={item.createdAt} by={item.createdBy} staffMap={staffMap} />
              </TableCell>
              <TableCell>
                <ActorDate at={item.publishedAt} by={item.publishedBy} staffMap={staffMap} />
              </TableCell>
              <TableCell>
                <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ whiteSpace: "nowrap" }}>
                  <Button
                    size="small"
                    testId={`admin-onboarding-open-${item.version}`}
                    aria-label={`Open version ${item.version}`}
                    onClick={() => {
                      setNotice("");
                      setSelected(item.id);
                    }}
                  >
                    Open
                  </Button>
                  {canManage && (
                    <>
                      <Button
                        size="small"
                        testId={`admin-onboarding-new-draft-${item.version}`}
                        aria-label={`New draft from version ${item.version}`}
                        disabled={creation.busy}
                        onClick={() => newDraft(item.id)}
                      >
                        New draft from this
                      </Button>
                      {item.status === "draft" && (
                        <Button
                          size="small"
                          testId={`admin-onboarding-publish-${item.version}`}
                          aria-label={`Publish version ${item.version}`}
                          onClick={() => setAction({ kind: "publish", item, current })}
                        >
                          Publish
                        </Button>
                      )}
                      {item.status === "retired" && (
                        <Button
                          size="small"
                          testId={`admin-onboarding-rollback-${item.version}`}
                          aria-label={`Roll back to version ${item.version}`}
                          onClick={() => setAction({ kind: "rollback", item, current })}
                        >
                          Roll back
                        </Button>
                      )}
                    </>
                  )}
                </Stack>
              </TableCell>
            </TableRow>
          ))}
        </DataTable>
      )}
      {action?.kind === "publish" && (
        <PublishDialog
          version={action.item.version}
          diff={diff.currentData}
          loading={diff.isFetching}
          error={diff.isError}
          close={() => setAction(undefined)}
          publish={async (reviewed) => {
            try {
              const row = await publish({
                id: action.item.id,
                body: {
                  expectedCurrentVersion: reviewed.fromVersion,
                  expectedChecksum: reviewed.toChecksum,
                },
              }).unwrap();
              finish(`Version ${row.version} published.`);
            } finally {
              reloadVersions();
            }
          }}
        />
      )}
      {action?.kind === "rollback" && (
        <ActionDialog
          testId="admin-onboarding-rollback-dialog"
          title={`Roll back to version ${action.item.version}?`}
          label="Roll back"
          close={() => setAction(undefined)}
          submit={async () => {
            try {
              const row = await rollback({
                id: action.item.id,
                body: {
                  expectedCurrentVersion: action.current?.version ?? null,
                },
              }).unwrap();
              finish(`Version ${row.version} published.`);
            } finally {
              reloadVersions();
            }
          }}
        >
          {() => <Typography>A new version will be published with these settings.</Typography>}
        </ActionDialog>
      )}
    </Stack>
  );
}
