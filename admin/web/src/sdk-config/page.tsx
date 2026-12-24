import { useId, useMemo, useState } from "react";
import { MenuItem, TableCell, TableRow, TextField, Tooltip } from "@mui/material";
import {
  contrastIssues,
  parseSdkConfig,
  type BrandConfig,
  type JourneyConfig,
} from "@rd/server-kit/sdk-config";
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
  useLanguage,
} from "@rd/ui";
import {
  useCreateAdminSdkConfigMutation,
  useDiffAdminSdkConfigsQuery,
  useGetAdminSdkConfigQuery,
  useGetAdminUsersV1Query,
  useListAdminSdkConfigsQuery,
  usePublishAdminSdkConfigMutation,
  useRollbackAdminSdkConfigMutation,
  useUpdateAdminSdkConfigMutation,
  type ListAdminSdkConfigsApiResponse,
} from "../api/generated-api";
import { ActionDialog, field, formatIstDateTime, QueryError, useSubmission } from "../forms";
import { describeError } from "../messages";
import { showOutcome } from "../outcome";
import { useLocalTable } from "../table-helpers";
import { BrandConfigEditor } from "./brand-editor";
import { JourneyConfigEditor } from "./journey-editor";
import { sdkConfigMessages } from "./messages";
import { SdkPublishDialog } from "./publish-dialog";

type ConfigSummary = ListAdminSdkConfigsApiResponse[number];
type StaffInfo = { name: string; email: string };
type Action = { kind: "publish" | "rollback"; item: ConfigSummary; current?: ConfigSummary };
const statusTone = { draft: "pending", published: "success", retired: "neutral" } as const;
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

export default function SdkConfigPage({ canManage }: { canManage: boolean }) {
  const { language } = useLanguage();
  const t = sdkConfigMessages[language];
  const searchId = useId();

  const [kindFilter, setKindFilter] = useState<"all" | "brand" | "journey">("all");
  const [selected, setSelected] = useState<string>();
  const [createKind, setCreateKind] = useState<"brand" | "journey">();
  const [action, setAction] = useState<Action>();
  const [notice, setNotice] = useState("");

  const configs = useListAdminSdkConfigsQuery(kindFilter === "all" ? {} : { kind: kindFilter });
  const usersQuery = useGetAdminUsersV1Query(undefined, { skip: !canManage });
  const staffMap = useMemo(() => {
    const map = new Map<string, StaffInfo>();
    for (const user of usersQuery.data ?? []) {
      map.set(user.id, { name: user.name, email: user.email });
    }
    return map;
  }, [usersQuery.data]);

  const statusOptions = useMemo(
    () =>
      (["draft", "published", "retired"] as const).map((value) => ({
        value,
        label: t.statuses[value],
      })),
    [t],
  );

  const table = useLocalTable<ConfigSummary>({
    rows: configs.data,
    getStatus: (item) => item.status,
    getSearchText: (item) => {
      const createdStaff = staffMap.get(item.createdBy);
      const publishedStaff = item.publishedBy ? staffMap.get(item.publishedBy) : undefined;
      return [
        item.kind,
        item.key,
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

  const detail = useGetAdminSdkConfigQuery(
    { id: selected ?? "" },
    { skip: !selected, refetchOnMountOrArgChange: true },
  );
  const publishDetail = useGetAdminSdkConfigQuery(
    { id: action?.item.id ?? "" },
    { skip: action?.kind !== "publish" || action?.item.kind !== "brand" },
  );
  const diff = useDiffAdminSdkConfigsQuery(
    { toId: action?.item.id ?? "" },
    { skip: action?.kind !== "publish", refetchOnMountOrArgChange: true },
  );

  const [createConfig] = useCreateAdminSdkConfigMutation();
  const [updateConfig, updateState] = useUpdateAdminSdkConfigMutation();
  const [publishConfig] = usePublishAdminSdkConfigMutation();
  const [rollbackConfig] = useRollbackAdminSdkConfigMutation();
  const creation = useSubmission();

  const opened = detail.currentData;
  const openedParsed = useMemo(() => {
    if (!opened) return undefined;
    try {
      return parseSdkConfig(opened.body);
    } catch {
      return undefined;
    }
  }, [opened]);

  const publishContrastIssues = useMemo(() => {
    if (action?.kind !== "publish" || action.item.kind !== "brand") return [];
    const targetBody =
      opened?.id === action.item.id ? opened.body : publishDetail.currentData?.body;
    if (!targetBody) return [];
    try {
      const parsed = parseSdkConfig(targetBody);
      return parsed.kind === "brand" ? contrastIssues(parsed) : [];
    } catch {
      return [];
    }
  }, [action, opened, publishDetail.currentData]);

  function reloadList() {
    void configs.refetch().then(() => configs.refetch());
  }

  function currentPublishedFor(kind: string, key: string) {
    return configs.data?.find(
      (item) => item.kind === kind && item.key === key && item.status === "published",
    );
  }

  function forkDraft(item: ConfigSummary) {
    void creation.run(async () => {
      const created = await createConfig({
        body: { kind: item.kind, key: item.key, sourceId: item.id },
      }).unwrap();
      setSelected(created.id);
      setNotice("");
      reloadList();
    });
  }

  function finish(message: string) {
    setNotice(message);
    setAction(undefined);
    showOutcome({ severity: "success", title: t.publishedTitle, message });
  }

  return (
    <Stack spacing={2} data-testid="admin-sdk-config-screen">
      <PageHeader
        title={
          selected && opened
            ? `${t.title} · ${t.kinds[opened.kind]} (${opened.key}) v${opened.version}`
            : t.title
        }
        subtitle={!selected ? t.subtitle : undefined}
        actions={
          !selected &&
          canManage && (
            <Stack direction="row" spacing={1}>
              <Button
                testId="admin-sdk-config-new-brand"
                variant="contained"
                size="small"
                onClick={() => setCreateKind("brand")}
              >
                {t.newBrandDraft}
              </Button>
              <Button
                testId="admin-sdk-config-new-journey"
                variant="outlined"
                size="small"
                onClick={() => setCreateKind("journey")}
              >
                {t.newJourneyDraft}
              </Button>
            </Stack>
          )
        }
      />

      {notice && (
        <Alert severity="success" data-testid="admin-sdk-config-notice">
          {notice}
        </Alert>
      )}
      {creation.error && <Alert severity="error">{creation.error.text}</Alert>}

      {selected ? (
        detail.isError ? (
          <QueryError error={detail.error} retry={detail.refetch} />
        ) : !opened || !openedParsed ? (
          <Typography role="status">Loading…</Typography>
        ) : openedParsed.kind === "brand" ? (
          <BrandConfigEditor
            key={opened.id}
            initial={openedParsed as BrandConfig}
            readonly={!canManage || opened.status !== "draft"}
            saving={updateState.isLoading}
            onBack={() => setSelected(undefined)}
            onSave={async (body) => {
              await updateConfig({
                id: opened.id,
                body: { body, expectedChecksum: opened.checksum },
              }).unwrap();
              setNotice(t.savedNotice);
              void detail.refetch();
              reloadList();
            }}
          />
        ) : (
          <JourneyConfigEditor
            key={opened.id}
            initial={openedParsed as JourneyConfig}
            readonly={!canManage || opened.status !== "draft"}
            saving={updateState.isLoading}
            onBack={() => setSelected(undefined)}
            onSave={async (body) => {
              await updateConfig({
                id: opened.id,
                body: { body, expectedChecksum: opened.checksum },
              }).unwrap();
              setNotice(t.savedNotice);
              void detail.refetch();
              reloadList();
            }}
          />
        )
      ) : (
        <DataTable
          title={t.title}
          testId="admin-sdk-config-table"
          columns={[t.kind, t.key, t.version, t.status, t.created, t.published, t.actions]}
          showCompactToggle
          loading={configs.isLoading}
          error={configs.isError ? describeError(configs.error).text : undefined}
          onRetry={() => void configs.refetch()}
          retryLabel="Retry"
          empty={
            table.matches.length === 0
              ? configs.data?.length
                ? "No configurations match these filters."
                : configs.data
                  ? "No SDK configurations found."
                  : undefined
              : undefined
          }
          emptyAction={
            configs.data?.length && table.hasActiveFilters ? (
              <Button
                data-testid="admin-sdk-config-clear-filters"
                size="small"
                variant="outlined"
                onClick={table.clearFilters}
              >
                Clear filters
              </Button>
            ) : undefined
          }
          filters={{
            label: "Filter SDK configurations",
            testId: "admin-sdk-config-filters",
            hasActiveFilters: table.hasActiveFilters,
            onClear: table.clearFilters,
            children: (
              <>
                <TextField
                  data-testid="admin-sdk-config-kind-filter-field"
                  select
                  size="small"
                  label={t.kind}
                  value={kindFilter}
                  onChange={(e) => setKindFilter(e.target.value as "all" | "brand" | "journey")}
                  sx={{ minWidth: 140 }}
                  inputProps={{ "data-testid": "admin-sdk-config-kind-filter" }}
                >
                  <MenuItem value="all" data-testid="admin-sdk-config-kind-all">
                    {t.allKinds}
                  </MenuItem>
                  <MenuItem value="brand" data-testid="admin-sdk-config-kind-brand">
                    {t.kinds.brand}
                  </MenuItem>
                  <MenuItem value="journey" data-testid="admin-sdk-config-kind-journey">
                    {t.kinds.journey}
                  </MenuItem>
                </TextField>
                <TextField
                  data-testid="admin-sdk-config-search-field"
                  id={searchId}
                  size="small"
                  label="Search"
                  type="search"
                  autoComplete="off"
                  placeholder={t.searchPlaceholder}
                  value={table.term}
                  onChange={(e) => table.setTerm(e.target.value)}
                  inputProps={{ "data-testid": "admin-sdk-config-search" }}
                  sx={{ minWidth: 240 }}
                />
                <StatusFilters
                  value={table.status}
                  onChange={table.setStatus}
                  options={statusOptions}
                />
              </>
            ),
          }}
          pagination={table.pagination}
        >
          {table.pagedRows.map((item) => (
            <TableRow key={item.id} data-testid={`admin-sdk-config-row-${item.id}`} hover>
              <TableCell>{t.kinds[item.kind]}</TableCell>
              <TableCell component="th" scope="row">
                {item.key}
              </TableCell>
              <TableCell>v{item.version}</TableCell>
              <TableCell>
                <StatusBadge status={statusTone[item.status]} label={t.statuses[item.status]} />
              </TableCell>
              <TableCell>
                <ActorDate by={item.createdBy} at={item.createdAt} staffMap={staffMap} />
              </TableCell>
              <TableCell>
                <ActorDate by={item.publishedBy} at={item.publishedAt} staffMap={staffMap} />
              </TableCell>
              <TableCell>
                <Stack direction="row" spacing={0.5} flexWrap="wrap" sx={{ whiteSpace: "nowrap" }}>
                  <Button
                    size="small"
                    testId={`admin-sdk-config-open-${item.id}`}
                    onClick={() => {
                      setSelected(item.id);
                      setNotice("");
                    }}
                  >
                    {item.status === "draft" && canManage ? t.edit : t.open}
                  </Button>
                  {canManage && (
                    <Button
                      size="small"
                      testId={`admin-sdk-config-fork-${item.id}`}
                      onClick={() => forkDraft(item)}
                    >
                      {t.newDraftFrom}
                    </Button>
                  )}
                  {canManage && item.status === "draft" && (
                    <Button
                      size="small"
                      variant="contained"
                      testId={`admin-sdk-config-publish-${item.id}`}
                      onClick={() =>
                        setAction({
                          kind: "publish",
                          item,
                          current: currentPublishedFor(item.kind, item.key),
                        })
                      }
                    >
                      {t.publish}
                    </Button>
                  )}
                  {canManage && item.status === "retired" && (
                    <Button
                      size="small"
                      variant="outlined"
                      testId={`admin-sdk-config-rollback-${item.id}`}
                      onClick={() =>
                        setAction({
                          kind: "rollback",
                          item,
                          current: currentPublishedFor(item.kind, item.key),
                        })
                      }
                    >
                      {t.rollback}
                    </Button>
                  )}
                </Stack>
              </TableCell>
            </TableRow>
          ))}
        </DataTable>
      )}

      {createKind && (
        <ActionDialog
          testId="admin-sdk-config-create-dialog"
          title={t.createDraftTitle}
          label={t.createDraftSubmit}
          close={() => setCreateKind(undefined)}
          submit={async (data) => {
            const key = field(data, "key").trim();
            const created = await createConfig({
              body: { kind: createKind, key },
            }).unwrap();
            setCreateKind(undefined);
            setSelected(created.id);
            setNotice("");
            reloadList();
          }}
        >
          {(_fields, help) => (
            <TextField
              name="key"
              required
              autoFocus
              fullWidth
              label={t.configKeyLabel}
              defaultValue={createKind === "brand" ? "rudrapay-default" : ""}
              inputProps={{
                pattern: "^[a-zA-Z0-9._-]+$",
                "data-testid": "admin-sdk-config-create-key",
              }}
              {...help("key")}
              helperText={help("key").helperText ?? t.configKeyHint}
            />
          )}
        </ActionDialog>
      )}

      {action?.kind === "publish" && (
        <SdkPublishDialog
          version={action.item.version}
          diff={diff.currentData}
          contrastIssues={publishContrastIssues}
          loading={diff.isFetching || (action.item.kind === "brand" && publishDetail.isFetching)}
          error={diff.isError}
          close={() => setAction(undefined)}
          publish={async (loaded) => {
            const published = await publishConfig({
              id: action.item.id,
              body: {
                expectedCurrentVersion: loaded.fromVersion,
                expectedChecksum: loaded.toChecksum,
              },
            }).unwrap();
            finish(t.publishedNotice(t.kinds[published.kind], published.key, published.version));
            reloadList();
          }}
        />
      )}

      {action?.kind === "rollback" && (
        <ActionDialog
          testId="admin-sdk-config-rollback-dialog"
          title={t.rollbackTitle(t.kinds[action.item.kind], action.item.key, action.item.version)}
          label={t.rollbackSubmit}
          destructive
          close={() => setAction(undefined)}
          submit={async () => {
            try {
              const restored = await rollbackConfig({
                id: action.item.id,
                body: { expectedCurrentVersion: action.current?.version ?? null },
              }).unwrap();
              finish(t.publishedNotice(t.kinds[restored.kind], restored.key, restored.version));
              reloadList();
            } catch (err) {
              const described = describeError(err);
              showOutcome({
                severity: "error",
                title: "Rollback failed",
                message: described.text,
              });
              throw err;
            }
          }}
        >
          {() => <Typography variant="body2">{t.rollbackBody}</Typography>}
        </ActionDialog>
      )}
    </Stack>
  );
}
